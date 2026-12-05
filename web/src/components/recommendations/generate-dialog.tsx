"use client";

import { useDeferredValue, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useCrops } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { escapeSearch } from "@/lib/list";
import { cn } from "@/lib/utils";
import { generateRecommendationSchema, type GenerateRecommendationInput } from "@/lib/validation";

type SampleOption = { id: string; sample_code: string; farmer_name: string | null; farm_code: string | null; farm_id: string; crop: string | null };

const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function ApprovedSamplePicker({ value, onChange, invalid }: { value: SampleOption | null; onChange: (s: SampleOption) => void; invalid?: boolean }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search);
  const results = useQuery({
    queryKey: ["approved-samples", q],
    enabled: open,
    queryFn: async () => {
      let query = createClient()
        .from("soil_samples_list")
        .select("id, sample_code, farmer_name, farm_code, farm_id, crop")
        .eq("status", "approved")
        .is("deleted_at", null)
        .order("status_changed_at", { ascending: false })
        .limit(20);
      const term = escapeSearch(q);
      if (term) query = query.or(`sample_code.ilike.%${term}%,farmer_name.ilike.%${term}%,farm_code.ilike.%${term}%`);
      const { data, error } = await query;
      if (error) throw error;
      return data as SampleOption[];
    },
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id="g_sample" variant="outline" role="combobox" aria-expanded={open} aria-invalid={invalid} className="w-full justify-between font-normal">
          {value ? `${value.sample_code} - ${value.farmer_name ?? ""}` : <span className="text-muted-foreground">{t("recs.selectSample")}</span>}
          <ChevronsUpDown aria-hidden className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={t("soil.searchPlaceholder")} value={search} onValueChange={setSearch} />
          <CommandList>
            {results.isFetching && !results.data ? (
              <div className="flex justify-center p-4">
                <Spinner />
              </div>
            ) : (
              <CommandEmpty>{t("recs.noApprovedSamples")}</CommandEmpty>
            )}
            <CommandGroup>
              {(results.data ?? []).map((s) => (
                <CommandItem
                  key={s.id}
                  value={s.id}
                  onSelect={() => {
                    onChange(s);
                    setOpen(false);
                  }}
                >
                  <Check aria-hidden className={cn(value?.id === s.id ? "opacity-100" : "opacity-0")} />
                  <span className="font-mono text-xs">{s.sample_code}</span>
                  <span className="truncate">
                    {s.farmer_name} - {s.farm_code}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Runs the calculator on approved soil results and saves the plan for
 * agronomist review. The AI writes only the farmer explanation.
 */
export function GenerateRecommendationDialog({
  open,
  sample: initial,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  /** Called with the new id; without it the dialog opens the Recommendations page. */
  onCreated?: (id: string) => void;
  sample?: SampleOption | { id?: string | null; sample_code?: string | null; farmer_name: string | null; farm_code: string | null; farm_id?: string | null; crop: string | null } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const crops = useCrops();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [sample, setSample] = useState<SampleOption | null>(null);
  const form = useForm<GenerateRecommendationInput>({
    resolver: zodResolver(generateRecommendationSchema),
    defaultValues: { sample_id: "", crop: "", area_ha: "", planting_date: plusDays(14), language: "sw" },
  });
  const { errors } = form.formState;

  /** Fills the form from a sample; the caller sets the picked sample. */
  const fillFrom = async (s: SampleOption) => {
    form.setValue("sample_id", s.id, { shouldValidate: form.formState.isSubmitted });
    if (s.crop) form.setValue("crop", s.crop);
    const { data } = await createClient().from("farm_plots").select("size_ha, farmers(language)").eq("id", s.farm_id).maybeSingle();
    if (data) {
      form.setValue("area_ha", String(data.size_ha));
      const lang = data.farmers?.language;
      if (lang === "en" || lang === "sw") form.setValue("language", lang);
    }
  };
  const pick = (s: SampleOption) => {
    setSample(s);
    void fillFrom(s);
  };

  const initialOption: SampleOption | null =
    initial?.id && initial.sample_code && initial.farm_id
      ? { id: initial.id, sample_code: initial.sample_code, farmer_name: initial.farmer_name, farm_code: initial.farm_code, farm_id: initial.farm_id, crop: initial.crop }
      : null;

  // Reset the picked sample each time the dialog opens each time the dialog opens (state reset during render).
  const openKey = open ? (initial?.id ?? "new") : null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (openKey !== openedFor) {
    setOpenedFor(openKey);
    if (openKey) setSample(initialOption);
  }

  useEffect(() => {
    if (!open) return;
    form.reset({ sample_id: "", crop: "", area_ha: "", planting_date: plusDays(14), language: "sw" });
    if (initialOption) void fillFrom(initialOption);
    // fillFrom only depends on stable setters; run once per opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial?.id]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const res = await fetch("/api/v1/recommendations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...v, area_ha: Number(v.area_ha.replace(",", ".")) }),
      });
      const body = (await res.json().catch(() => null)) as { data?: { id: string; code: string; ai: string }; error?: { message: string } } | null;
      if (!res.ok || !body?.data) return void toast.error(body?.error?.message ?? t("common.somethingWrong"));
      toast.success(t("recs.generated", { code: body.data.code }), {
        description: body.data.ai === "ok" ? undefined : t(body.data.ai === "fallback" ? "recs.aiOff" : "recs.aiFailed"),
      });
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
      if (onCreated) onCreated(body.data.id);
      else router.push(`/recommendations?open=${body.data.id}`);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("recs.generateTitle")}</DialogTitle>
          <DialogDescription>{t("recs.generateDescription")}</DialogDescription>
        </DialogHeader>
        <form id="generate-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.sample_id)}>
              <FieldLabel htmlFor="g_sample">{t("recs.fields.sample")} *</FieldLabel>
              <ApprovedSamplePicker value={sample} onChange={pick} invalid={Boolean(errors.sample_id)} />
              <FormFieldError error={errors.sample_id} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.crop)}>
                <FieldLabel htmlFor="g_crop">{t("soil.fields.crop")} *</FieldLabel>
                <Controller
                  control={form.control}
                  name="crop"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="g_crop" className="w-full" aria-invalid={Boolean(errors.crop)}>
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
                <FormFieldError error={errors.crop} />
              </Field>
              <Field data-invalid={Boolean(errors.area_ha)}>
                <FieldLabel htmlFor="g_area">{t("recs.fields.areaHa")} *</FieldLabel>
                <Input id="g_area" inputMode="decimal" aria-invalid={Boolean(errors.area_ha)} {...form.register("area_ha")} />
                <FormFieldError error={errors.area_ha} />
              </Field>
              <Field data-invalid={Boolean(errors.planting_date)}>
                <FieldLabel htmlFor="g_planting">{t("recs.fields.plantingDate")} *</FieldLabel>
                <Input id="g_planting" type="date" aria-invalid={Boolean(errors.planting_date)} {...form.register("planting_date")} />
                <FormFieldError error={errors.planting_date} />
              </Field>
              <Field>
                <FieldLabel htmlFor="g_language">{t("recs.fields.language")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="language"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="g_language" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sw">{t("language.sw")}</SelectItem>
                        <SelectItem value="en">{t("language.en")}</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
            </div>
            <FieldDescription>{t("recs.generateHint")}</FieldDescription>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="generate-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {pending ? t("recs.generating") : t("recs.generate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
