"use client";

import { useState } from "react";
import { Pencil, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordFormDialog } from "@/components/shared/crud/record-form-dialog";
import type { Translate } from "@/components/shared/crud/crud-page";
import { RecordTitle } from "@/components/layout/page-context";
import { RecordHistory } from "@/components/audit/record-history";
import { useCan } from "@/components/providers/session-provider";
import type { DealerRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { statusTone, useDealerForm } from "./dealers-page";
import { ProductsPage } from "./products-page";

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm break-words">{children || "-"}</dd>
    </div>
  );
}

/** One agro-dealer: shop details, its products with unit costs and stock, and change history. */
export function DealerRecord({ id }: { id: string }) {
  const t = useTranslations() as unknown as Translate;
  const queryClient = useQueryClient();
  const canEdit = useCan("agro_dealers", "edit");
  const form = useDealerForm();
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: ["dealer", id],
    queryFn: async () => {
      const { data, error } = await createClient().from("agro_dealers_list").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as DealerRow | null;
    },
  });

  if (query.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="ml-auto h-9 w-40" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (query.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{query.error.message}</p>;
  const d = query.data;
  if (!d || d.deleted_at) return <p className="text-sm text-muted-foreground">{t("dealers.notFound")}</p>;

  const save = async (values: Record<string, unknown>): Promise<string | void> => {
    const { error } = await createClient().from("agro_dealers").update(form.toRow(values as never, d) as never).eq("id", id);
    if (error) return error.message;
    toast.success(t("dealers.updated"));
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["dealer", id] }), queryClient.invalidateQueries({ queryKey: ["list"] })]);
  };

  return (
    <>
      <RecordTitle name={d.business_name} />
      <PageHeader
        title={d.business_name}
        actions={
          <>
            {d.phone ? (
              <Button variant="outline" asChild>
                <a href={`tel:${d.phone}`}>
                  <Phone aria-hidden />
                  {t("dealers.call")}
                </a>
              </Button>
            ) : null}
            {canEdit ? (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                {t("common.edit")}
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="min-w-0">
            <CardTitle>{t("dealers.sections.shop")}</CardTitle>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{d.dealer_code}</p>
          </div>
          <StatusBadge tone={statusTone[d.status ?? ""] ?? "neutral"}>{t(`dealers.statuses.${d.status}`)}</StatusBadge>
        </CardHeader>
        <CardContent className="space-y-6">
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Item label={t("dealers.fields.contact")}>{d.contact_name}</Item>
            <Item label={t("dealers.fields.phone")}>{d.phone}</Item>
            <Item label={t("dealers.fields.email")}>{d.email}</Item>
            <Item label={t("dealers.fields.licence")}>{d.licence_no}</Item>
          </dl>
          <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Item label={t("dealers.fields.region")}>{d.region_name}</Item>
            <Item label={t("dealers.fields.district")}>{d.district_name}</Item>
            <Item label={t("dealers.fields.address")}>{d.address}</Item>
            <Item label={t("dealers.fields.deliversLong")}>{d.delivers ? t("common.yes") : t("common.no")}</Item>
          </dl>
          {d.notes || d.owner_name ? (
            <dl className="grid gap-4 sm:grid-cols-2">
              <Item label={t("dealers.fields.owner")}>{d.owner_name}</Item>
              <Item label={t("dealers.fields.notes")}>{d.notes}</Item>
            </dl>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("dealers.sections.products")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ProductsPage dealerId={id} />
        </CardContent>
      </Card>

      <RecordHistory table="agro_dealers" recordId={id} />

      <RecordFormDialog
        open={editing}
        onOpenChange={setEditing}
        title={t("dealers.editTitle")}
        description={t("dealers.formDescription")}
        fields={form.fields}
        schema={form.schema}
        defaults={form.toValues(d)}
        editing
        onSave={save}
        wide
      />
    </>
  );
}
