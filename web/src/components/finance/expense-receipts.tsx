"use client";

import { useState } from "react";
import { FileText, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createClient } from "@/lib/supabase/client";

export const RECEIPT_BUCKET = "expense-receipts";
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

type Receipt = { id: string; storage_path: string; file_name: string; mime_type: string; url: string | null };

/** Receipts of an expense, stored privately and opened through signed links. */
export function ExpenseReceipts({ expenseId, canEdit }: { expenseId: string; canEdit: boolean }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<Receipt | null>(null);

  const receipts = useQuery({
    queryKey: ["expense-receipts", expenseId],
    queryFn: async (): Promise<Receipt[]> => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("farm_expense_receipts")
        .select("id, storage_path, file_name, mime_type")
        .eq("expense_id", expenseId)
        .order("created_at");
      if (error) throw error;
      if (!data.length) return [];
      const { data: signed } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrls(data.map((r) => r.storage_path), 3600);
      return data.map((r, i) => ({ ...r, url: signed?.[i]?.signedUrl ?? null }));
    },
  });

  const remove = useMutation({
    mutationFn: async (r: Receipt) => {
      const supabase = createClient();
      const del = await supabase.from("farm_expense_receipts").delete().eq("id", r.id);
      if (del.error) throw del.error;
      await supabase.storage.from(RECEIPT_BUCKET).remove([r.storage_path]);
    },
    onSuccess: () => {
      setToDelete(null);
      toast.success(t("finance.receipts.deleted"));
      void queryClient.invalidateQueries({ queryKey: ["expense-receipts", expenseId] });
      void queryClient.invalidateQueries({ queryKey: ["list"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (receipts.isPending) return <Skeleton className="h-8 w-48" />;
  if (receipts.isError) return <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{receipts.error.message}</p>;
  if (!receipts.data.length) return null;

  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {receipts.data.map((r) => (
          <li key={r.id} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
            <FileText className="size-3.5 text-muted-foreground" aria-hidden />
            {r.url ? (
              <a href={r.url} target="_blank" rel="noopener" className="max-w-48 truncate underline-offset-2 hover:underline">
                {r.file_name}
              </a>
            ) : (
              <span className="max-w-48 truncate">{r.file_name}</span>
            )}
            {canEdit ? (
              <Button type="button" variant="ghost" size="icon-sm" aria-label={t("finance.receipts.delete", { name: r.file_name })} onClick={() => setToDelete(r)}>
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("finance.receipts.deleteTitle")}
        description={t("finance.receipts.deleteText")}
        confirmLabel={t("common.delete")}
        destructive
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      />
    </>
  );
}
