"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createClient } from "@/lib/supabase/client";

/** Photos of an activity, stored privately and shown through signed URLs. */
export function ActivityPhotos({ activityId, canEdit }: { activityId: string; canEdit: boolean }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<{ id: string; path: string } | null>(null);

  const photos = useQuery({
    queryKey: ["activity-photos", activityId],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("farm_activity_photos").select("id, storage_path").eq("activity_id", activityId).order("created_at");
      if (error) throw error;
      if (!data.length) return [];
      const { data: signed } = await supabase.storage.from("activity-photos").createSignedUrls(data.map((p) => p.storage_path), 3600);
      return data.map((p, i) => ({ ...p, url: signed?.[i]?.signedUrl ?? null }));
    },
  });

  const remove = useMutation({
    mutationFn: async (p: { id: string; path: string }) => {
      const supabase = createClient();
      const del = await supabase.from("farm_activity_photos").delete().eq("id", p.id);
      if (del.error) throw del.error;
      await supabase.storage.from("activity-photos").remove([p.path]);
    },
    onSuccess: () => {
      setToDelete(null);
      toast.success(t("activities.photoDeleted"));
      void queryClient.invalidateQueries({ queryKey: ["activity-photos", activityId] });
      void queryClient.invalidateQueries({ queryKey: ["list"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.somethingWrong")),
  });

  if (photos.isPending) return <Skeleton className="h-20 w-full" />;
  if (!photos.data?.length) return null;

  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {photos.data.map((p) => (
          <li key={p.id} className="relative size-20 overflow-hidden rounded-md border bg-muted">
            {p.url ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
              <img src={p.url} alt={t("activities.photoAlt")} className="size-full object-cover" />
            ) : null}
            {canEdit ? (
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                className="absolute top-1 right-1"
                aria-label={t("activities.deletePhoto")}
                onClick={() => setToDelete({ id: p.id, path: p.storage_path })}
              >
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("activities.deletePhotoTitle")}
        description={t("activities.deletePhotoText")}
        confirmLabel={t("common.delete")}
        destructive
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
    </>
  );
}
