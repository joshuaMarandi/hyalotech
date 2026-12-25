"use client";

import { useState, useTransition } from "react";
import { Check, MessageSquareText, Undo2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import { dataTableFeatures, type DataTableColumn } from "@/components/shared/data-table/data-table";
import { FarmerCell, useCropOptions, useDay } from "@/components/finance/shared";
import { useCan } from "@/components/providers/session-provider";
import { inquiriesDataset, type InquiryRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { INQUIRY_STATUSES } from "@/lib/validation";
import { inquiryTone, useKg } from "./shared";

const col = createColumnHelper<typeof dataTableFeatures, InquiryRow>();

/**
 * Buyer inquiries. Farmer side ("farmer"): accept or decline; the buyer sees the
 * farmer's phone only after acceptance. Buyer side ("buyer"): own inquiries, withdraw.
 */
export function InquiriesPage({ side, embedded = false }: { side: "farmer" | "buyer"; embedded?: boolean }) {
  const t = useTranslations() as unknown as Translate;
  const day = useDay();
  const kg = useKg();
  const crops = useCropOptions();
  const canAnswer = useCan("produce_inquiries", "edit");
  const queryClient = useQueryClient();
  const [respond, setRespond] = useState<{ row: InquiryRow; accept: boolean } | null>(null);
  const [withdraw, setWithdraw] = useState<InquiryRow | null>(null);
  const [pending, start] = useTransition();
  const opts = (list: readonly string[], ns: string) => list.map((v) => ({ value: v, label: t(`${ns}.${v}`) }));

  const columns: DataTableColumn<InquiryRow>[] = [
    col.accessor("created_at", { header: t("produce.fields.date"), cell: (c) => <span className="whitespace-nowrap tabular-nums">{day(c.getValue())}</span> }),
    col.accessor("listing_code", {
      header: t("produce.fields.listing"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.row.original.crop_name_en}</div>
          <div className="font-mono text-xs text-muted-foreground">{c.getValue()}</div>
        </div>
      ),
    }),
    side === "farmer"
      ? col.accessor("buyer_name", {
          header: t("produce.fields.buyer"),
          cell: (c) => (
            <div className="text-sm">
              <div>{c.getValue()}</div>
              <div className="text-xs text-muted-foreground">{c.row.original.buyer_phone}</div>
            </div>
          ),
        })
      : col.accessor("farmer_name", {
          header: t("produce.fields.supplier"),
          cell: (c) => (
            <div className="text-sm">
              <FarmerCell name={c.getValue()} code={c.row.original.farmer_code} />
              {c.row.original.farmer_phone ? <div className="text-xs font-medium">{c.row.original.farmer_phone}</div> : null}
            </div>
          ),
        }),
    col.accessor("quantity_kg", { header: t("produce.fields.quantityKg"), cell: (c) => <span className="tabular-nums">{c.getValue() ? kg(c.getValue()) : "-"}</span> }),
    col.accessor("message", {
      header: t("produce.fields.message"),
      cell: (c) => (
        <div className="max-w-80 text-sm">
          <p className="line-clamp-2">{c.getValue()}</p>
          {c.row.original.reply ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{t("produce.replyLabel", { reply: c.row.original.reply })}</p> : null}
        </div>
      ),
    }),
    col.accessor("status", {
      header: t("produce.fields.status"),
      cell: (c) => <StatusBadge tone={inquiryTone[c.getValue() ?? ""] ?? "neutral"}>{t(`produce.inquiryStatuses.${c.getValue()}`)}</StatusBadge>,
    }),
  ];

  const doWithdraw = () =>
    start(async () => {
      const { error } = await createClient().rpc("withdraw_inquiry", { p_inquiry: withdraw?.id ?? "" });
      if (error) toast.error(error.message);
      else {
        toast.success(t("produce.inquiry.withdrawn"));
        void queryClient.invalidateQueries({ queryKey: ["list"] });
        setWithdraw(null);
      }
    });

  return (
    <>
      <CrudPage
        embedded={embedded}
        title={t("nav.produceInquiries")}
        prefix="produce.inquiry"
        icon={MessageSquareText}
        module="produce_inquiries"
        table="produce_inquiries"
        dataset={inquiriesDataset}
        datasetKey="produce-inquiries"
        columns={columns}
        sortable={["created_at", "status"]}
        noArchive
        filters={[
          { key: "status", label: t("produce.fields.status"), options: opts(INQUIRY_STATUSES, "produce.inquiryStatuses") },
          { key: "crop", label: t("produce.fields.crop"), options: crops },
        ]}
        rowActions={(r) =>
          r.status !== "pending" ? null : side === "farmer" && canAnswer ? (
            <>
              <DropdownMenuItem onSelect={() => setRespond({ row: r, accept: true })}>
                <Check aria-hidden />
                {t("produce.inquiry.accept")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setRespond({ row: r, accept: false })}>
                <X aria-hidden />
                {t("produce.inquiry.decline")}
              </DropdownMenuItem>
            </>
          ) : side === "buyer" ? (
            <DropdownMenuItem onSelect={() => setWithdraw(r)}>
              <Undo2 aria-hidden />
              {t("produce.inquiry.withdraw")}
            </DropdownMenuItem>
          ) : null
        }
      />
      {respond ? <RespondDialog key={`${respond.row.id}-${respond.accept}`} row={respond.row} accept={respond.accept} onClose={() => setRespond(null)} /> : null}
      <ConfirmDialog
        open={withdraw !== null}
        onOpenChange={(o) => !o && setWithdraw(null)}
        title={t("produce.inquiry.withdrawTitle")}
        description={t("produce.inquiry.withdrawText")}
        confirmLabel={t("produce.inquiry.withdraw")}
        pending={pending}
        onConfirm={doWithdraw}
      />
    </>
  );
}

function RespondDialog({ row, accept, onClose }: { row: InquiryRow; accept: boolean; onClose: () => void }) {
  const t = useTranslations("produce.inquiry");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const [reply, setReply] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const { error } = await createClient().rpc("respond_inquiry", { p_inquiry: row.id ?? "", p_accept: accept, p_reply: reply.trim() || undefined });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t(accept ? "accepted" : "declined"));
      void queryClient.invalidateQueries({ queryKey: ["list"] });
      onClose();
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t(accept ? "acceptTitle" : "declineTitle")}</DialogTitle>
          <DialogDescription>{t(accept ? "acceptText" : "declineText", { buyer: row.buyer_name ?? "" })}</DialogDescription>
        </DialogHeader>
        <blockquote className="rounded-lg bg-muted p-3 text-sm">{row.message}</blockquote>
        <Field>
          <FieldLabel htmlFor="inq_reply">{t("reply")}</FieldLabel>
          <Textarea id="inq_reply" rows={3} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button onClick={save} disabled={pending} variant={accept ? "default" : "destructive"}>
            {pending ? tc("saving") : t(accept ? "accept" : "decline")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
