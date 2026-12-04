"use client";

import { useRef, useState } from "react";
import { Camera, ImageOff, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { createClient } from "@/lib/supabase/client";
import { compressImage, IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/image";

/** Photo gallery of a farm, stored privately and shown through signed URLs. */
export function FarmPhotos({ farmId, canEdit }: { farmId: string; canEdit: boolean }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [toDelete, setToDelete] = useState<{ id: string; path: string } | null>(null);

  const photos = useQuery({
    queryKey: ["farm-photos", farmId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("farm_photos").select("id, storage_path, caption, created_at").eq("farm_id", farmId).order("created_at");
      if (error) throw error;
      if (!data.length) return [];
      const { data: signed } = await supabase.storage.from("farm-photos").createSignedUrls(data.map((p) => p.storage_path), 3600);
      return data.map((p, i) => ({ ...p, url: signed?.[i]?.signedUrl ?? null }));
    },
  });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const supabase = createClient();
      for (const file of files) {
        if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) throw new Error(t("farmers.photoTooLarge"));
        const blob = await compressImage(file);
        const path = `${farmId}/${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from("farm-photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        const ins = await supabase.from("farm_photos").insert({ farm_id: farmId, storage_path: path, taken_at: new Date(file.lastModified).toISOString() });
        if (ins.error) {
          await supabase.storage.from("farm-photos").remove([path]);
          throw ins.error;
        }
      }
    },
    onSuccess: () => {
      toast.success(t("farms.photosAdded"));
      void queryClient.invalidateQueries({ queryKey: ["farm-photos", farmId] });
      void queryClient.invalidateQueries({ queryKey: ["list"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.somethingWrong")),
  });

  const remove = useMutation({
    mutationFn: async (p: { id: string; path: string }) => {
      const supabase = createClient();
      const del = await supabase.from("farm_photos").delete().eq("id", p.id);
      if (del.error) throw del.error;
      await supabase.storage.from("farm-photos").remove([p.path]);
    },
    onSuccess: () => {
      setToDelete(null);
      toast.success(t("farms.photoDeleted"));
      void queryClient.invalidateQueries({ queryKey: ["farm-photos", farmId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.somethingWrong")),
  });

  return (
    <div className="space-y-3">
      {canEdit ? (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
            {upload.isPending ? <Spinner /> : <Camera aria-hidden />}
            {t("farms.addPhotos")}
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={IMAGE_TYPES.join(",")}
            className="sr-only"
            aria-label={t("farms.addPhotos")}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) upload.mutate(files);
            }}
          />
        </div>
      ) : null}
      {photos.isPending ? (
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : photos.data?.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {photos.data.map((p) => (
            <figure key={p.id} className="group relative aspect-square overflow-hidden rounded-lg border bg-muted">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                  <img src={p.url} alt={p.caption ?? t("farms.photoAlt")} className="size-full object-cover" loading="lazy" />
                </a>
              ) : (
                <ImageOff className="m-auto size-6 text-muted-foreground" aria-hidden />
              )}
              {canEdit ? (
                <Button
                  size="icon-sm"
                  variant="destructive"
                  className="absolute top-1.5 right-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={t("farms.deletePhoto")}
                  onClick={() => setToDelete({ id: p.id, path: p.storage_path })}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </figure>
          ))}
        </div>
      ) : (
        <EmptyState icon={Camera} title={t("farms.noPhotos")} className="border-0" />
      )}
      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("farms.deletePhotoTitle")}
        description={t("farms.deletePhotoDescription")}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
    </div>
  );
}
