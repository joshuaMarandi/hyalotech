"use client";

import { useRef, useState } from "react";
import { BookOpen, Download, ExternalLink, Paperclip } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { useCan } from "@/components/providers/session-provider";
import { txt, useCropOptions } from "@/components/finance/shared";
import { learningDataset, type LearningRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { KNOWLEDGE_TOPICS, RESOURCE_KINDS, learningSchema } from "@/lib/validation";

const col = createColumnHelper<typeof dataTableFeatures, LearningRow>();
const FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4"];
const MAX_FILE = 50 * 1024 * 1024;

/** Articles, videos, photos and documents for farmers and staff (FR-KNW-02). */
export function LearningPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const locale = useLocale();
  const crops = useCropOptions();
  const queryClient = useQueryClient();
  const canEdit = useCan("learning_resources", "edit");
  const [reading, setReading] = useState<LearningRow | null>(null);
  const [attachTo, setAttachTo] = useState<LearningRow | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const kinds = RESOURCE_KINDS.map((k) => ({ value: k, label: t(`learning.kinds.${k}`) }));
  const topics = KNOWLEDGE_TOPICS.map((k) => ({ value: k, label: t(`learning.topics.${k}`) }));
  const title = (r: LearningRow) => (locale === "sw" && r.title_sw ? r.title_sw : r.title_en);
  const summary = (r: LearningRow) => (locale === "sw" && r.summary_sw ? r.summary_sw : r.summary_en);

  const columns: DataTableColumn<LearningRow>[] = [
    col.accessor("title_en", {
      header: t("learning.fields.title"),
      cell: (c) => (
        <div className="min-w-56">
          <div className="font-medium">{title(c.row.original)}</div>
          <div className="line-clamp-1 text-xs text-muted-foreground">{summary(c.row.original)}</div>
        </div>
      ),
    }),
    col.accessor("kind", { header: t("learning.fields.kind"), cell: (c) => <StatusBadge tone="neutral">{t(`learning.kinds.${c.getValue()}`)}</StatusBadge> }),
    col.accessor("category", { header: t("learning.fields.category"), cell: (c) => <span className="text-sm">{t(`learning.topics.${c.getValue()}`)}</span> }),
    col.accessor("published_at", {
      header: t("learning.fields.publishedAt"),
      cell: (c) =>
        c.row.original.published ? (
          <span className="whitespace-nowrap tabular-nums">{c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium" }) : ""}</span>
        ) : (
          <StatusBadge tone="warning">{t("learning.draft")}</StatusBadge>
        ),
    }),
  ];

  const fields: FieldSpec[] = [
    { name: "kind", label: t("learning.fields.kind"), type: "select", options: kinds, required: true },
    { name: "category", label: t("learning.fields.category"), type: "select", options: topics, required: true },
    { name: "title_en", label: t("learning.fields.titleEn"), type: "text", required: true },
    { name: "title_sw", label: t("learning.fields.titleSw"), type: "text" },
    { name: "summary_en", label: t("learning.fields.summaryEn"), type: "textarea", rows: 2 },
    { name: "summary_sw", label: t("learning.fields.summarySw"), type: "textarea", rows: 2 },
    { name: "body_en", label: t("learning.fields.bodyEn"), type: "textarea", rows: 8 },
    { name: "body_sw", label: t("learning.fields.bodySw"), type: "textarea", rows: 8 },
    { name: "video_url", label: t("learning.fields.videoUrl"), type: "url", placeholder: "https://", hint: t("learning.videoHint"), span: "full" },
    { name: "crops", label: t("learning.fields.crops"), type: "multi", options: crops, span: "full" },
    { name: "published", label: t("learning.fields.publishNow"), type: "switch", span: "full" },
  ];

  const attach = async (files: FileList | null) => {
    const file = files?.[0];
    const row = attachTo;
    setAttachTo(null);
    if (!file || !row?.id) return;
    if (!FILE_TYPES.includes(file.type) || file.size > MAX_FILE) return void toast.error(t("learning.badFile"));
    const supabase = createClient();
    const ext = file.name.includes(".") ? file.name.split(".").pop() : "bin";
    const path = `${row.id}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from("learning").upload(path, file, { contentType: file.type });
    if (up.error) return void toast.error(up.error.message);
    const { error } = await supabase.from("learning_resources").update({ storage_path: path }).eq("id", row.id);
    if (error) {
      await supabase.storage.from("learning").remove([path]);
      return void toast.error(error.message);
    }
    if (row.storage_path) await supabase.storage.from("learning").remove([row.storage_path]);
    toast.success(t("learning.attached"));
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.learningCentre")}
        prefix="learning"
        icon={BookOpen}
        module="learning_resources"
        table="learning_resources"
        dataset={learningDataset}
        datasetKey="learning-resources"
        columns={columns}
        sortable={["title_en", "published_at"]}
        onRowClick={setReading}
        filters={[
          { key: "category", label: t("learning.fields.category"), options: topics },
          { key: "kind", label: t("learning.fields.kind"), options: kinds },
          { key: "crop", label: t("learning.fields.crops"), options: crops },
          ...(canEdit ? [{ key: "published", label: t("learning.fields.status"), options: [{ value: "yes", label: t("learning.published") }, { value: "no", label: t("learning.draft") }] }] : []),
        ]}
        rowActions={(r) =>
          canEdit ? (
            <DropdownMenuItem
              onSelect={() => {
                setAttachTo(r);
                setTimeout(() => fileRef.current?.click(), 0);
              }}
            >
              <Paperclip aria-hidden />
              {r.storage_path ? t("learning.replaceFile") : t("learning.attachFile")}
            </DropdownMenuItem>
          ) : null
        }
        form={{
          wide: true,
          fields,
          schema: learningSchema,
          toValues: (r) => ({
            kind: r?.kind ?? "article",
            category: r?.category ?? "soil_fertility",
            title_en: r?.title_en ?? "",
            title_sw: r?.title_sw ?? "",
            summary_en: r?.summary_en ?? "",
            summary_sw: r?.summary_sw ?? "",
            body_en: r?.body_en ?? "",
            body_sw: r?.body_sw ?? "",
            video_url: r?.video_url ?? "",
            crops: r?.crops ?? [],
            published: Boolean(r?.published),
          }),
          toRow: (v) => ({
            kind: v.kind,
            category: v.category,
            title_en: txt(v.title_en),
            title_sw: txt(v.title_sw),
            summary_en: txt(v.summary_en),
            summary_sw: txt(v.summary_sw),
            body_en: txt(v.body_en),
            body_sw: txt(v.body_sw),
            video_url: txt(v.video_url),
            crops: Array.isArray(v.crops) ? v.crops : [],
            published: Boolean(v.published),
          }),
        }}
      />
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept={FILE_TYPES.join(",")}
        onChange={(e) => {
          void attach(e.target.files);
          e.target.value = "";
        }}
      />
      <ReaderDialog resource={reading} onClose={() => setReading(null)} />
    </>
  );
}

/** Shows a resource. The body is plain text; nothing in it is run as HTML. */
function ReaderDialog({ resource, onClose }: { resource: LearningRow | null; onClose: () => void }) {
  const t = useTranslations() as unknown as Translate;
  const locale = useLocale();
  const sw = locale === "sw";
  const r = resource;

  const open = async () => {
    if (!r?.storage_path) return;
    const { data, error } = await createClient().storage.from("learning").createSignedUrl(r.storage_path, 600);
    if (error) return void toast.error(error.message);
    window.open(data.signedUrl, "_blank", "noopener");
  };

  return (
    <Dialog open={r !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{r ? (sw && r.title_sw ? r.title_sw : r.title_en) : ""}</DialogTitle>
          <DialogDescription>{r ? (sw && r.summary_sw ? r.summary_sw : r.summary_en) : ""}</DialogDescription>
        </DialogHeader>
        <div className="whitespace-pre-line text-sm leading-relaxed">{r ? (sw && r.body_sw ? r.body_sw : r.body_en) : ""}</div>
        <div className="flex flex-wrap gap-2">
          {r?.video_url ? (
            <Button variant="outline" asChild>
              <a href={r.video_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden />
                {t("learning.watchVideo")}
              </a>
            </Button>
          ) : null}
          {r?.storage_path ? (
            <Button variant="outline" onClick={() => void open()}>
              <Download aria-hidden />
              {t("learning.openFile")}
            </Button>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
