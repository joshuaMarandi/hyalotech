"use client";

import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  TABLE_DEFAULT_MAX_ROWS,
  cellText,
  localized,
  tableRows,
  type AnswerValue,
  type Question,
  type TableCell as Cell,
  type TableRow as Row,
} from "@/lib/survey/logic";

/** Read-only table answer. */
export function TableAnswer({ question: q, value }: { question: Question; value: AnswerValue | undefined }) {
  const t = useTranslations();
  const locale = useLocale();
  const rows = tableRows(value);
  const opts = { locale, yes: t("common.yes"), no: t("common.no") };
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">#</TableHead>
            {(q.columns ?? []).map((c) => (
              <TableHead key={c.id}>{localized(c.label, c.label_sw, locale)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={i}>
              <TableCell className="text-muted-foreground tabular-nums">{i + 1}</TableCell>
              {(q.columns ?? []).map((c) => (
                <TableCell key={c.id} className="whitespace-pre-wrap">
                  {cellText(c, r[c.id], opts) || "-"}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const NONE = "__none__";

/** Editable table answer (questionnaire preview). */
export function TableAnswerInput({ question: q, value, onChange }: { question: Question; value: AnswerValue | undefined; onChange: (v: AnswerValue | undefined) => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const rows = tableRows(value);
  const max = q.max ?? TABLE_DEFAULT_MAX_ROWS;
  const setRows = (next: Row[]) => onChange(next.length ? next : undefined);
  const setCell = (i: number, col: string, v: Cell | undefined) => setRows(rows.map((r, j) => (j === i ? { ...r, [col]: v === undefined ? null : v } : r)));

  return (
    <div className="space-y-2">
      {rows.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                {(q.columns ?? []).map((c) => (
                  <TableHead key={c.id} className="min-w-32">
                    {localized(c.label, c.label_sw, locale)}
                    {c.required ? " *" : ""}
                  </TableHead>
                ))}
                <TableHead className="w-10">
                  <span className="sr-only">{t("builder.table.removeRow")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i}>
                  {(q.columns ?? []).map((c) => {
                    const label = `${localized(c.label, c.label_sw, locale)} ${i + 1}`;
                    const v = r[c.id];
                    if (c.type === "yes_no" || c.type === "single_choice") {
                      const choices =
                        c.type === "yes_no"
                          ? [
                              { value: "true", label: t("common.yes") },
                              { value: "false", label: t("common.no") },
                            ]
                          : (c.options ?? []).map((o) => ({ value: o.value, label: localized(o.label, o.label_sw, locale) }));
                      return (
                        <TableCell key={c.id}>
                          <Select
                            value={v === undefined || v === null ? NONE : String(v)}
                            onValueChange={(x) => setCell(i, c.id, x === NONE ? undefined : c.type === "yes_no" ? x === "true" : x)}
                          >
                            <SelectTrigger className="w-full" aria-label={label}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NONE}>-</SelectItem>
                              {choices.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                      );
                    }
                    return (
                      <TableCell key={c.id}>
                        <Input
                          aria-label={label}
                          type={c.type === "date" ? "date" : "text"}
                          inputMode={c.type === "number" ? "decimal" : undefined}
                          value={v === undefined || v === null ? "" : String(v)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === "") return setCell(i, c.id, undefined);
                            if (c.type === "number") {
                              const n = Number(raw.replace(",", "."));
                              return setCell(i, c.id, Number.isFinite(n) ? n : raw);
                            }
                            setCell(i, c.id, raw);
                          }}
                        />
                      </TableCell>
                    );
                  })}
                  <TableCell>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t("builder.table.removeRow")} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                      <Trash2 aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {rows.length < max ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, {}])}>
          <Plus aria-hidden />
          {t("builder.table.addRow")}
        </Button>
      ) : null}
    </div>
  );
}
