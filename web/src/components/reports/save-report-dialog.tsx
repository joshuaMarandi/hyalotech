"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { RecordFormDialog, type FieldSpec } from "@/components/shared/crud/record-form-dialog";
import type { ListState } from "@/lib/list";
import { createClient } from "@/lib/supabase/client";
import { savedReportSchema } from "@/lib/validation";

/** Saves the list's current search, filters and sort as a named report. */
export function SaveReportDialog({ open, onOpenChange, dataset, state }: { open: boolean; onOpenChange: (o: boolean) => void; dataset: string; state: ListState }) {
  const t = useTranslations("reports");
  const queryClient = useQueryClient();
  const fields: FieldSpec[] = [
    { name: "name", label: t("fields.name"), type: "text", required: true },
    { name: "description", label: t("fields.description"), type: "textarea", rows: 3 },
    { name: "shared", label: t("fields.sharedLabel"), type: "switch", hint: t("sharedHint") },
  ];

  const save = async (v: Record<string, string | boolean | string[]>) => {
    const filters = Object.fromEntries(Object.entries(state.filters).filter(([, value]) => Boolean(value)));
    const { error } = await createClient()
      .from("saved_reports")
      .insert({
        name: String(v.name).trim(),
        description: String(v.description ?? "").trim() || null,
        shared: Boolean(v.shared),
        dataset,
        filters,
        search: state.q || null,
        sort: state.sort ? { id: state.sort.id, desc: state.sort.desc } : null,
      });
    if (error) return error.message;
    toast.success(t("savedToast"));
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  return (
    <RecordFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("saveTitle")}
      description={t("saveDescription")}
      fields={fields}
      schema={savedReportSchema}
      defaults={{ name: "", description: "", shared: false }}
      editing={false}
      onSave={save}
    />
  );
}
