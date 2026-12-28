"use client";

import { useEffect, useState, useTransition } from "react";
import { CheckCircle2, ExternalLink, ImageOff, MapPin, RotateCcw, TriangleAlert } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormFieldError } from "@/components/shared/form-field-error";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { useCan, useSession } from "@/components/providers/session-provider";
import { ResponseAttachments, parseAttachments } from "./response-attachments";
import { TableAnswer } from "./table-answer";
import { createClient } from "@/lib/supabase/client";
import {
  answerText,
  isAnswered,
  isMedia,
  isVisible,
  localized,
  parseDefinition,
  type Answers,
  type GpsValue,
  type Question,
} from "@/lib/survey/logic";
import { reviewSchema, type ReviewInput } from "@/lib/validation";

export const responseStatusTone: Record<string, StatusTone> = { pending: "warning", valid: "success", needs_correction: "danger" };

type ReviewStatus = ReviewInput["status"];

function useResponse(id: string | null) {
  return useQuery({
    queryKey: ["response", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const db = createClient();
      const { data: row, error } = await db.from("survey_responses_list").select("*").eq("id", id!).single();
      if (error) throw error;
      const { data: version, error: vError } = await db.from("survey_versions").select("definition").eq("id", row.version_id!).single();
      if (vError) throw vError;
      return { row, definition: parseDefinition(version.definition) };
    },
  });
}

