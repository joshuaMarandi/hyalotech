"use client";

import { useRef, useState } from "react";
import { BadgeCheck, FileText, ImagePlus, Trash2, Wheat } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { StatusTone } from "@/components/shared/status-badge";
import { compressImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export const LISTING_BUCKET = "produce-listings";
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_BYTES = 5 * 1024 * 1024;

export const listingTone: Record<string, StatusTone> = { draft: "neutral", published: "success", paused: "warning", closed: "neutral" };
export const inquiryTone: Record<string, StatusTone> = { pending: "warning", accepted: "success", declined: "danger", withdrawn: "neutral" };
export const orderTone: Record<string, StatusTone> = {
  pending: "warning",
  confirmed: "info",
  in_transit: "info",
  delivered: "info",
  completed: "success",
  declined: "danger",
  cancelled: "neutral",
};
export const requestTone: Record<string, StatusTone> = { open: "info", fulfilled: "success", closed: "neutral", cancelled: "neutral" };

/** kg with a thousands separator, e.g. "1,500 kg". */
export function useKg() {
  const format = useFormatter();
  return (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? "-" : `${format.number(Number(v), { maximumFractionDigits: 0 })} kg`);
}

/** A small "verified" mark, shown only when someone with the right has verified the value. */
export function Verified({ show, label }: { show: boolean | null | undefined; label: string }) {
  if (!show) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-success" title={label}>
      <BadgeCheck className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

/** The listing's first photo through a signed link, or a plain placeholder. */
export function ListingPhoto({ path, alt, className }: { path: string | null | undefined; alt: string; className?: string }) {
  const url = useQuery({
    queryKey: ["listing-photo", path],
    enabled: Boolean(path),
    staleTime: 30 * 60 * 1000,
    queryFn: async () => (await createClient().storage.from(LISTING_BUCKET).createSignedUrl(path ?? "", 3600)).data?.signedUrl ?? null,
  });
  if (path && url.data) {
    // eslint-disable-next-line @next/next/no-img-element -- signed storage links change every hour
    return <img src={url.data} alt={alt} className={cn("object-cover", className)} />;
  }
  return (
    <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
      {path && url.isPending ? <Skeleton className="size-full" /> : <Wheat className="size-8" aria-hidden />}
    </div>
  );
}

type FileRow = { id: string; kind: string; storage_path: string; file_name: string; mime_type: string; url: string | null };

/** Photos and certificates of a listing. Editors can add and remove them. */
export function ListingFiles({ listingId, canEdit }: { listingId: string; canEdit: boolean }) {
  const t = useTranslations("produce.files");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const photoInput = useRef<HTMLInputElement>(null);
  const certInput = useRef<HTMLInputElement>(null);
  const [toDelete, setToDelete] = useState<FileRow | null>(null);
  const [uploading, setUploading] = useState(false);

  const files = useQuery({
    queryKey: ["listing-files", listingId],
    queryFn: async (): Promise<FileRow[]> => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("produce_listing_files")
        .select("id, kind, storage_path, file_name, mime_type")
        .eq("listing_id", listingId)
        .order("created_at");
      if (error) throw error;
      if (!data.length) return [];
      const { data: signed } = await supabase.storage.from(LISTING_BUCKET).createSignedUrls(data.map((r) => r.storage_path), 3600);
      return data.map((r, i) => ({ ...r, url: signed?.[i]?.signedUrl ?? null }));
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["listing-files", listingId] });
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  async function upload(list: FileList | null, kind: "photo" | "certificate") {
    if (!list?.length) return;
    setUploading(true);
    const supabase = createClient();
    try {
      for (const original of Array.from(list)) {
        if (!TYPES.includes(original.type) || (kind === "photo" && original.type === "application/pdf")) {
          toast.error(t("badType", { name: original.name }));
          continue;
        }
        const file = original.type.startsWith("image/") ? await compressImage(original) : original;
        if (file.size > MAX_BYTES) {
          toast.error(t("tooBig", { name: original.name }));
          continue;
        }
        const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
        const path = `${listingId}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from(LISTING_BUCKET).upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
        const row = await supabase
          .from("produce_listing_files")
          .insert({ listing_id: listingId, kind, storage_path: path, file_name: original.name.slice(0, 200), mime_type: file.type, size_bytes: file.size });
        if (row.error) {
          await supabase.storage.from(LISTING_BUCKET).remove([path]);
          throw row.error;
        }
      }
      toast.success(t("uploaded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      refresh();
    }
  }

  const remove = useMutation({
    mutationFn: async (f: FileRow) => {
      const supabase = createClient();
      const del = await supabase.from("produce_listing_files").delete().eq("id", f.id);
      if (del.error) throw del.error;
      await supabase.storage.from(LISTING_BUCKET).remove([f.storage_path]);
    },
    onSuccess: () => {
      setToDelete(null);
      toast.success(t("deleted"));
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (files.isPending) return <Skeleton className="h-24 w-full" />;
  if (files.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{files.error.message}</p>;
  const photos = files.data.filter((f) => f.kind === "photo");
  const certs = files.data.filter((f) => f.kind === "certificate");

  return (
    <div className="space-y-3">
      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id} className="relative overflow-hidden rounded-lg border">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noopener">
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed storage link */}
                  <img src={p.url} alt={p.file_name} className="aspect-4/3 w-full object-cover" />
                </a>
              ) : null}
              {canEdit ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  className="absolute top-1 right-1"
                  aria-label={t("delete", { name: p.file_name })}
                  onClick={() => setToDelete(p)}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noPhotos")}</p>
      )}
      {certs.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {certs.map((c) => (
            <li key={c.id} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
              <FileText className="size-3.5 text-muted-foreground" aria-hidden />
              {c.url ? (
                <a href={c.url} target="_blank" rel="noopener" className="max-w-48 truncate underline-offset-2 hover:underline">
                  {c.file_name}
                </a>
              ) : (
                <span className="max-w-48 truncate">{c.file_name}</span>
              )}
              {canEdit ? (
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t("delete", { name: c.file_name })} onClick={() => setToDelete(c)}>
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void upload(e.target.files, "photo")} />
          <input ref={certInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden onChange={(e) => void upload(e.target.files, "certificate")} />
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => photoInput.current?.click()}>
            <ImagePlus aria-hidden />
            {t("addPhotos")}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => certInput.current?.click()}>
            <FileText aria-hidden />
            {t("addCertificate")}
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("deleteTitle")}
        description={t("deleteText")}
        confirmLabel={tc("delete")}
        destructive
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
    </div>
  );
}
