"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import { surveySchema, type SurveyInput } from "@/lib/validation";

export type SurveyMeta = { id: string; title: string; title_sw: string | null; description: string | null };

const empty: SurveyInput = { title: "", title_sw: "", description: "" };

/** Create a survey (then open the builder) or edit its title and description. */
export function SurveyFormDialog({
  open,
  onOpenChange,
  survey,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  survey: SurveyMeta | null;
  onSaved?: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<SurveyInput>({ resolver: zodResolver(surveySchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset(survey ? { title: survey.title, title_sw: survey.title_sw ?? "", description: survey.description ?? "" } : empty);
  }, [open, survey, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const row = { title: v.title, title_sw: v.title_sw || null, description: v.description || null };
      const db = createClient();
      if (survey) {
        const { error } = await db.from("surveys").update(row).eq("id", survey.id);
        if (error) return void toast.error(error.message);
        toast.success(t("common.saved"));
      } else {
        const { data, error } = await db.from("surveys").insert(row).select("id").single();
        if (error) return void toast.error(error.message);
        toast.success(t("surveys.created"));
        router.push(`/surveys/${data.id}`);
      }
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      await queryClient.invalidateQueries({ queryKey: ["ref", "surveys"] });
      onSaved?.();
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{survey ? t("surveys.editTitle") : t("surveys.addTitle")}</DialogTitle>
          <DialogDescription>{survey ? survey.title : t("surveys.addDescription")}</DialogDescription>
        </DialogHeader>
        <form id="survey-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.title)}>
              <FieldLabel htmlFor="s_title">{t("surveys.fields.title")} *</FieldLabel>
              <Input id="s_title" aria-invalid={Boolean(errors.title)} {...form.register("title")} />
              <FormFieldError error={errors.title} />
            </Field>
            <Field data-invalid={Boolean(errors.title_sw)}>
              <FieldLabel htmlFor="s_title_sw">{t("surveys.fields.titleSw")}</FieldLabel>
              <Input id="s_title_sw" aria-invalid={Boolean(errors.title_sw)} {...form.register("title_sw")} />
              {errors.title_sw ? <FormFieldError error={errors.title_sw} /> : <FieldDescription>{t("surveys.swahiliHint")}</FieldDescription>}
            </Field>
            <Field data-invalid={Boolean(errors.description)}>
              <FieldLabel htmlFor="s_description">{t("surveys.fields.description")}</FieldLabel>
              <Textarea id="s_description" rows={3} aria-invalid={Boolean(errors.description)} {...form.register("description")} />
              <FormFieldError error={errors.description} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="survey-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {survey ? t("common.save") : t("surveys.createAndBuild")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
