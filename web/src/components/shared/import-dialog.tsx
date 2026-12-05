"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Download, FileUp, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ImportDataset, ImportResult } from "@/lib/import";

type Phase = "pick" | "validating" | "review" | "importing" | "done";

/** Excel/CSV import: validate every row first, then import all or nothing. */
export function ImportDialog({
  dataset,
  title,
  open,
  onOpenChange,
}: {
  dataset: ImportDataset;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("import");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("pick");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFile(null);
    setPhase("pick");
    setResult(null);
    setError(null);
  };

  const send = async (mode: "validate" | "commit") => {
    if (!file) return;
    setError(null);
    setPhase(mode === "validate" ? "validating" : "importing");
    const body = new FormData();
    body.set("file", file);
    body.set("mode", mode);
    try {
      const res = await fetch(`/api/v1/import/${dataset}`, { method: "POST", body });
      const json = (await res.json()) as { data?: ImportResult; error?: { message: string } };
      if (json.data) {
        setResult(json.data);
        if (mode === "commit" && res.ok) {
          setPhase("done");
          toast.success(t("imported", { count: json.data.created ?? 0 }));
          await queryClient.invalidateQueries({ queryKey: ["list"] });
          return;
        }
        setPhase("review");
        return;
      }
      setError(json.error?.message ?? tc("somethingWrong"));
      setPhase(result ? "review" : "pick");
    } catch {
      setError(tc("somethingWrong"));
      setPhase("pick");
    }
  };

  const busy = phase === "validating" || phase === "importing";
  const allValid = result !== null && result.issues.length === 0 && result.valid === result.total;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p className="font-medium">{t("step1")}</p>
              <p className="text-muted-foreground">{t("step1Hint")}</p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <a href={`/api/v1/import/${dataset}/template`} download>
                <Download aria-hidden />
                {t("downloadTemplate")}
              </a>
            </Button>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{t("step2")}</p>
              <p className="truncate text-muted-foreground">{file ? file.name : t("step2Hint")}</p>
            </div>
            <Button variant="outline" size="sm" disabled={busy || phase === "done"} onClick={() => inputRef.current?.click()}>
              <FileUp aria-hidden />
              {file ? t("chooseOther") : t("chooseFile")}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              aria-label={t("chooseFile")}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.target.value = "";
                setFile(f);
                setResult(null);
                setPhase("pick");
                setError(null);
              }}
            />
          </div>

          {error ? (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {result && phase !== "pick" ? (
            phase === "done" ? (
              <Alert>
                <CheckCircle2 aria-hidden className="text-success" />
                <AlertTitle>{t("doneTitle")}</AlertTitle>
                <AlertDescription>{t("imported", { count: result.created ?? 0 })}</AlertDescription>
              </Alert>
            ) : allValid ? (
              <Alert>
                <CheckCircle2 aria-hidden className="text-success" />
                <AlertTitle>{t("readyTitle", { count: result.total })}</AlertTitle>
                <AlertDescription>{t("readyDescription")}</AlertDescription>
              </Alert>
            ) : (
              <div className="space-y-2">
                <Alert variant="destructive">
                  <TriangleAlert aria-hidden />
                  <AlertTitle>{t("issuesTitle", { bad: result.total - result.valid, total: result.total })}</AlertTitle>
                  <AlertDescription>{t("issuesDescription")}</AlertDescription>
                </Alert>
                <ScrollArea className="h-56 rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16 text-primary">{t("row")}</TableHead>
                        <TableHead className="w-32 text-primary">{t("column")}</TableHead>
                        <TableHead className="text-primary">{t("problem")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.issues.map((i, idx) => (
                        <TableRow key={idx}>
                          <TableCell className="tabular-nums">{i.row}</TableCell>
                          <TableCell className="font-mono text-xs">{i.column ?? "-"}</TableCell>
                          <TableCell className="whitespace-normal">{i.message}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
            )
          ) : null}
        </div>

        <DialogFooter>
          {phase === "done" ? (
            <Button
              onClick={() => {
                reset();
                onOpenChange(false);
              }}
            >
              {tc("close")}
            </Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
                {tc("cancel")}
              </Button>
              {allValid ? (
                <Button disabled={busy} onClick={() => void send("commit")}>
                  {phase === "importing" ? <Spinner /> : null}
                  {t("importRows", { count: result?.total ?? 0 })}
                </Button>
              ) : (
                <Button disabled={!file || busy} onClick={() => void send("validate")}>
                  {phase === "validating" ? <Spinner /> : null}
                  {t("validate")}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
