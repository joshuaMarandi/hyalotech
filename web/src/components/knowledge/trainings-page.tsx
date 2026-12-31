"use client";

import { useRef, useState, useTransition } from "react";
import { Download, GraduationCap, Paperclip, Trash2, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { FarmerPicker, type FarmerOption } from "@/components/forms/farmer-picker";
import { useCan } from "@/components/providers/session-provider";
import { num, txt } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import { trainingsDataset, type TrainingRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { KNOWLEDGE_TOPICS, TRAINING_STATUSES, trainingSchema } from "@/lib/validation";

const col = createColumnHelper<typeof dataTableFeatures, TrainingRow>();
const tone: Record<string, StatusTone> = { planned: "info", done: "success", cancelled: "neutral" };
const MATERIAL_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
const MAX_MATERIAL = 20 * 1024 * 1024;

/** "2026-12-13T09:00" in local time, for datetime-local inputs. */
const toLocal = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Training sessions, attendance and materials (FR-KNW-01). */
export function TrainingsPage({ mode = "list" }: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const regions = useRegions();
  const [open, setOpen] = useState<TrainingRow | null>(null);
  const topics = KNOWLEDGE_TOPICS.map((k) => ({ value: k, label: t(`learning.topics.${k}`) }));
  const statuses = TRAINING_STATUSES.map((s) => ({ value: s, label: t(`trainings.statuses.${s}`) }));

  const columns: DataTableColumn<TrainingRow>[] = [
    col.accessor("starts_at", {
      header: t("trainings.fields.startsAt"),
      cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.getValue() ? format.dateTime(new Date(c.getValue()!), { dateStyle: "medium", timeStyle: "short" }) : ""}</span>,
    }),
    col.accessor("title", {
      header: t("trainings.fields.title"),
      cell: (c) => (
        <div className="min-w-48">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{t(`learning.topics.${c.row.original.topic}`)}</div>
        </div>
      ),
    }),
    col.accessor("venue", {
      header: t("trainings.fields.venue"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">{[c.row.original.district_name, c.row.original.region_name].filter(Boolean).join(", ")}</div>
        </div>
      ),
    }),
    col.accessor("attended_count", {
      header: t("trainings.fields.attendance"),
      cell: (c) => (
        <span className="tabular-nums">
          {t("trainings.attendanceOf", { attended: c.getValue() ?? 0, registered: c.row.original.registered_count ?? 0 })}
        </span>
      ),
    }),
    col.accessor("status", { header: t("trainings.fields.status"), cell: (c) => <StatusBadge tone={tone[c.getValue()] ?? "neutral"}>{t(`trainings.statuses.${c.getValue()}`)}</StatusBadge> }),
  ];

  const fields: FieldSpec[] = [
    { name: "title", label: t("trainings.fields.title"), type: "text", required: true, span: "full" },
    { name: "topic", label: t("trainings.fields.topic"), type: "select", options: topics, required: true },
    { name: "status", label: t("trainings.fields.status"), type: "select", options: statuses, required: true },
    { name: "starts_at", label: t("trainings.fields.startsAt"), type: "datetime", required: true },
    { name: "ends_at", label: t("trainings.fields.endsAt"), type: "datetime" },
    { name: "venue", label: t("trainings.fields.venue"), type: "text", required: true, span: "full" },
    { name: "region_id", label: t("trainings.fields.region"), type: "location", depth: "district", districtField: "district_id" },
    { name: "district_id", label: t("trainings.fields.district"), type: "hidden" },
    { name: "trainer", label: t("trainings.fields.trainer"), type: "text" },
    { name: "capacity", label: t("trainings.fields.capacity"), type: "number", integer: true },
    { name: "description", label: t("trainings.fields.description"), type: "textarea", rows: 3, span: "full" },
  ];

  return (
    <>
      <CrudPage
      mode={mode}
      newRoute
        title={t("nav.trainings")}
        prefix="trainings"
        icon={GraduationCap}
        module="trainings"
        table="trainings"
        dataset={trainingsDataset}
        datasetKey="trainings"
        columns={columns}
        sortable={["starts_at", "title", "attended_count"]}
        onRowClick={setOpen}
        filters={[
          { key: "when", label: t("trainings.fields.when"), options: [{ value: "upcoming", label: t("trainings.upcoming") }, { value: "past", label: t("trainings.past") }] },
          { key: "topic", label: t("trainings.fields.topic"), options: topics },
          { key: "status", label: t("trainings.fields.status"), options: statuses },
          { key: "region", label: t("geo.region"), options: (regions.data ?? []).map((r) => ({ value: String(r.id), label: r.name })) },
        ]}
        form={{
          wide: true,
          fields,
          schema: trainingSchema,
          toValues: (r) => ({
            title: r?.title ?? "",
            topic: r?.topic ?? "soil_fertility",
            description: r?.description ?? "",
            venue: r?.venue ?? "",
            region_id: r?.region_id ? String(r.region_id) : "",
            district_id: r?.district_id ? String(r.district_id) : "",
            starts_at: toLocal(r?.starts_at),
            ends_at: toLocal(r?.ends_at),
            trainer: r?.trainer ?? "",
            capacity: r?.capacity ? String(r.capacity) : "",
            status: r?.status ?? "planned",
          }),
          toRow: (v) => ({
            title: txt(v.title),
            topic: v.topic,
            description: txt(v.description),
            venue: txt(v.venue),
            region_id: num(v.region_id),
            district_id: num(v.district_id),
            starts_at: new Date(String(v.starts_at)).toISOString(),
            ends_at: v.ends_at ? new Date(String(v.ends_at)).toISOString() : null,
            trainer: txt(v.trainer),
            capacity: num(v.capacity),
            status: v.status,
          }),
        }}
      />
      <TrainingDialog training={open} onClose={() => setOpen(null)} />
    </>
  );
}

function TrainingDialog({ training, onClose }: { training: TrainingRow | null; onClose: () => void }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const queryClient = useQueryClient();
  const canEdit = useCan("trainings", "edit");
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const id = training?.id ?? null;

  const attendance = useQuery({
    queryKey: ["training-attendance", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("training_attendance")
        .select("id, attended, farmer_id, farmers(farmer_code, full_name)")
        .eq("training_id", id!)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const materials = useQuery({
    queryKey: ["training-materials", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient().from("training_materials").select("id, name, storage_path, size_bytes").eq("training_id", id!).order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["training-attendance", id] });
    await queryClient.invalidateQueries({ queryKey: ["training-materials", id] });
    await queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const register = () =>
    startTransition(async () => {
      if (!farmer || !id) return;
      const { error } = await createClient().from("training_attendance").insert({ training_id: id, farmer_id: farmer.id });
      if (error) return void toast.error(error.code === "23505" ? t("trainings.alreadyRegistered") : error.message);
      setFarmer(null);
      await refresh();
    });

  const mark = (rowId: string, attended: boolean) =>
    startTransition(async () => {
      const { error } = await createClient().from("training_attendance").update({ attended }).eq("id", rowId);
      if (error) return void toast.error(error.message);
      await refresh();
    });

  const unregister = (rowId: string) =>
    startTransition(async () => {
      const { error } = await createClient().from("training_attendance").delete().eq("id", rowId);
      if (error) return void toast.error(error.message);
      await refresh();
    });

  const upload = (files: FileList | null) =>
    startTransition(async () => {
      const file = files?.[0];
      if (!file || !id) return;
      if (!MATERIAL_TYPES.includes(file.type) || file.size > MAX_MATERIAL) return void toast.error(t("trainings.badFile"));
      const supabase = createClient();
      const ext = file.name.includes(".") ? file.name.split(".").pop() : "bin";
      const path = `${id}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from("training-materials").upload(path, file, { contentType: file.type });
      if (up.error) return void toast.error(up.error.message);
      const ins = await supabase.from("training_materials").insert({ training_id: id, name: file.name.slice(0, 200), storage_path: path, mime_type: file.type, size_bytes: file.size });
      if (ins.error) {
        await supabase.storage.from("training-materials").remove([path]);
        return void toast.error(ins.error.message);
      }
      toast.success(t("trainings.uploaded"));
      await refresh();
    });

  const download = async (path: string) => {
    const { data, error } = await createClient().storage.from("training-materials").createSignedUrl(path, 300);
    if (error) return void toast.error(error.message);
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const removeMaterial = (m: { id: string; storage_path: string }) =>
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("training_materials").delete().eq("id", m.id);
      if (error) return void toast.error(error.message);
      await supabase.storage.from("training-materials").remove([m.storage_path]);
      await refresh();
    });

  return (
    <Dialog open={training !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{training?.title}</DialogTitle>
          <DialogDescription>
            {training
              ? `${training.starts_at ? format.dateTime(new Date(training.starts_at), { dateStyle: "full", timeStyle: "short" }) : ""} - ${training.venue}${
                  training.trainer ? `. ${t("trainings.by", { trainer: training.trainer })}` : ""
                }`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {training?.description ? <p className="whitespace-pre-line text-sm">{training.description}</p> : null}

        <section className="space-y-2">
          <h3 className="text-sm font-medium">
            {t("trainings.fields.attendance")} ({t("trainings.attendanceOf", { attended: training?.attended_count ?? 0, registered: training?.registered_count ?? 0 })})
          </h3>
          {canEdit ? (
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <FarmerPicker id="t_farmer" value={farmer} onChange={setFarmer} />
              </div>
              <Button type="button" variant="outline" disabled={!farmer || pending} onClick={register}>
                <UserPlus aria-hidden />
                {t("trainings.register")}
              </Button>
            </div>
          ) : null}
          {attendance.isLoading ? (
            <Spinner />
          ) : attendance.data?.length ? (
            <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
              {attendance.data.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                  <Checkbox
                    checked={a.attended}
                    disabled={!canEdit || pending}
                    onCheckedChange={(c) => mark(a.id, Boolean(c))}
                    aria-label={t("trainings.markAttended", { name: a.farmers?.full_name ?? "" })}
                  />
                  <div className="min-w-0 flex-1">
                    <div>{a.farmers?.full_name}</div>
                    <div className="text-xs text-muted-foreground">{a.farmers?.farmer_code}</div>
                  </div>
                  {canEdit ? (
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t("trainings.unregister")} disabled={pending} onClick={() => unregister(a.id)}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("trainings.noAttendance")}</p>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-medium">{t("trainings.materials")}</h3>
          {materials.data?.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {materials.data.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-3 py-2">
                  <Paperclip className="size-4 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("trainings.download", { name: m.name })} onClick={() => void download(m.storage_path)}>
                    <Download aria-hidden />
                  </Button>
                  {canEdit ? (
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t("trainings.removeMaterial")} disabled={pending} onClick={() => removeMaterial(m)}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("trainings.noMaterials")}</p>
          )}
          {canEdit ? (
            <>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileRef.current?.click()}>
                {pending ? <Spinner /> : <Paperclip aria-hidden />}
                {t("trainings.addMaterial")}
              </Button>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                accept={MATERIAL_TYPES.join(",")}
                onChange={(e) => {
                  upload(e.target.files);
                  e.target.value = "";
                }}
              />
            </>
          ) : null}
        </section>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
