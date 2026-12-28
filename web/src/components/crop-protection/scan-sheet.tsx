"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { LifeBuoy, Phone, Send, Sparkles } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { useCropNames, usePestLibraryOptions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { ScanListRow } from "@/lib/datasets";
import { cn } from "@/lib/utils";
import { LibraryEntryDetails } from "./library-page";

export const scanTone: Record<string, StatusTone> = {
  pending: "neutral",
  diagnosed: "success",
  needs_review: "warning",
  confirmed: "success",
  corrected: "success",
};

/** Below this the farmer is told the answer is uncertain (same value as the server). */
const LOW_CONFIDENCE = 0.7;
const AI_ERRORS = ["ai_disabled", "ai_rate_limited", "ai_refused", "ai_error"] as const;
type AiErrorCode = (typeof AI_ERRORS)[number];

type Candidate = { code: string; confidence: number };
type Message = { id: number; role: string; content: string; created_at: string };
type Contacts = {
  people: { kind: "field_officer" | "agronomist"; name: string; phone: string }[];
  support: { phone?: string; whatsapp?: string; email?: string } | null;
};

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

export function useScan(id: string | null) {
  return useQuery({
    queryKey: ["pest-scan", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await createClient().from("pest_scans_list").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data as ScanListRow | null;
    },
  });
}

/** Runs the AI on a scan. Returns the error code when it could not answer. */
export async function runDiagnosis(scanId: string): Promise<{ ok: boolean; code?: AiErrorCode | string; message?: string }> {
  const res = await fetch(`/api/v1/pest-scans/${scanId}/diagnose`, { method: "POST" });
  const body = (await res.json().catch(() => null)) as { data?: { ai_status: string }; error?: { code: string; message: string } } | null;
  if (!res.ok) return { ok: false, code: body?.error?.code, message: body?.error?.message };
  if (body?.error) return { ok: false, code: body.error.code, message: body.error.message };
  return { ok: true };
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || "-"}</dd>
    </div>
  );
}

