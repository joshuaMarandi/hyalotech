"use client";

import { useState, useTransition } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { useCan } from "@/components/providers/session-provider";
import { useCropNames, usePestLibraryOptions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { ScanListRow } from "@/lib/datasets";
import { LibraryEntryDetails } from "./library-page";

export const scanTone: Record<string, StatusTone> = {
  pending: "neutral",
  diagnosed: "info",
  needs_review: "warning",
  confirmed: "success",
  corrected: "success",
};

type Candidate = { code: string; confidence: number };

function useScanPhoto(path: string | null | undefined) {
  return useQuery({
    queryKey: ["signed", "pest-scans", path],
    enabled: Boolean(path),
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().storage.from("pest-scans").createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || "-"}</dd>
    </div>
  );
}

/** Photo, AI candidates and the agronomist's confirmation for one scan. */
export function ScanReviewSheet({ scan, onOpenChange }: { scan: ScanListRow | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const canReview = useCan("pest_scans", "approve");
  const library = usePestLibraryOptions();
  const photo = useScanPhoto(scan?.photo_path);
  const [choice, setChoice] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const candidates = (Array.isArray(scan?.candidates) ? scan.candidates : []) as Candidate[];
  const byCode = (code: string | null | undefined) => library.data?.find((l) => l.code === code);
  const reviewed = scan?.status === "confirmed" || scan?.status === "corrected";
  const finalEntry = byCode(scan?.final_code);

  // Preselect the AI's top answer whenever another scan opens.
  const resetKey = scan && library.data ? scan.id : null;
  const [resetFor, setResetFor] = useState<string | null>(null);
  if (resetKey !== resetFor) {
    setResetFor(resetKey);
    setChoice(byCode(scan?.final_code ?? scan?.top_code)?.id ?? "");
    setNote("");
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["list"] });

  const runAi = () =>
    startTransition(async () => {
      const res = await fetch(`/api/v1/pest-scans/${scan!.id}/diagnose`, { method: "POST" });
      const body = (await res.json().catch(() => null)) as { data?: { ai_status: string }; error?: { message: string } } | null;
      if (!res.ok) return void toast.error(body?.error?.message ?? t("common.error"));
      toast[body?.data?.ai_status === "ok" ? "success" : "warning"](body?.data?.ai_status === "ok" ? t("scans.aiDone") : t("scans.aiUnavailable"));
      await refresh();
      onOpenChange(false);
    });

  const review = () =>
    startTransition(async () => {
      if (!choice) return void toast.error(t("scans.chooseEntry"));
      const { error } = await createClient().rpc("review_pest_scan", { p_scan_id: scan!.id, p_library_id: choice, p_note: note || undefined });
      if (error) return void toast.error(error.message);
      toast.success(t("scans.reviewed"));
      await refresh();
      onOpenChange(false);
    });

  const name = (en: string | null | undefined, sw: string | null | undefined) => (locale === "sw" ? sw || en : en || sw);
  const selected = library.data?.find((l) => l.id === choice);

  return (
    <Sheet open={Boolean(scan)} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,48rem)]">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{scan?.scan_code ?? t("scans.title")}</SheetTitle>
          <SheetDescription>
            {scan ? `${scan.farmer_name ?? ""} - ${scan.farmer_code ?? ""}` : null}
          </SheetDescription>
          {scan?.status ? (
            <div>
              <StatusBadge tone={scanTone[scan.status]}>{t(`scans.statuses.${scan.status as "pending"}`)}</StatusBadge>
            </div>
          ) : null}
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          {scan ? (
            <div className="space-y-6 p-6">
              {scan.photo_path ? (
                photo.data ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed URL from private storage
                  <img src={photo.data} alt={t("scans.photoAlt")} className="max-h-80 w-full rounded-lg border object-contain" />
                ) : (
                  <Skeleton className="h-64 w-full rounded-lg" />
                )
              ) : (
                <p className="text-sm text-muted-foreground">{t("scans.noPhoto")}</p>
              )}
              <dl>
                <Detail label={t("common.createdAt")}>{scan.created_at ? format.dateTime(new Date(scan.created_at), { dateStyle: "medium", timeStyle: "short" }) : null}</Detail>
                <Detail label={t("soil.fields.crop")}>{cropName(scan.crop)}</Detail>
                <Detail label={t("farms.fields.farmId")}>{scan.farm_code}</Detail>
                <Detail label={t("geo.region")}>{scan.region_name}</Detail>
                <Detail label={t("scans.fields.createdBy")}>{scan.created_by_name}</Detail>
                <Detail label={t("scans.fields.notes")}>{scan.notes}</Detail>
              </dl>

              <section className="space-y-3">
                <h3 className="text-sm font-medium">{t("scans.aiCandidates")}</h3>
                {scan.ai_status === "unavailable" || scan.ai_status === "error" ? (
                  <Alert>
                    <AlertDescription>{t("scans.aiNotRun")}</AlertDescription>
                  </Alert>
                ) : null}
                {candidates.length ? (
                  <ul className="space-y-2">
                    {candidates.map((c) => {
                      const entry = byCode(c.code);
                      return (
                        <li key={c.code} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                          <span>{entry?.name ?? c.code}</span>
                          <span className="tabular-nums text-muted-foreground">{format.number(c.confidence, { style: "percent" })}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : scan.ai_status === "ok" ? (
                  <p className="text-sm text-muted-foreground">{t("scans.noMatch")}</p>
                ) : null}
              </section>

              {reviewed ? (
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">{t("scans.fields.finalDiagnosis")}</h3>
                  <p className="text-sm">{name(scan.final_name_en, scan.final_name_sw)}</p>
                  <dl>
                    <Detail label={t("scans.fields.reviewedBy")}>{scan.reviewed_by_name}</Detail>
                    <Detail label={t("scans.fields.reviewNote")}>{scan.review_note}</Detail>
                  </dl>
                  {finalEntry ? <LibraryDetailsById id={finalEntry.id} /> : null}
                </section>
              ) : canReview ? (
                <section className="space-y-4">
                  <h3 className="text-sm font-medium">{t("scans.reviewTitle")}</h3>
                  {candidates.length ? (
                    <RadioGroup value={choice} onValueChange={setChoice} aria-label={t("scans.fields.finalDiagnosis")}>
                      {candidates.map((c) => {
                        const entry = byCode(c.code);
                        return entry ? (
                          <div key={entry.id} className="flex items-center gap-3">
                            <RadioGroupItem id={`cand_${entry.id}`} value={entry.id} />
                            <Label htmlFor={`cand_${entry.id}`}>{entry.name}</Label>
                          </div>
                        ) : null;
                      })}
                    </RadioGroup>
                  ) : null}
                  <Field>
                    <FieldLabel htmlFor="scan_final">{t("scans.otherEntry")}</FieldLabel>
                    <Select value={choice} onValueChange={setChoice}>
                      <SelectTrigger id="scan_final" className="w-full">
                        <SelectValue placeholder={t("scans.chooseEntry")} />
                      </SelectTrigger>
                      <SelectContent>
                        {(library.data ?? []).map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldDescription>{t("scans.otherEntryHint")}</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="scan_note">{t("scans.fields.reviewNote")}</FieldLabel>
                    <Textarea id="scan_note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                  </Field>
                  {selected ? <LibraryDetailsById id={selected.id} /> : null}
                </section>
              ) : null}
            </div>
          ) : null}
        </ScrollArea>
        {scan && !reviewed ? (
          <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
            {scan.photo_path ? (
              <Button variant="outline" disabled={pending} onClick={runAi}>
                {pending ? <Spinner /> : null}
                {scan.ai_status === "pending" ? t("scans.runAi") : t("scans.runAiAgain")}
              </Button>
            ) : null}
            {canReview ? (
              <Button disabled={pending || !choice} onClick={review}>
                {pending ? <Spinner /> : null}
                {choice && byCode(scan.top_code)?.id === choice ? t("scans.confirm") : t("scans.correct")}
              </Button>
            ) : null}
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Loads a library entry and shows its guidance. */
function LibraryDetailsById({ id }: { id: string }) {
  const entry = useQuery({
    queryKey: ["pest-library-entry", id],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().from("pest_library").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });
  return entry.data ? (
    <div className="rounded-lg border p-4">
      <LibraryEntryDetails entry={entry.data} />
    </div>
  ) : null;
}
