"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import { msg } from "@/lib/validation";

/** A workflow step: which status it moves to and what the dialog asks for. */
export type SampleMove = "dispatch" | "recall" | "receive" | "start" | "verify" | "approve" | "sendBack";

const TARGET: Record<SampleMove, string> = {
  dispatch: "dispatched",
  recall: "collected",
  receive: "received",
  start: "in_analysis",
  verify: "verified",
  approve: "approved",
  sendBack: "in_analysis",
};

export function useLabs() {
  return useQuery({
    queryKey: ["ref", "labs"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().from("labs").select("id, name, is_active").order("name");
      if (error) throw error;
      return data;
    },
  });
}

const schema = (move: SampleMove) =>
  z.object({
    lab_id: move === "dispatch" ? z.string().min(1, msg("required")) : z.string(),
    note: move === "sendBack" ? z.string().trim().min(1, msg("noteRequired")).max(1000, msg("maxLength", { max: 1000 })) : z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  });

type Values = { lab_id: string; note: string };

export function SampleMoveDialog({
  sample,
  move,
  onOpenChange,
}: {
  sample: { id: string; sample_code: string; lab_id: number | null };
  move: SampleMove | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const labs = useLabs();
  const [pending, startTransition] = useTransition();
  const form = useForm<Values>({ resolver: zodResolver(schema(move ?? "receive")), defaultValues: { lab_id: "", note: "" } });
  const { errors } = form.formState;

  useEffect(() => {
    if (move) form.reset({ lab_id: sample.lab_id ? String(sample.lab_id) : "", note: "" });
  }, [move, sample.lab_id, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!move) return;
      const { error } = await createClient().rpc("move_sample", {
        p_sample_id: sample.id,
        p_to: TARGET[move],
        p_note: v.note || undefined,
        p_lab_id: move === "dispatch" ? Number(v.lab_id) : undefined,
      });
      if (error) return void toast.error(error.message);
      toast.success(t(`soil.moved.${move}`, { code: sample.sample_code }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sample", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["sample-history", sample.id] }),
        queryClient.invalidateQueries({ queryKey: ["list"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={Boolean(move)} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{move ? t(`soil.moves.${move}.title`, { code: sample.sample_code }) : ""}</DialogTitle>
          <DialogDescription>{move ? t(`soil.moves.${move}.description`) : ""}</DialogDescription>
        </DialogHeader>
        <form id="move-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            {move === "dispatch" ? (
              <Field data-invalid={Boolean(errors.lab_id)}>
                <FieldLabel htmlFor="m_lab">{t("soil.fields.lab")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="lab_id"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="m_lab" className="w-full" aria-invalid={Boolean(errors.lab_id)}>
                        <SelectValue placeholder={t("soil.selectLab")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(labs.data ?? [])
                          .filter((l) => l.is_active)
                          .map((l) => (
                            <SelectItem key={l.id} value={String(l.id)}>
                              {l.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FormFieldError error={errors.lab_id} />
              </Field>
            ) : null}
            <Field data-invalid={Boolean(errors.note)}>
              <FieldLabel htmlFor="m_note">
                {move === "sendBack" ? `${t("soil.sendBackReason")} *` : t("soil.fields.note")}
              </FieldLabel>
              <Textarea id="m_note" rows={3} aria-invalid={Boolean(errors.note)} {...form.register("note")} />
              <FormFieldError error={errors.note} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="move-form" variant={move === "sendBack" || move === "recall" ? "destructive" : "default"} disabled={pending}>
            {pending ? <Spinner /> : null}
            {move ? t(`soil.moves.${move}.action`) : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