/** Signed URL for a photo or signature answer (private bucket, 10 minutes). */
function MediaAnswer({ path, alt }: { path: string; alt: string }) {
  const t = useTranslations("responses");
  const url = useQuery({
    queryKey: ["survey-media", path],
    staleTime: 8 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().storage.from("survey-media").createSignedUrl(path, 600);
      if (error) return null;
      return data.signedUrl;
    },
  });
  if (url.isPending) return <Skeleton className="h-32 w-48" />;
  if (!url.data)
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <ImageOff aria-hidden className="size-4" />
        {t("mediaNotUploaded")}
      </span>
    );
  return (
    <a href={url.data} target="_blank" rel="noreferrer" className="inline-block">
      {/* Signed, short-lived URL from private storage; next/image cannot optimise it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url.data} alt={alt} className="max-h-48 rounded-lg border object-contain" />
    </a>
  );
}

function osmLink(lat: number, lng: number) {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
}

/** One response with its answers, and the review actions. */
export function ResponseSheet({ responseId, onOpenChange }: { responseId: string | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const canReview = useCan("survey_responses", "approve");
  const canEditResponses = useCan("survey_responses", "edit");
  const session = useSession();
  const query = useResponse(responseId);
  const [review, setReview] = useState<ReviewStatus | null>(null);
  const row = query.data?.row;
  const def = query.data?.definition;
  const answers = (row?.answers ?? {}) as Answers;
  const opts = { locale, yes: t("common.yes"), no: t("common.no") };
  const status = (row?.validation_status ?? "pending") as ReviewStatus;
  const when = (v: string | null | undefined) => (v ? format.dateTime(new Date(v), { dateStyle: "medium", timeStyle: "short" }) : "-");

  const renderAnswer = (q: Question) => {
    const value = answers[q.id];
    if (!isAnswered(value)) return <span className="text-muted-foreground">{t("responses.noAnswer")}</span>;
    if (q.type === "table") return <TableAnswer question={q} value={value} />;
    if (isMedia(q.type) && typeof value === "string") return <MediaAnswer path={value} alt={localized(q.label, q.label_sw, locale)} />;
    if (q.type === "gps") {
      const g = value as GpsValue;
      return (
        <a className="inline-flex items-center gap-1 text-accent underline-offset-4 hover:underline" href={osmLink(g.lat, g.lng)} target="_blank" rel="noreferrer">
          {answerText(q, value, opts)}
          {g.accuracy ? ` (${t("responses.accuracy", { m: Math.round(g.accuracy) })})` : ""}
          <ExternalLink aria-hidden className="size-3" />
        </a>
      );
    }
    return <span className="whitespace-pre-wrap">{answerText(q, value, opts)}</span>;
  };

  const title = row ? (locale === "sw" && row.survey_title_sw ? row.survey_title_sw : row.survey_title) : "";

  return (
    <>
      <Sheet open={Boolean(responseId)} onOpenChange={onOpenChange}>
        <SheetContent className="gap-0 data-[side=center]:max-w-[min(96vw,48rem)]">
          <SheetHeader className="border-b">
            <SheetTitle>{title || t("responses.title")}</SheetTitle>
            <SheetDescription>
              {row ? [row.version ? `v${row.version}` : null, row.farmer_name ? `${row.farmer_code} ${row.farmer_name}` : null].filter(Boolean).join(" - ") : null}
            </SheetDescription>
            {row ? (
              <div className="pt-1">
                <StatusBadge tone={responseStatusTone[status]}>{t(`responses.status.${status}`)}</StatusBadge>
              </div>
            ) : null}
          </SheetHeader>
          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            {query.isPending ? (
              <div className="space-y-3">
                <Skeleton className="h-16" />
                <Skeleton className="h-40" />
              </div>
            ) : query.isError || !row || !def ? (
              <Alert variant="destructive">
                <AlertDescription>{t("table.loadError")}</AlertDescription>
              </Alert>
            ) : (
              <>
                {row.validation_status === "needs_correction" && row.review_note ? (
                  <Alert variant="destructive">
                    <TriangleAlert aria-hidden />
                    <AlertTitle>{t("responses.correctionRequested")}</AlertTitle>
                    <AlertDescription>{row.review_note}</AlertDescription>
                  </Alert>
                ) : null}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground">{t("responses.fields.submittedBy")}</dt>
                    <dd>{row.submitted_by_name ?? "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("responses.fields.submittedAt")}</dt>
                    <dd>{when(row.submitted_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("geo.region")}</dt>
                    <dd>{row.region_name ?? "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("responses.fields.location")}</dt>
                    <dd>
                      {row.lat !== null && row.lng !== null ? (
                        <a
                          className="inline-flex items-center gap-1 text-accent underline-offset-4 hover:underline"
                          href={osmLink(Number(row.lat), Number(row.lng))}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MapPin aria-hidden className="size-3.5" />
                          {Number(row.lat).toFixed(5)}, {Number(row.lng).toFixed(5)}
                        </a>
                      ) : (
                        "-"
                      )}
                    </dd>
                  </div>
                  {row.farm_code ? (
                    <div>
                      <dt className="text-muted-foreground">{t("farms.fields.farmId")}</dt>
                      <dd className="font-mono text-xs">{row.farm_code}</dd>
                    </div>
                  ) : null}
                  {row.reviewed_by_name ? (
                    <div>
                      <dt className="text-muted-foreground">{t("responses.fields.reviewedBy")}</dt>
                      <dd>
                        {row.reviewed_by_name}, {when(row.reviewed_at)}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <Separator />
                {def.sections.map((section) => {
                  const shown = section.questions.filter((q) => isVisible(def, q, answers));
                  if (shown.length === 0) return null;
                  return (
                    <section key={section.id} className="space-y-3">
                      <h3 className="text-sm font-semibold text-figure">{localized(section.title, section.title_sw, locale)}</h3>
                      <dl className="space-y-3">
                        {shown.map((q) => (
                          <div key={q.id} className="space-y-1">
                            <dt className="text-sm text-muted-foreground">{localized(q.label, q.label_sw, locale)}</dt>
                            <dd className="text-sm">{renderAnswer(q)}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  );
                })}
                <Separator />
                <ResponseAttachments
                  responseId={row.id!}
                  clientUuid={row.client_uuid!}
                  attachments={parseAttachments(row.attachments)}
                  canEdit={!row.deleted_at && status !== "valid" && (canEditResponses || row.submitted_by === session.userId)}
                />
              </>
            )}
          </div>
          {canReview && row && !row.deleted_at ? (
            <SheetFooter className="flex-row flex-wrap justify-end border-t">
              {status !== "pending" ? (
                <Button variant="ghost" onClick={() => setReview("pending")}>
                  <RotateCcw aria-hidden />
                  {t("responses.reopen")}
                </Button>
              ) : null}
              {status !== "needs_correction" ? (
                <Button variant="outline" onClick={() => setReview("needs_correction")}>
                  <TriangleAlert aria-hidden />
                  {t("responses.needsCorrection")}
                </Button>
              ) : null}
              {status !== "valid" ? (
                <Button onClick={() => setReview("valid")}>
                  <CheckCircle2 aria-hidden />
                  {t("responses.markValid")}
                </Button>
              ) : null}
            </SheetFooter>
          ) : null}
        </SheetContent>
      </Sheet>
      <ReviewDialog responseId={row?.id ?? null} status={review} onClose={() => setReview(null)} />
    </>
  );
}

function ReviewDialog({ responseId, status, onClose }: { responseId: string | null; status: ReviewStatus | null; onClose: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<ReviewInput>({ resolver: zodResolver(reviewSchema), defaultValues: { status: "valid", note: "" } });
  const { errors } = form.formState;

  useEffect(() => {
    if (status) form.reset({ status, note: "" });
  }, [status, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!responseId) return;
      const { error } = await createClient().rpc("review_response", { p_response_id: responseId, p_status: v.status, p_note: v.note || undefined });
      if (error) return void toast.error(error.message);
      toast.success(t(`responses.reviewDone.${v.status}`));
      await queryClient.invalidateQueries({ queryKey: ["response", responseId] });
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onClose();
    }),
  );

  return (
    <Dialog open={Boolean(status)} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{status ? t(`responses.reviewTitle.${status}`) : ""}</DialogTitle>
          <DialogDescription>{status ? t(`responses.reviewDescription.${status}`) : ""}</DialogDescription>
        </DialogHeader>
        <form id="review-form" onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.note)}>
              <FieldLabel htmlFor="rv_note">
                {t("responses.fields.reviewNote")}
                {status === "needs_correction" ? " *" : ""}
              </FieldLabel>
              <Textarea id="rv_note" rows={3} aria-invalid={Boolean(errors.note)} {...form.register("note")} />
              <FormFieldError error={errors.note} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="review-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
