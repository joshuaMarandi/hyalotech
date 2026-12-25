"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ClipboardList, FileSpreadsheet, Paperclip, Printer, UserCheck, Users } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { FilterSelect } from "@/components/shared/data-table/filter-select";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { FarmerFilter } from "@/components/finance/finance-page";
import { useCan } from "@/components/providers/session-provider";
import { localized } from "@/lib/survey/logic";
import { REPORT_LIMIT, SURVEY_REPORT_FILTERS, loadSurveyReport, surveyReportArgs, type CountLine } from "@/lib/survey/report";
import { createClient } from "@/lib/supabase/client";
import { ResponseSheet, responseStatusTone } from "./response-sheet";

/** Responses per survey, farmer, officer and period, with table answers and attachments; Excel and PDF use the same filters. */
export function SurveyReportsPage() {
  const t = useTranslations("surveyReports");
  const tr = useTranslations("responses");
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const canExport = useCan("survey_responses", "export");
  const args = surveyReportArgs(params);
  const [open, setOpen] = useState<string | null>(null);

  const surveys = useQuery({
    queryKey: ["report-surveys"],
    queryFn: async () => {
      const { data, error } = await createClient().from("surveys_list").select("id, title, title_sw, status").neq("status", "draft").is("deleted_at", null).order("title");
      if (error) throw error;
      return data;
    },
  });
  const officers = useQuery({
    queryKey: ["report-officers"],
    queryFn: async () => {
      const { data, error } = await createClient().from("users_list").select("id, full_name, email, role_key").in("role_key", ["field_officer", "agronomist", "admin"]).order("full_name");
      if (error) throw error;
      return data;
    },
  });
  const report = useQuery({
    queryKey: ["survey-report", args],
    enabled: Boolean(args.survey),
    queryFn: () => loadSurveyReport(createClient() as unknown as SupabaseClient, args, t("noFarmer")),
  });

  const setParam = (key: (typeof SURVEY_REPORT_FILTERS)[number], value: string | null | undefined) => {
    const p = new URLSearchParams(params.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    const s = p.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  };
  const query = params.toString();
  const data = report.data;
  const loading = Boolean(args.survey) && report.isPending;
  const count = (n: number | undefined) => (loading ? <Skeleton className="h-8 w-16" /> : format.number(n ?? 0));

  return (
    <>
      <DateRangeFilter defaultPeriod="this_year" />
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          canExport && args.survey ? (
            <>
              <Button variant="outline" asChild>
                <a href={`/api/v1/surveys/report/xlsx?${query}`}>
                  <FileSpreadsheet aria-hidden />
                  {t("excel")}
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href={`/print/survey-report?${query}`} target="_blank" rel="noopener">
                  <Printer aria-hidden />
                  {t("pdf")}
                </a>
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid items-center gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <FilterSelect
          label={t("survey")}
          value={args.survey ?? undefined}
          onChange={(v) => setParam("survey", v)}
          options={(surveys.data ?? []).map((s) => ({ value: s.id!, label: localized(s.title ?? "", s.title_sw ?? undefined, locale) }))}
        />
        <FarmerFilter value={args.farmer} onChange={(v) => setParam("farmer", v)} />
        <FilterSelect
          label={t("officer")}
          value={args.officer ?? undefined}
          onChange={(v) => setParam("officer", v)}
          options={(officers.data ?? []).map((o) => ({ value: o.id!, label: o.full_name || o.email || "-" }))}
        />
        <FilterSelect
          label={t("status")}
          value={args.status ?? undefined}
          onChange={(v) => setParam("status", v)}
          options={(["pending", "valid", "needs_correction"] as const).map((s) => ({ value: s, label: tr(`status.${s}`) }))}
        />
      </div>

      {!args.survey ? (
        <p className="text-sm text-muted-foreground">{t("pickSurvey")}</p>
      ) : (
        <>
          {report.error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{t("loadError")}</p> : null}
          {data?.truncated ? <p className="rounded-lg bg-warning-bg p-3 text-sm">{t("truncated", { max: REPORT_LIMIT })}</p> : null}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={t("cards.responses")} icon={ClipboardList} value={count(data?.totals.responses)} note={data ? t("cards.responsesNote", { valid: data.totals.valid, pending: data.totals.pending }) : undefined} />
            <StatCard label={t("cards.farmers")} icon={Users} value={count(data?.totals.farmers)} />
            <StatCard label={t("cards.officers")} icon={UserCheck} value={count(data?.totals.officers)} />
            <StatCard label={t("cards.attachments")} icon={Paperclip} value={count(data?.totals.attachments)} />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <CountCard title={t("byOfficer")} head={t("officer")} lines={data?.byOfficer} loading={loading} />
            <CountCard title={t("byFarmer")} head={t("farmer")} lines={data?.byFarmer} loading={loading} />
            <CountCard title={t("byMonth")} head={t("month")} lines={data?.byMonth} loading={loading} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("responsesSheet")}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {loading ? (
                <Skeleton className="h-40 w-full" />
              ) : !data?.responses.length ? (
                <p className="text-sm text-muted-foreground">{t("empty")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("date")}</TableHead>
                      <TableHead>{t("farmer")}</TableHead>
                      <TableHead>{t("officer")}</TableHead>
                      <TableHead>{t("status")}</TableHead>
                      <TableHead className="text-right">{t("cards.attachments")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.responses
                      .slice()
                      .reverse()
                      .map((r) => (
                        <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)}>
                          <TableCell className="whitespace-nowrap">{format.dateTime(new Date(r.submitted_at), { dateStyle: "medium" })}</TableCell>
                          <TableCell>{r.farmer_id ? `${r.farmer_code ?? ""} ${r.farmer_name ?? ""}` : t("noFarmer")}</TableCell>
                          <TableCell>{r.officer}</TableCell>
                          <TableCell>
                            <StatusBadge tone={responseStatusTone[r.validation_status]}>{tr(`status.${r.validation_status as "pending"}`)}</StatusBadge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{r.attachments.length}</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
      <ResponseSheet responseId={open} onOpenChange={(o) => !o && setOpen(null)} />
    </>
  );
}

function CountCard({ title, head, lines, loading }: { title: string; head: string; lines: CountLine[] | undefined; loading: boolean }) {
  const t = useTranslations("surveyReports");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : !lines?.length ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{head}</TableHead>
                <TableHead className="text-right">{t("cards.responses")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.slice(0, 12).map((l) => (
                <TableRow key={l.key}>
                  <TableCell className="max-w-48 truncate">{l.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
