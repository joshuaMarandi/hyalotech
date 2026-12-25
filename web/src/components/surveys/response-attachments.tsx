"use client";

import { useRef, useState } from "react";
import { FileText, Paperclip, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { compressImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";
import type { ResponseAttachment } from "@/lib/sync/contract";

export const ATTACHMENT_BUCKET = "survey-attachments";
const TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 20;

export function parseAttachments(raw: unknown): ResponseAttachment[] {
  return Array.isArray(raw) ? (raw as ResponseAttachment[]).filter((a) => a && typeof a.path === "string") : [];
}

/** Supporting documents and photos of one response. */
export function ResponseAttachments({
  responseId,
  clientUuid,
  attachments,
  canEdit,
}: {
  responseId: string;
  clientUuid: string;
  attachments: ResponseAttachment[];
  canEdit: boolean;
}) {
  const t = useTranslations("responses.attachments");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<ResponseAttachment | null>(null);

  const urls = useQuery({
    queryKey: ["response-attachments", responseId, attachments.map((a) => a.path).join("|")],
    enabled: attachments.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data } = await createClient().storage.from(ATTACHMENT_BUCKET).createSignedUrls(attachments.map((a) => a.path), 3600);
      return new Map((data ?? []).map((d, i) => [attachments[i]!.path, d.signedUrl ?? null]));
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["response", responseId] });
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  const save = async (next: ResponseAttachment[]) => {
    const { error } = await createClient().rpc("set_response_attachments", { p_response: responseId, p_attachments: next as never });
    if (error) throw error;
  };

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    const supabase = createClient();
    const added: ResponseAttachment[] = [];
    try {
      for (const original of Array.from(list)) {
        if (attachments.length + added.length >= MAX_FILES) {
          toast.error(t("tooMany", { max: MAX_FILES }));
          break;
        }
        if (!TYPES.includes(original.type)) {
          toast.error(t("badType", { name: original.name }));
          continue;
        }
        const file = original.type.startsWith("image/") ? await compressImage(original) : original;
        if (file.size > MAX_BYTES) {
          toast.error(t("tooBig", { name: original.name }));
          continue;
        }
        const safe = original.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
        const path = `${clientUuid}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
        const up = await supabase.storage.from(ATTACHMENT_BUCKET).upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
        added.push({ path, name: original.name.slice(0, 200), mime: file.type, size: file.size });
      }
      if (added.length) {
        await save([...attachments, ...added]);
        toast.success(t("uploaded"));
      }
    } catch (e) {
      if (added.length) await supabase.storage.from(ATTACHMENT_BUCKET).remove(added.map((a) => a.path));
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
      refresh();
    }
  }

  const remove = useMutation({
    mutationFn: async (a: ResponseAttachment) => {
      await save(attachments.filter((x) => x.path !== a.path));
      await createClient().storage.from(ATTACHMENT_BUCKET).remove([a.path]);
    },
    onSuccess: () => {
      setToDelete(null);
      toast.success(t("deleted"));
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-figure">{t("title")}</h3>
      {attachments.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p> : null}
      {attachments.length > 0 && urls.isPending ? <Skeleton className="h-10 w-full" /> : null}
      {attachments.length > 0 && !urls.isPending ? (
        <ul className="space-y-1.5">
          {attachments.map((a) => {
            const url = urls.data?.get(a.path) ?? null;
            return (
              <li key={a.path} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                {url ? (
                  <a href={url} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate underline-offset-2 hover:underline">
                    {a.name}
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {a.name} ({t("notUploaded")})
                  </span>
                )}
                {canEdit ? (
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("delete", { name: a.name })} onClick={() => setToDelete(a)}>
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {canEdit && attachments.length < MAX_FILES ? (
        <>
          <input ref={input} type="file" accept={TYPES.join(",")} multiple hidden onChange={(e) => void upload(e.target.files)} />
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()}>
            <Paperclip aria-hidden />
            {uploading ? t("uploading") : t("add")}
          </Button>
        </>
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
    </section>
  );
}
