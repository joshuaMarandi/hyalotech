"use client";

import { useEffect, useState, useTransition } from "react";
import { Camera } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useSession } from "@/components/providers/session-provider";
import { useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { runDiagnosis } from "./scan-sheet";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 5 * 1024 * 1024;

const schema = z.object({
  farmer_id: z.string().min(1, "required"),
  crop: z.string(),
  notes: z.string().trim().max(1000),
});
type Values = z.infer<typeof schema>;

/** Take or upload a crop photo, save the scan and run the AI at once, then open the answer. */
export function NewScanDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (scanId: string) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const crops = useCrops();
  const { role, userId } = useSession();
  const isFarmer = role === "farmer";
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "upload" | "ai">("idle");
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { farmer_id: "", crop: "", notes: "" } });
  const { errors } = form.formState;

  const own = useQuery({
    queryKey: ["own-farmer", userId],
    enabled: isFarmer && open,
    queryFn: async () => {
      const { data, error } = await createClient().from("farmers_list").select("id, farmer_code, full_name, village_name").eq("profile_id", userId).maybeSingle();
      if (error) throw error;
      return data?.id ? ({ id: data.id, farmer_code: data.farmer_code ?? "", full_name: data.full_name ?? "", village_name: data.village_name } as FarmerOption) : null;
    },
  });

  useEffect(() => {
    if (open) form.reset({ farmer_id: "", crop: "", notes: "" });
  }, [open, form]);
  // Clear the picked farmer and photo each time the dialog opens.
  const [openedAt, setOpenedAt] = useState(false);
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setFarmer(null);
      setFile(null);
      setFileError(null);
      setStep("idle");
    }
  }

  useEffect(() => {
    if (isFarmer && own.data) form.setValue("farmer_id", own.data.id);
  }, [isFarmer, own.data, form]);

  const pickFile = (f: File | null) => {
    setFile(f);
    setFileError(!f ? null : !TYPES[f.type] ? t("scans.new.badType") : f.size > MAX_BYTES ? t("scans.new.tooBig") : null);
  };

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!file) return void setFileError(t("scans.new.photoRequired"));
      if (fileError) return;
      const db = createClient();
      setStep("upload");
      const created = await db
        .from("pest_scans")
        .insert({ farmer_id: v.farmer_id, crop: v.crop || null, notes: v.notes || null })
        .select("id, client_uuid")
        .single();
      if (created.error) {
        setStep("idle");
        return void toast.error(created.error.message);
      }
      const path = `${created.data.client_uuid}/photo.${TYPES[file.type]}`;
      const up = await db.storage.from("pest-scans").upload(path, file, { contentType: file.type, upsert: true });
      if (up.error) {
        setStep("idle");
        return void toast.error(t("scans.new.uploadFailed"));
      }
      const saved = await db.from("pest_scans").update({ photo_path: path }).eq("id", created.data.id);
      if (saved.error) {
        setStep("idle");
        return void toast.error(saved.error.message);
      }
      setStep("ai");
      const r = await runDiagnosis(created.data.id);
      if (!r.ok) toast.warning(t("scans.new.savedNoAi"));
      void queryClient.invalidateQueries({ queryKey: ["list"] });
      setStep("idle");
      onOpenChange(false);
      onDone(created.data.id);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("scans.new.title")}</DialogTitle>
          <DialogDescription>{t("scans.new.description")}</DialogDescription>
        </DialogHeader>
        <form id="new-scan-form" onSubmit={onSubmit}>
          <FieldGroup>
            {isFarmer ? null : (
              <Field>
                <FieldLabel htmlFor="scan_farmer">{t("soil.fields.farmer")}</FieldLabel>
                <FarmerPicker
                  id="scan_farmer"
                  value={farmer}
                  invalid={Boolean(errors.farmer_id)}
                  onChange={(f) => {
                    setFarmer(f);
                    form.setValue("farmer_id", f?.id ?? "", { shouldValidate: true });
                  }}
                />
                {errors.farmer_id ? <FieldError>{t("validation.required")}</FieldError> : null}
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="scan_crop">{t("soil.fields.crop")}</FieldLabel>
              <Controller
                control={form.control}
                name="crop"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="scan_crop" className="w-full">
                      <SelectValue placeholder={t("farms.selectCrop")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(crops.data ?? []).map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="scan_photo">{t("scans.new.photo")}</FieldLabel>
              <Input id="scan_photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
              <FieldDescription>{t("scans.new.photoHint")}</FieldDescription>
              {fileError ? <FieldError>{fileError}</FieldError> : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="scan_notes">{t("scans.fields.notes")}</FieldLabel>
              <Textarea id="scan_notes" rows={2} maxLength={1000} {...form.register("notes")} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="new-scan-form" disabled={pending || (isFarmer && !own.data)}>
            {pending ? <Spinner /> : <Camera aria-hidden />}
            {step === "upload" ? t("scans.new.uploading") : step === "ai" ? t("scans.new.diagnosing") : t("scans.new.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