/** One scan: photo, the AI's direct answer with the library guidance, a chat about it, and who to call. No approval step. */
export function ScanSheet({ scanId, onOpenChange }: { scanId: string | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const cropName = useCropNames();
  const queryClient = useQueryClient();
  const library = usePestLibraryOptions();
  const query = useScan(scanId);
  const scan = query.data ?? null;
  const photo = useScanPhoto(scan?.photo_path);
  const [pending, startTransition] = useTransition();
  const [aiError, setAiError] = useState<{ for: string; code: string } | null>(null);

  const candidates = (Array.isArray(scan?.candidates) ? scan.candidates : []) as Candidate[];
  const byCode = (code: string | null | undefined) => library.data?.find((l) => l.code === code);
  const reviewed = scan?.status === "confirmed" || scan?.status === "corrected";
  const top = candidates[0];
  const topEntry = byCode(reviewed ? scan?.final_code : top?.code);
  const name = (en: string | null | undefined, sw: string | null | undefined) => (locale === "sw" ? sw || en : en || sw);
  const errorCode = aiError && aiError.for === scanId ? aiError.code : null;

  const runAi = () =>
    startTransition(async () => {
      const r = await runDiagnosis(scan!.id!);
      setAiError(r.ok ? null : { for: scan!.id!, code: r.code ?? "ai_error" });
      if (r.ok) toast.success(t("scans.aiDone"));
      await queryClient.invalidateQueries({ queryKey: ["pest-scan", scanId] });
      void queryClient.invalidateQueries({ queryKey: ["list"] });
    });

  const errorText = (code: string | null) =>
    code && (AI_ERRORS as readonly string[]).includes(code) ? t(`scans.aiErrors.${code as AiErrorCode}`) : t("scans.aiErrors.ai_error");

  return (
    <Sheet open={Boolean(scanId)} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="flex h-[min(94svh,60rem)] flex-col gap-0 p-0 data-[side=center]:max-w-[min(96vw,56rem)]">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{scan?.scan_code ?? t("scans.title")}</SheetTitle>
          <SheetDescription>{scan ? `${scan.farmer_name ?? ""} - ${scan.farmer_code ?? ""}` : null}</SheetDescription>
          {scan?.status ? (
            <div>
              <StatusBadge tone={scanTone[scan.status]}>{t(`scans.statuses.${scan.status as "pending"}`)}</StatusBadge>
            </div>
          ) : null}
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          {query.isPending ? (
            <div className="space-y-4 p-6">
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : query.isError ? (
            <p className="m-6 rounded-lg bg-danger-bg p-3 text-sm text-danger">{query.error.message}</p>
          ) : scan ? (
            <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div className="space-y-4">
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
                  <Detail label={t("geo.region")}>{scan.region_name}</Detail>
                  <Detail label={t("scans.fields.createdBy")}>{scan.created_by_name}</Detail>
                  <Detail label={t("scans.fields.notes")}>{scan.notes}</Detail>
                </dl>
                <ScanHelp scanId={scan.id!} />
              </div>

              <div className="space-y-5">
                {scan.status === "pending" ? (
                  <Alert variant={errorCode || scan.ai_status === "error" || scan.ai_status === "unavailable" ? "destructive" : "default"}>
                    <Sparkles aria-hidden />
                    <AlertTitle>{t("scans.notDiagnosed")}</AlertTitle>
                    <AlertDescription>
                      {errorCode || scan.ai_status === "error" || scan.ai_status === "unavailable" ? errorText(errorCode) : t("scans.notDiagnosedText")}
                    </AlertDescription>
                  </Alert>
                ) : reviewed ? (
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">{t("scans.fields.finalDiagnosis")}</h3>
                    <p className="text-lg font-semibold">{name(scan.final_name_en, scan.final_name_sw)}</p>
                    <p className="text-xs text-muted-foreground">{t("scans.reviewedEarlier", { name: scan.reviewed_by_name ?? "" })}</p>
                  </section>
                ) : top ? (
                  <section className="space-y-3">
                    <h3 className="text-sm font-semibold">{t("scans.answer")}</h3>
                    <div className="rounded-lg border p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-lg font-semibold">{topEntry?.name ?? top.code}</p>
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {t("scans.sure", { value: format.number(top.confidence, { style: "percent" }) })}
                        </span>
                      </div>
                      {top.confidence < LOW_CONFIDENCE ? <p className="mt-2 text-sm text-warning">{t("scans.lowConfidence")}</p> : null}
                    </div>
                    {candidates.length > 1 ? (
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">{t("scans.otherPossibilities")}</p>
                        <ul className="space-y-1">
                          {candidates.slice(1).map((c) => (
                            <li key={c.code} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                              <span>{byCode(c.code)?.name ?? c.code}</span>
                              <span className="text-muted-foreground tabular-nums">{format.number(c.confidence, { style: "percent" })}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </section>
                ) : (
                  <Alert>
                    <AlertTitle>{t("scans.noMatchTitle")}</AlertTitle>
                    <AlertDescription>{t("scans.noMatch")}</AlertDescription>
                  </Alert>
                )}
                {topEntry ? <LibraryDetailsById id={topEntry.id} /> : null}
                {scan.status !== "pending" ? <ScanChat scanId={scan.id!} /> : null}
              </div>
            </div>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">{t("scans.notFound")}</p>
          )}
        </ScrollArea>
        {scan && scan.photo_path && !reviewed ? (
          <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
            <Button variant={scan.status === "pending" ? "default" : "outline"} disabled={pending} onClick={runAi}>
              {pending ? <Spinner /> : <Sparkles aria-hidden />}
              {scan.status === "pending" ? t("scans.runAi") : t("scans.runAiAgain")}
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** Follow-up questions to the AI about this scan; the conversation is saved on the scan. */
function ScanChat({ scanId }: { scanId: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [sending, startSending] = useTransition();
  const messages = useQuery({
    queryKey: ["pest-scan-messages", scanId],
    queryFn: async () => {
      const { data, error } = await createClient().from("pest_scan_messages").select("id, role, content, created_at").eq("scan_id", scanId).order("id");
      if (error) throw error;
      return data as Message[];
    },
  });

  const send = () =>
    startSending(async () => {
      const message = text.trim();
      if (!message) return;
      const res = await fetch(`/api/v1/pest-scans/${scanId}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, language: locale === "sw" ? "sw" : "en" }),
      });
      const body = (await res.json().catch(() => null)) as { data?: { answer: unknown }; error?: { code: string; message: string } } | null;
      if (!res.ok) return void toast.error(body?.error?.message ?? t("common.error"));
      setText("");
      if (body?.error) toast.error(body.error.code === "ai_disabled" ? t("scans.aiErrors.ai_disabled") : t("scans.chat.failed"));
      await queryClient.invalidateQueries({ queryKey: ["pest-scan-messages", scanId] });
    });

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">{t("scans.chat.title")}</h3>
        <p className="text-xs text-muted-foreground">{t("scans.chat.hint")}</p>
      </div>
      <div className="space-y-2">
        {messages.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : messages.isError ? (
          <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{messages.error.message}</p>
        ) : messages.data.length === 0 ? (
          <div className="flex flex-wrap gap-2">
            {(["q1", "q2", "q3"] as const).map((k) => (
              <Button key={k} type="button" variant="outline" size="sm" onClick={() => setText(t(`scans.chat.suggest.${k}`))}>
                {t(`scans.chat.suggest.${k}`)}
              </Button>
            ))}
          </div>
        ) : (
          messages.data.map((m) => (
            <div
              key={m.id}
              className={cn(
                "max-w-[90%] rounded-lg px-3 py-2 text-sm whitespace-pre-line",
                m.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "border bg-muted/40",
              )}
            >
              {m.content}
            </div>
          ))
        )}
        {sending ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner /> {t("scans.chat.thinking")}
          </div>
        ) : null}
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Textarea
          rows={2}
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("scans.chat.placeholder")}
          aria-label={t("scans.chat.placeholder")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <Button type="submit" size="icon" disabled={sending || !text.trim()} aria-label={t("scans.chat.send")}>
          {sending ? <Spinner /> : <Send aria-hidden />}
        </Button>
      </form>
    </section>
  );
}

/** Tap-to-call: the farmer's field officer, the region's agronomists, the support line, and a support ticket. */
function ScanHelp({ scanId }: { scanId: string }) {
  const t = useTranslations();
  const contacts = useQuery({
    queryKey: ["scan-help", scanId],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("scan_help_contacts", { p_scan_id: scanId });
      if (error) throw error;
      return data as unknown as Contacts;
    },
  });
  const people = contacts.data?.people ?? [];
  const support = contacts.data?.support;
  return (
    <section className="space-y-2 rounded-lg border p-4">
      <h3 className="text-sm font-semibold">{t("scans.help.title")}</h3>
      <p className="text-xs text-muted-foreground">{t("scans.help.hint")}</p>
      {contacts.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : (
        <ul className="space-y-2">
          {people.map((p) => (
            <li key={`${p.kind}-${p.phone}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{p.name}</span>
                <span className="text-muted-foreground"> - {t(`scans.help.${p.kind}`)}</span>
              </span>
              <Button variant="outline" size="sm" asChild>
                <a href={`tel:${p.phone.replace(/\s+/g, "")}`}>
                  <Phone aria-hidden />
                  {p.phone}
                </a>
              </Button>
            </li>
          ))}
          {support?.phone ? (
            <li className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">{t("scans.help.supportLine")}</span>
              <Button variant="outline" size="sm" asChild>
                <a href={`tel:${support.phone.replace(/\s+/g, "")}`}>
                  <Phone aria-hidden />
                  {support.phone}
                </a>
              </Button>
            </li>
          ) : null}
          {!people.length && !support?.phone ? <li className="text-sm text-muted-foreground">{t("scans.help.none")}</li> : null}
        </ul>
      )}
      <Button variant="ghost" size="sm" className="px-0" asChild>
        <Link href="/knowledge/support">
          <LifeBuoy aria-hidden />
          {t("scans.help.openSupport")}
        </Link>
      </Button>
    </section>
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
