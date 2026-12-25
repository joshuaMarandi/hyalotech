"use client";

import { useMemo } from "react";
import { BarChart3 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { createClient } from "@/lib/supabase/client";
import { responsesDataset } from "@/lib/datasets";
import { applyListQuery, type ListState } from "@/lib/list";
import {
  RATING_DEFAULT_MAX,
  allQuestions,
  isAnswered,
  localized,
  parseDefinition,
  type Answers,
  type Question,
  choiceList,
} from "@/lib/survey/logic";

/** Responses read for the summary; above this the summary says it is partial. */
const SUMMARY_LIMIT = 5000;
const BATCH = 1000;

type Stat =
  | { kind: "bars"; question: Question; answered: number; bars: { label: string; count: number }[] }
  | { kind: "numbers"; question: Question; answered: number; mean: number; min: number; max: number }
  | { kind: "count"; question: Question; answered: number };

const chartConfig = { count: { label: "count", color: "var(--chart-1)" } } satisfies ChartConfig;

/** Per-question charts and figures for the filtered responses of one survey. */
export function ResponsesSummary({ state }: { state: ListState }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const surveyId = state.filters.survey;

  const data = useQuery({
    queryKey: ["responses-summary", state.q, state.filters],
    enabled: Boolean(surveyId),
    queryFn: async () => {
      // Untyped: the dataset query helper is shared with the list views.
      const db = createClient() as unknown as SupabaseClient;
      const answers: Answers[] = [];
      let total = 0;
      for (let from = 0; from < SUMMARY_LIMIT; from += BATCH) {
        const base = db.from("survey_responses_list").select("answers", { count: "exact" });
        const { data: rows, error, count } = await applyListQuery(base, responsesDataset as never, state).range(from, from + BATCH - 1);
        if (error) throw error;
        total = count ?? 0;
        answers.push(...(rows as { answers: Answers }[]).map((r) => r.answers ?? {}));
        if (rows.length < BATCH) break;
      }
      const { data: versions, error } = await createClient()
        .from("survey_versions")
        .select("version, definition")
        .eq("survey_id", surveyId!)
        .not("published_at", "is", null)
        .order("version", { ascending: true });
      if (error) throw error;
      // Questions of all published versions, latest wording wins.
      const questions = new Map<string, Question>();
      for (const v of versions) for (const q of allQuestions(parseDefinition(v.definition))) questions.set(q.id, q);
      return { answers, total, questions: [...questions.values()] };
    },
  });

  const stats = useMemo<Stat[]>(() => {
    if (!data.data) return [];
    const { answers, questions } = data.data;
    return questions.map((q): Stat => {
      const values = answers.map((a) => a[q.id]).filter(isAnswered);
      const answered = values.length;
      const optLabel = (o: { label: string; label_sw?: string }) => localized(o.label, o.label_sw, locale);
      switch (q.type) {
        case "single_choice":
        case "multiple_choice": {
          const counts = new Map<string, number>();
          for (const v of values) for (const x of Array.isArray(v) ? choiceList(v) : [String(v)]) counts.set(x, (counts.get(x) ?? 0) + 1);
          return { kind: "bars", question: q, answered, bars: (q.options ?? []).map((o) => ({ label: optLabel(o), count: counts.get(o.value) ?? 0 })) };
        }
        case "yes_no":
          return {
            kind: "bars",
            question: q,
            answered,
            bars: [
              { label: t("common.yes"), count: values.filter((v) => v === true).length },
              { label: t("common.no"), count: values.filter((v) => v === false).length },
            ],
          };
        case "rating": {
          const max = q.max ?? RATING_DEFAULT_MAX;
          return {
            kind: "bars",
            question: q,
            answered,
            bars: Array.from({ length: max }, (_, i) => ({ label: String(i + 1), count: values.filter((v) => v === i + 1).length })),
          };
        }
        case "number": {
          const nums = values.filter((v): v is number => typeof v === "number");
          if (nums.length === 0) return { kind: "count", question: q, answered };
          return {
            kind: "numbers",
            question: q,
            answered: nums.length,
            mean: nums.reduce((a, b) => a + b, 0) / nums.length,
            min: Math.min(...nums),
            max: Math.max(...nums),
          };
        }
        default:
          return { kind: "count", question: q, answered };
      }
    });
  }, [data.data, locale, t]);

  if (!surveyId) {
    return <EmptyState icon={BarChart3} title={t("responses.summaryPickSurvey")} description={t("responses.summaryPickSurveyHint")} />;
  }
  if (data.isPending) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-56" />
        ))}
      </div>
    );
  }
  if (data.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{t("table.loadError")}</AlertDescription>
      </Alert>
    );
  }
  const total = data.data.total;
  if (total === 0) {
    return <EmptyState icon={BarChart3} title={t("table.noMatches")} description={t("table.noMatchesHint")} />;
  }

  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t("responses.summaryBasis", { count: data.data.answers.length })}
        {total > data.data.answers.length ? ` ${t("responses.summaryPartial", { total })}` : ""}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {stats.map((s, i) => (
          <Card key={s.question.id} className="gap-3">
            <CardHeader>
              <CardTitle className="text-sm">
                {i + 1}. {localized(s.question.label, s.question.label_sw, locale)}
              </CardTitle>
              <CardDescription>
                {t(`questionTypes.${s.question.type}`)} - {t("responses.answeredOf", { answered: s.answered, total: data.data.answers.length })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {s.kind === "bars" ? (
                <ChartContainer config={chartConfig} className="w-full" style={{ height: Math.max(96, s.bars.length * 34 + 16) }}>
                  <BarChart data={s.bars} layout="vertical" margin={{ left: 4, right: 40, top: 4, bottom: 4 }} barCategoryGap={6}>
                    <XAxis type="number" dataKey="count" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="label" width={120} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                    <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator labelKey="label" nameKey="count" formatter={(v) => t("responses.responsesCount", { count: Number(v) })} />} />
                    <Bar dataKey="count" fill="var(--color-count)" radius={[0, 4, 4, 0]} maxBarSize={22}>
                      <LabelList dataKey="count" position="right" className="fill-foreground" fontSize={12} />
                    </Bar>
                  </BarChart>
                </ChartContainer>
              ) : s.kind === "numbers" ? (
                <dl className="grid grid-cols-3 gap-3">
                  {(
                    [
                      ["responses.mean", s.mean],
                      ["responses.min", s.min],
                      ["responses.max", s.max],
                    ] as const
                  ).map(([key, value]) => (
                    <div key={key} className="rounded-lg border p-3">
                      <dt className="text-xs text-muted-foreground">{t(key)}</dt>
                      <dd className="text-xl font-semibold tabular-nums text-figure">{num(value)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">{t("responses.seeTable")}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
