"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RecordFormDialog, type FieldSpec, type FormValues } from "@/components/shared/crud/record-form-dialog";
import { specSchema } from "@/lib/demo-plots/options";
import { createClient } from "@/lib/supabase/client";

export function Item({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "min-w-0 sm:col-span-2 xl:col-span-4" : "min-w-0"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm break-words whitespace-pre-line">{children === null || children === undefined || children === "" ? "-" : children}</dd>
    </div>
  );
}

/**
 * Fields kept on the demo plot itself (baseline, planting, results): shown
 * as a definition list, changed through a dialog.
 */
export function PlotSection({
  plotId,
  title,
  description,
  items,
  fields,
  bounds,
  values,
  toRow,
  canEdit,
  children,
}: {
  plotId: string;
  title: string;
  description?: string;
  items: { label: string; value: React.ReactNode; wide?: boolean }[];
  fields: FieldSpec[];
  bounds?: Record<string, [number, number]>;
  values: FormValues;
  toRow: (v: FormValues) => Record<string, unknown>;
  canEdit: boolean;
  children?: React.ReactNode;
}) {
  const t = useTranslations("common");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const save = async (v: FormValues): Promise<string | void> => {
    const { error } = await (createClient() as unknown as SupabaseClient).from("demo_plots").update(toRow(v)).eq("id", plotId);
    if (error) return error.message;
    toast.success(t("saved"));
    await queryClient.invalidateQueries({ queryKey: ["demo-plot", plotId] });
    void queryClient.invalidateQueries({ queryKey: ["demo-sub"] });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {canEdit ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              <Pencil aria-hidden />
              {t("edit")}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((i) => (
            <Item key={i.label} label={i.label} wide={i.wide}>
              {i.value}
            </Item>
          ))}
        </dl>
        {children}
      </CardContent>
      <RecordFormDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        fields={fields}
        schema={specSchema(fields, bounds)}
        defaults={values}
        editing
        wide={fields.length > 6}
        onSave={save}
      />
    </Card>
  );
}
