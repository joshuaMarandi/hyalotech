"use client";

import { useState } from "react";
import { Newspaper, Pin } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCan } from "@/components/providers/session-provider";
import { str, txt } from "@/components/finance/shared";
import { newsDataset, type NewsRow } from "@/lib/datasets";
import { ROLE_KEYS } from "@/lib/types";
import { newsSchema } from "@/lib/validation";

const col = createColumnHelper<typeof dataTableFeatures, NewsRow>();

/** Announcements, shown to every role or to the roles picked (FR-KNW-04). */
export function NewsPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const locale = useLocale();
  const canEdit = useCan("news", "edit");
  const [reading, setReading] = useState<NewsRow | null>(null);
  const roles = ROLE_KEYS.map((r) => ({ value: r, label: t(`roles.${r}`) }));
  const title = (r: NewsRow) => (locale === "sw" && r.title_sw ? r.title_sw : r.title_en);
  const today = new Date().toISOString().slice(0, 10);

  const columns: DataTableColumn<NewsRow>[] = [
    col.accessor("title_en", {
      header: t("news.fields.title"),
      cell: (c) => (
        <div className="flex min-w-56 items-start gap-2">
          {c.row.original.pinned ? <Pin className="mt-0.5 size-4 shrink-0 text-figure" aria-label={t("news.fields.pinned")} /> : null}
          <div>
            <div className="font-medium">{title(c.row.original)}</div>
            <div className="line-clamp-1 text-xs text-muted-foreground">{locale === "sw" && c.row.original.body_sw ? c.row.original.body_sw : c.row.original.body_en}</div>
          </div>
        </div>
      ),
    }),
    col.accessor("published_at", {
      header: t("news.fields.publishedAt"),
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" }) : ""}</span>,
    }),
    ...(canEdit
      ? [
          col.accessor("audience", {
            header: t("news.fields.audience"),
            cell: (c) => <span className="text-sm">{(c.getValue() ?? []).length === 0 ? t("news.everyone") : (c.getValue() ?? []).map((r) => t(`roles.${r}`)).join(", ")}</span>,
          }),
          col.accessor("published", {
            header: t("news.fields.status"),
            cell: (c) => {
              const r = c.row.original;
              if (!r.published) return <StatusBadge tone="warning">{t("news.draft")}</StatusBadge>;
              if (r.expires_on && r.expires_on < today) return <StatusBadge tone="neutral">{t("news.expired")}</StatusBadge>;
              return <StatusBadge tone="success">{t("news.published")}</StatusBadge>;
            },
          }),
        ]
      : []),
  ];

  const fields: FieldSpec[] = [
    { name: "title_en", label: t("news.fields.titleEn"), type: "text", required: true },
    { name: "title_sw", label: t("news.fields.titleSw"), type: "text" },
    { name: "body_en", label: t("news.fields.bodyEn"), type: "textarea", rows: 7, required: true },
    { name: "body_sw", label: t("news.fields.bodySw"), type: "textarea", rows: 7 },
    { name: "audience", label: t("news.fields.audience"), type: "multi", options: roles, hint: t("news.audienceHint"), span: "full" },
    { name: "expires_on", label: t("news.fields.expiresOn"), type: "date", span: "third" },
    { name: "pinned", label: t("news.fields.pinned"), type: "switch", span: "third" },
    { name: "published", label: t("news.fields.publishNow"), type: "switch", span: "third" },
  ];

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.news")}
        prefix="news"
        icon={Newspaper}
        module="news"
        table="news_posts"
        dataset={newsDataset}
        datasetKey="news"
        columns={columns}
        sortable={["title_en", "published_at"]}
        onRowClick={setReading}
        filters={canEdit ? [{ key: "published", label: t("news.fields.status"), options: [{ value: "yes", label: t("news.published") }, { value: "no", label: t("news.draft") }] }] : []}
        form={{
          wide: true,
          fields,
          schema: newsSchema,
          toValues: (r) => ({
            title_en: r?.title_en ?? "",
            title_sw: r?.title_sw ?? "",
            body_en: r?.body_en ?? "",
            body_sw: r?.body_sw ?? "",
            audience: r?.audience ?? [],
            expires_on: str(r?.expires_on),
            pinned: Boolean(r?.pinned),
            published: Boolean(r?.published),
          }),
          toRow: (v) => ({
            title_en: txt(v.title_en),
            title_sw: txt(v.title_sw),
            body_en: txt(v.body_en),
            body_sw: txt(v.body_sw),
            audience: Array.isArray(v.audience) ? v.audience : [],
            expires_on: txt(v.expires_on),
            pinned: Boolean(v.pinned),
            published: Boolean(v.published),
          }),
        }}
      />
      <Dialog open={reading !== null} onOpenChange={(o) => !o && setReading(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{reading ? title(reading) : ""}</DialogTitle>
            <DialogDescription>{reading?.published_at ? format.dateTime(new Date(reading.published_at), { dateStyle: "long" }) : t("news.draft")}</DialogDescription>
          </DialogHeader>
          <div className="whitespace-pre-line text-sm leading-relaxed">{reading ? (locale === "sw" && reading.body_sw ? reading.body_sw : reading.body_en) : ""}</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReading(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
