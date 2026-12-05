"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { createClient } from "@/lib/supabase/client";
import { decisionNoteSchema, optionalNoteSchema } from "@/lib/validation";

export type RecDecision = "approved" | "rejected" | "reopened";

/** Approve (the farmer then sees it), reject with a reason, or reopen a rejected one. */
export function RecDecisionDialog({
  rec,
  decision,
  onOpenChange,
}: {
  rec: { id: string; rec_code: string };
  decision: RecDecision | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<{ note: string }>({ resolver: zodResolver(decision === "rejected" ? decisionNoteSchema : optionalNoteSchema), defaultValues: { note: "" } });
  const { errors } = form.formState;

  useEffect(() => {
    if (decision) form.reset({ note: "" });
  }, [decision, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!decision) return;
      const { error } = await createClient().rpc("decide_recommendation", { p_rec_id: rec.id, p_decision: decision, p_note: v.note || undefined });
      if (error) return void toast.error(error.message);
      toast.success(t(`recs.decided.${decision}`, { code: rec.rec_code }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["recommendation", rec.id] }),
        queryClient.invalidateQueries({ queryKey: ["rec-reviews", rec.id] }),
        queryClient.invalidateQueries({ queryKey: ["list"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={Boolean(decision)} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{decision ? t(`recs.decisions.${decision}.title`, { code: rec.rec_code }) : ""}</DialogTitle>
          <DialogDescription>{decision ? t(`recs.decisions.${decision}.description`) : ""}</DialogDescription>
        </DialogHeader>
        <form id="decision-form" onSubmit={onSubmit} noValidate>
          <Field data-invalid={Boolean(errors.note)}>
            <FieldLabel htmlFor="d_note">{decision === "rejected" ? `${t("recs.rejectReason")} *` : t("recs.fields.note")}</FieldLabel>
            <Textarea id="d_note" rows={3} aria-invalid={Boolean(errors.note)} {...form.register("note")} />
            <FormFieldError error={errors.note} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="decision-form" variant={decision === "rejected" ? "destructive" : "default"} disabled={pending}>
            {pending ? <Spinner /> : null}
            {decision ? t(`recs.decisions.${decision}.action`) : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
