"use client";

import { useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Camera, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { Translate } from "@/components/shared/crud/crud-page";
import { DEMO } from "@/lib/demo-plots/options";
import { createClient } from "@/lib/supabase/client";
import { currentPosition } from "./shared";
import { useBlocks } from "./sections";

export const DEMO_BUCKET = "demo-plots";
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
/** Kinds allowed while the registration is still a draft. */
const DRAFT_KINDS = ["site", "signboard", "consent"];

type Photo = {
  id: string;
  kind: string;
  block_id: string | null;
  record_id: string | null;
  storage_path: string;
  file_name: string | null;
  mime_type: string | null;
  lat: number | null;
  lng: number | null;
  taken_at: string | null;
  caption: string | null;
};

const db = () => createClient() as unknown as SupabaseClient;

/** Site, block and visit photos with GPS and time stamp, kept in the private demo-plots bucket. */
export function PhotosSection({ plotId, status, canEdit }: { plotId: string; status: string; canEdit: boolean }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const queryClient = useQueryClient();
  const blocks = useBlocks(plotId);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("site");
  const [block, setBlock] = useState("");
  const [visit, setVisit] = useState("");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Photo | null>(null);
  const draft = status === "draft";
  const closed = status === "closed";
  const kinds = draft ? DRAFT_KINDS : DEMO.photoKind;

  const photos = useQuery({
    queryKey: ["demo-sub", "photos", plotId],
    queryFn: async () => {
      const { data, error } = await db().from("demo_plot_photos").select("*").eq("plot_id", plotId).order("created_at");
      if (error) throw error;
      const list = data as Photo[];
      const urls = list.length ? (await db().storage.from(DEMO_BUCKET).createSignedUrls(list.map((p) => p.storage_path), 3600)).data ?? [] : [];
      return list.map((p, i) => ({ ...p, url: urls[i]?.signedUrl ?? null }));
    },
  });
  const visits = useQuery({
    queryKey: ["demo-sub", "visit-options", plotId],
    enabled: !draft,
    queryFn: async () => {
      const { data, error } = await db().from("demo_plot_visits").select("id, visit_no, visited_at").eq("plot_id", plotId).order("visit_no");
      if (error) throw error;
      return data as { id: string; visit_no: number; visited_at: string }[];
    },
  });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    const pos = await currentPosition();
    for (const file of Array.from(files)) {
      if (!TYPES.includes(file.type)) {
        setError(t("demo.photos.badType"));
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError(t("demo.photos.tooBig"));
        continue;
      }
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${plotId}/${kind}/${crypto.randomUUID()}.${ext}`;
      const up = await db().storage.from(DEMO_BUCKET).upload(path, file, { contentType: file.type });
      if (up.error) {
        setError(up.error.message);
        continue;
      }
      const { error: insErr } = await db()
        .from("demo_plot_photos")
        .insert({
          plot_id: plotId,
          kind,
          block_id: block || null,
          record_id: kind === "visit" ? visit || null : null,
          storage_path: path,
          file_name: file.name.slice(0, 200),
          mime_type: file.type,
          lat: pos?.lat ?? null,
          lng: pos?.lng ?? null,
          taken_at: new Date(file.lastModified || Date.now()).toISOString(),
          caption: caption.trim() || null,
        });
      if (insErr) {
        await db().storage.from(DEMO_BUCKET).remove([path]);
        setError(insErr.message);
        continue;
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    void queryClient.invalidateQueries({ queryKey: ["demo-sub"] });
    void queryClient.invalidateQueries({ queryKey: ["demo-plot", plotId] });
    if (!pos) toast.warning(t("demo.photos.noGps"));
    setCaption("");
  }

  async function remove() {
    if (!toDelete) return;
    const { error } = await db().from("demo_plot_photos").delete().eq("id", toDelete.id);
    if (error) return void toast.error(error.message);
    await db().storage.from(DEMO_BUCKET).remove([toDelete.storage_path]);
    setToDelete(null);
    void queryClient.invalidateQueries({ queryKey: ["demo-sub"] });
  }

  const blockName = (id: string | null) => {
    const b = blocks.data?.find((x) => x.id === id);
    return b ? b.code : null;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{t("demo.sections.photos")}</CardTitle>
        <CardDescription>{t("demo.photos.rules")}</CardDescription>
        {canEdit && !closed ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              <Camera aria-hidden />
              {t("demo.photos.add")}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {photos.isPending ? (
          <Skeleton className="h-28 w-full" />
        ) : photos.isError ? (
          <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{photos.error.message}</p>
        ) : !photos.data.length ? (
          <p className="text-sm text-muted-foreground">{t("demo.photos.none")}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5">
            {photos.data.map((p) => (
              <li key={p.id} className="overflow-hidden rounded-lg border">
                {p.url && p.mime_type?.startsWith("image/") ? (
                  <a href={p.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from private storage */}
                    <img src={p.url} alt={p.caption ?? t(`demo.options.photoKind.${p.kind}`)} className="aspect-4/3 w-full object-cover" />
                  </a>
                ) : (
                  <a href={p.url ?? "#"} target="_blank" rel="noreferrer" className="flex aspect-4/3 items-center justify-center bg-muted text-xs">
                    {p.file_name ?? "PDF"}
                  </a>
                )}
                <div className="space-y-0.5 p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {t(`demo.options.photoKind.${p.kind}`)}
                      {blockName(p.block_id) ? ` · ${blockName(p.block_id)}` : ""}
                    </span>
                    {canEdit && !closed ? (
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("common.delete")} onClick={() => setToDelete(p)}>
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                  {p.caption ? <p className="text-muted-foreground">{p.caption}</p> : null}
                  <p className="text-muted-foreground">
                    {p.taken_at ? format.dateTime(new Date(p.taken_at), { dateStyle: "medium", timeStyle: "short" }) : t("demo.photos.noTime")}
                  </p>
                  <p className={p.lat === null ? "text-warning" : "text-muted-foreground"}>{p.lat === null ? t("demo.photos.noGpsShort") : `${p.lat}, ${p.lng}`}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("demo.photos.add")}</DialogTitle>
            <DialogDescription>{t("demo.photos.gpsNote")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t("demo.fields.photoKind")}</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kinds.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`demo.options.photoKind.${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("demo.fields.block")}</Label>
              <Select value={block || "none"} onValueChange={(v) => setBlock(v === "none" ? "" : v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("demo.allBlocks")}</SelectItem>
                  {(blocks.data ?? []).map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.code} {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {kind === "visit" ? (
              <div className="space-y-2">
                <Label>{t("demo.fields.visitNo")}</Label>
                <Select value={visit || "none"} onValueChange={(v) => setVisit(v === "none" ? "" : v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">-</SelectItem>
                    {(visits.data ?? []).map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {t("demo.visitN", { n: v.visit_no })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="demo-photo-caption">{t("demo.fields.caption")}</Label>
              <Input id="demo-photo-caption" value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)} />
            </div>
          </div>
          {error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p> : null}
          <input ref={input} type="file" accept={TYPES.join(",")} capture="environment" multiple hidden onChange={(e) => void upload(e.target.files)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("common.close")}
            </Button>
            <Button disabled={busy || (kind === "visit" && !visit)} onClick={() => input.current?.click()}>
              <Camera aria-hidden />
              {busy ? t("common.saving") : t("demo.photos.choose")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("demo.photos.deleteTitle")}
        confirmLabel={t("common.delete")}
        onConfirm={() => void remove()}
      />
    </Card>
  );
}
