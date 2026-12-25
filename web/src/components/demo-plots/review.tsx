"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { Translate } from "@/components/shared/crud/crud-page";
import { createClient } from "@/lib/supabase/client";

const db = () => createClient() as unknown as SupabaseClient;

export type ReviewStage = "registration" | "results";

/** B and M. The agronomist approves or returns the registration or the results, with comments. */
export function ReviewDialog({
  plotId,
  stage,
  decision,
  open,
  onOpenChange,
}: {
  plotId: string;
  stage: ReviewStage;
  decision: "approved" | "returned";
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useTranslations() as unknown as Translate;
  const queryClient = useQueryClient();
  const [reviewStatus, setReviewStatus] = useState(decision === "approved" ? "complete" : "corrections");
  const [comments, setComments] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (decision === "returned" && !comments.trim()) return setError(t("demo.review.commentsNeeded"));
    setBusy(true);
    setError(null);
    const { error } =
      stage === "registration"
        ? await db().rpc("review_demo_registration", { p_plot: plotId, p_decision: decision, p_review_status: reviewStatus, p_comments: comments })
        : await db().rpc("review_demo_results", { p_plot: plotId, p_decision: decision, p_comments: comments });
    setBusy(false);
    if (error) return setError(error.message);
    toast.success(t(`demo.review.done.${stage}.${decision}`));
    onOpenChange(false);
    setComments("");
    await queryClient.invalidateQueries({ queryKey: ["demo-plot", plotId] });
    void queryClient.invalidateQueries({ queryKey: ["demo-sub"] });
    void queryClient.invalidateQueries({ queryKey: ["list"] });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{t(`demo.review.title.${stage}.${decision}`)}</DialogTitle>
          <DialogDescription>{t(`demo.review.text.${stage}.${decision}`)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {stage === "registration" ? (
            <div className="space-y-2">
              <Label>{t("demo.review.status")}</Label>
              <RadioGroup value={reviewStatus} onValueChange={setReviewStatus} className="flex gap-6">
                {["complete", "corrections"].map((v) => (
                  <label key={v} className="flex items-center gap-2 text-sm">
                    <RadioGroupItem value={v} />
                    {t(`demo.review.statuses.${v}`)}
                  </label>
                ))}
              </RadioGroup>
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="demo-review-comments">
              {t("demo.review.comments")}
              {decision === "returned" ? " *" : ""}
            </Label>
            <Textarea id="demo-review-comments" rows={4} maxLength={2000} value={comments} onChange={(e) => setComments(e.target.value)} />
          </div>
          {error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant={decision === "returned" ? "destructive" : "default"} disabled={busy} onClick={() => void save()}>
            {decision === "approved" ? <Check aria-hidden /> : <X aria-hidden />}
            {busy ? t("common.saving") : t(`demo.review.confirm.${decision}`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ReviewRow = { id: number; stage: string; action: string; review_status: string | null; comments: string | null; by_role: string | null; at: string };

/** Review history: who submitted, approved or returned, and their comments. */
export function ReviewHistory({ plotId }: { plotId: string }) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const rows = useQuery({
    queryKey: ["demo-sub", "reviews", plotId],
    queryFn: async () => {
      const { data, error } = await db().from("demo_plot_reviews").select("*").eq("plot_id", plotId).order("at", { ascending: false });
      if (error) throw error;
      return data as ReviewRow[];
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{t("demo.sections.reviews")}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : rows.isError ? (
          <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{rows.error.message}</p>
        ) : !rows.data.length ? (
          <p className="text-sm text-muted-foreground">{t("demo.review.none")}</p>
        ) : (
          <ol className="space-y-3">
            {rows.data.map((r) => (
              <li key={r.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {t(`demo.review.stages.${r.stage}`)} · {t(`demo.review.actions.${r.action}`)}
                    {r.review_status ? ` · ${t(`demo.review.statuses.${r.review_status}`)}` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.by_role ? `${t(`roles.${r.by_role}`)} · ` : ""}
                    {format.dateTime(new Date(r.at), { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </div>
                {r.comments ? <p className="mt-1 whitespace-pre-line text-muted-foreground">{r.comments}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
