"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  Eye,
  FileQuestion,
  GitBranch,
  ListPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { useCan } from "@/components/providers/session-provider";
import { createClient } from "@/lib/supabase/client";
import {
  allQuestions,
  dependentsOf,
  emptyDefinition,
  findQuestion,
  makeId,
  parseDefinition,
  validateDefinition,
  type DefinitionError,
  type Question,
  type Section,
  type SurveyDefinition,
} from "@/lib/survey/logic";
import type { QuestionInput, SectionInput } from "@/lib/validation";
import { surveyStatusTone } from "../surveys-page";
import { SurveyPreviewSheet } from "../survey-preview";
import { AssignmentFormDialog } from "../assignment-form-dialog";
import { SectionDialog } from "./section-dialog";
import { QuestionSheet } from "./question-sheet";
import { formToQuestion, questionTypeIcon } from "./question-types";

type Loaded = {
  survey: { id: string; title: string; title_sw: string | null; status: string; current_version_id: string | null; deleted_at: string | null };
  draft: { id: string; version: number; definition: SurveyDefinition } | null;
  current: { id: string; version: number; definition: SurveyDefinition; published_at: string | null } | null;
};

function useSurveyForBuilder(id: string) {
  return useQuery({
    queryKey: ["survey-builder", id],
    queryFn: async (): Promise<Loaded> => {
      const db = createClient();
      const { data: survey, error } = await db
        .from("surveys")
        .select("id, title, title_sw, status, current_version_id, deleted_at")
        .eq("id", id)
        .single();
      if (error) throw error;
      const { data: versions, error: vError } = await db
        .from("survey_versions")
        .select("id, version, definition, published_at")
        .eq("survey_id", id)
        .order("version", { ascending: false });
      if (vError) throw vError;
      const draft = versions.find((v) => v.published_at === null);
      const current = versions.find((v) => v.id === survey.current_version_id);
      return {
        survey,
        draft: draft ? { id: draft.id, version: draft.version, definition: parseDefinition(draft.definition) } : null,
        current: current
          ? { id: current.id, version: current.version, definition: parseDefinition(current.definition), published_at: current.published_at }
          : null,
      };
    },
  });
}

type QuestionTarget = { sectionId: string; question: Question | null };

/** Questionnaire builder: sections and questions of the draft version. */
export function SurveyBuilder({ surveyId }: { surveyId: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const canEdit = useCan("surveys", "edit");
  const canAssign = useCan("survey_assignments", "create");
  const loaded = useSurveyForBuilder(surveyId);

  const [def, setDef] = useState<SurveyDefinition>(emptyDefinition());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sectionDialog, setSectionDialog] = useState<{ open: boolean; section: Section | null }>({ open: false, section: null });
  const [questionSheet, setQuestionSheet] = useState<QuestionTarget | null>(null);
  const [toDelete, setToDelete] = useState<{ kind: "section" | "question"; id: string } | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [showIssues, setShowIssues] = useState(false);

  const data = loaded.data;
  const editable = canEdit && !data?.survey.deleted_at;

  // Load the draft, or the current version when there is no draft yet.
  const sourceKey = data ? `${data.draft?.id ?? ""}:${data.current?.id ?? ""}` : "";
  const [loadedKey, setLoadedKey] = useState("");
  if (data && sourceKey !== loadedKey) {
    setLoadedKey(sourceKey);
    setDef(structuredClone(data.draft?.definition ?? data.current?.definition ?? emptyDefinition()));
    setDirty(false);
  }

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const issues = useMemo(() => validateDefinition(def), [def]);
  const issuesByQuestion = useMemo(() => {
    const map = new Map<string, DefinitionError[]>();
    for (const e of issues) if (e.questionId) map.set(e.questionId, [...(map.get(e.questionId) ?? []), e]);
    return map;
  }, [issues]);
  const questions = useMemo(() => allQuestions(def), [def]);
  const numberOf = useMemo(() => new Map(questions.map((q, i) => [q.id, i + 1])), [questions]);
  const changedFromCurrent = Boolean(data?.current) && JSON.stringify(def) !== JSON.stringify(data?.current?.definition);
  const hasUnpublished = data ? (!data.current && questions.length > 0) || changedFromCurrent : false;

  const change = (next: SurveyDefinition) => {
    setDef(next);
    setDirty(true);
  };

  const title = data ? (locale === "sw" && data.survey.title_sw ? data.survey.title_sw : data.survey.title) : "";

  // Persistence -------------------------------------------------------------
  const ensureDraft = async (): Promise<string | null> => {
    if (data?.draft) return data.draft.id;
    const { data: draft, error } = await createClient().rpc("survey_draft", { p_survey_id: surveyId });
    if (error) {
      toast.error(error.message);
      return null;
    }
    return draft.id;
  };

  const save = async (quiet = false): Promise<boolean> => {
    setSaving(true);
    const draftId = await ensureDraft();
    if (!draftId) {
      setSaving(false);
      return false;
    }
    // Definition is plain JSON; the generated type is the Json union.
    const { error } = await createClient().from("survey_versions").update({ definition: def as never }).eq("id", draftId);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return false;
    }
    setDirty(false);
    if (!quiet) toast.success(t("builder.saved"));
    await queryClient.invalidateQueries({ queryKey: ["survey-builder", surveyId] });
    return true;
  };

  const publish = async () => {
    if (dirty && !(await save(true))) return;
    setSaving(true);
    const { error } = await createClient().rpc("publish_survey", { p_survey_id: surveyId });
    setSaving(false);
    if (error) return void toast.error(error.message);
    toast.success(t("builder.published"));
    setPublishOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["survey-builder", surveyId] });
    await queryClient.invalidateQueries({ queryKey: ["list"] });
    await queryClient.invalidateQueries({ queryKey: ["ref", "surveys"] });
  };

  const discard = async () => {
    if (data?.draft && data.current) {
      const { error } = await createClient().from("survey_versions").delete().eq("id", data.draft.id);
      if (error) return void toast.error(error.message);
    }
    setDiscardOpen(false);
    setLoadedKey("");
    toast.success(t("builder.discarded"));
    await queryClient.invalidateQueries({ queryKey: ["survey-builder", surveyId] });
  };

  // Editing -----------------------------------------------------------------
  const saveSection = (v: SectionInput) => {
    const fields = { title: v.title, ...(v.title_sw ? { title_sw: v.title_sw } : {}) };
    if (sectionDialog.section) {
      const id = sectionDialog.section.id;
      change({
        sections: def.sections.map((s) => (s.id === id ? { id: s.id, questions: s.questions, ...fields } : s)),
      });
    } else {
      change({ sections: [...def.sections, { id: makeId("s"), questions: [], ...fields }] });
    }
    setSectionDialog({ open: false, section: null });
  };

  const moveSection = (index: number, delta: number) => {
    const next = [...def.sections];
    const [s] = next.splice(index, 1);
    next.splice(index + delta, 0, s);
    change({ sections: next });
  };

  /** Moves a question within its section, or across into the neighbouring section. */
  const moveQuestion = (sectionIndex: number, index: number, delta: -1 | 1) => {
    const sections = def.sections.map((s) => ({ ...s, questions: [...s.questions] }));
    const from = sections[sectionIndex];
    const [q] = from.questions.splice(index, 1);
    const target = index + delta;
    if (target >= 0 && target <= from.questions.length) {
      from.questions.splice(target, 0, q);
    } else if (delta < 0 && sectionIndex > 0) {
      sections[sectionIndex - 1].questions.push(q);
    } else if (delta > 0 && sectionIndex < sections.length - 1) {
      sections[sectionIndex + 1].questions.unshift(q);
    } else {
      from.questions.splice(index, 0, q);
    }
    change({ sections });
  };

  const duplicateQuestion = (sectionId: string, q: Question) => {
    const copy: Question = { ...structuredClone(q), id: makeId() };
    change({
      sections: def.sections.map((s) => {
        if (s.id !== sectionId) return s;
        const i = s.questions.findIndex((x) => x.id === q.id);
        const qs = [...s.questions];
        qs.splice(i + 1, 0, copy);
        return { ...s, questions: qs };
      }),
    });
  };

  const saveQuestion = (v: QuestionInput) => {
    if (!questionSheet) return;
    const { sectionId, question } = questionSheet;
    const id = question?.id ?? makeId();
    const built = formToQuestion(id, v, v.show_if_question ? findQuestion(def, v.show_if_question) : undefined);
    change({
      sections: def.sections.map((s) => {
        if (s.id !== sectionId) return s;
        return { ...s, questions: question ? s.questions.map((x) => (x.id === id ? built : x)) : [...s.questions, built] };
      }),
    });
    setQuestionSheet(null);
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    const removed = new Set(
      toDelete.kind === "question" ? [toDelete.id] : (def.sections.find((s) => s.id === toDelete.id)?.questions ?? []).map((q) => q.id),
    );
    // Conditions that pointed at removed questions are dropped, not left dangling.
    const strip = (q: Question): Question => (q.show_if && removed.has(q.show_if.question) ? { ...q, show_if: undefined } : q);
    change({
      sections: def.sections
        .filter((s) => toDelete.kind !== "section" || s.id !== toDelete.id)
        .map((s) => ({ ...s, questions: s.questions.filter((q) => !removed.has(q.id)).map(strip) })),
    });
    setToDelete(null);
  };

  const earlierThan = (target: QuestionTarget | null): Question[] => {
    if (!target) return [];
    if (!target.question) {
      // New question goes to the end of its section.
      const idx = def.sections.findIndex((s) => s.id === target.sectionId);
      return def.sections.slice(0, idx + 1).flatMap((s) => s.questions);
    }
    const i = questions.findIndex((q) => q.id === target.question!.id);
    return questions.slice(0, i);
  };

  const issueText = (e: DefinitionError) => t(`definitionErrors.${e.code}`);

  const conditionText = (q: Question) => {
    if (!q.show_if) return null;
    const src = findQuestion(def, q.show_if.question);
    const n = numberOf.get(q.show_if.question);
    let value = q.show_if.value === undefined ? "" : String(q.show_if.value);
    if (src?.options) value = src.options.find((o) => o.value === value)?.label ?? value;
    if (src?.type === "yes_no") value = q.show_if.value ? t("common.yes") : t("common.no");
    return t("builder.shownIf", { n: n ?? "?", op: t(`conditionOps.${q.show_if.op}`), value });
  };

  // Render ------------------------------------------------------------------
  if (loaded.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (loaded.isError || !data) {
    return (
      <EmptyState
        icon={FileQuestion}
        title={t("builder.notFound")}
        description={t("builder.notFoundHint")}
        action={
          <Button asChild variant="outline">
            <Link href="/surveys">{t("builder.backToSurveys")}</Link>
          </Button>
        }
      />
    );
  }

  const status = data.survey.status as "draft" | "published" | "closed";
  const deleting =
    toDelete?.kind === "question"
      ? findQuestion(def, toDelete.id)
      : toDelete?.kind === "section"
        ? def.sections.find((s) => s.id === toDelete.id)
        : undefined;
  const dependants = toDelete?.kind === "question" ? dependentsOf(def, toDelete.id) : [];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/surveys">
            <ArrowLeft aria-hidden />
            {t("builder.backToSurveys")}
          </Link>
        </Button>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-primary">{title}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <StatusBadge tone={surveyStatusTone[status]}>{t(`surveys.status.${status}`)}</StatusBadge>
              {data.current ? <span>{t("builder.currentVersion", { version: data.current.version })}</span> : null}
              {hasUnpublished ? <StatusBadge tone="info">{t("builder.unpublishedChanges")}</StatusBadge> : null}
              {dirty ? <StatusBadge tone="warning">{t("builder.unsaved")}</StatusBadge> : null}
              <span>{t("builder.questionCount", { count: questions.length })}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setPreviewOpen(true)} disabled={questions.length === 0}>
              <Eye aria-hidden />
              {t("builder.preview")}
            </Button>
            {canAssign && status === "published" ? (
              <Button variant="outline" onClick={() => setAssignOpen(true)}>
                <Send aria-hidden />
                {t("surveys.assign")}
              </Button>
            ) : null}
            {editable ? (
              <>
                {hasUnpublished && data.current ? (
                  <Button variant="ghost" onClick={() => setDiscardOpen(true)} disabled={saving}>
                    <Undo2 aria-hidden />
                    {t("builder.discard")}
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => void save()} disabled={!dirty || saving}>
                  {saving ? <Spinner /> : null}
                  {t("builder.saveDraft")}
                </Button>
                <Button
                  onClick={() => {
                    setShowIssues(true);
                    setPublishOpen(issues.length === 0);
                  }}
                  disabled={saving || !hasUnpublished}
                >
                  <GitBranch aria-hidden />
                  {t("builder.publish")}
                </Button>
              </>
            ) : null}
          </div>
        </div>
        {!editable ? (
          <Alert>
            <AlertTitle>{t("builder.readOnly")}</AlertTitle>
            <AlertDescription>{t("builder.readOnlyHint")}</AlertDescription>
          </Alert>
        ) : null}
        {showIssues && issues.length > 0 ? (
          <Alert variant="destructive">
            <AlertTitle>{t("builder.issuesTitle", { count: issues.length })}</AlertTitle>
            <AlertDescription>{t("builder.issuesHint")}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {def.sections.length === 0 ? (
        <EmptyState
          icon={ListPlus}
          title={t("builder.emptyTitle")}
          description={editable ? t("builder.emptyDescription") : undefined}
          action={
            editable ? (
              <Button onClick={() => setSectionDialog({ open: true, section: null })}>
                <Plus aria-hidden />
                {t("builder.addSection")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {def.sections.map((section, si) => (
            <Card key={section.id} className="gap-0 py-0">
              <CardHeader className="border-b py-4">
                <CardTitle className="text-base">
                  {si + 1}. {section.title || <span className="text-destructive">{t("definitionErrors.section_title")}</span>}
                </CardTitle>
                {section.title_sw ? <CardDescription>{section.title_sw}</CardDescription> : null}
                {editable ? (
                  <CardAction className="flex gap-0.5">
                    <Button variant="ghost" size="icon-sm" aria-label={t("builder.moveUp")} disabled={si === 0} onClick={() => moveSection(si, -1)}>
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("builder.moveDown")}
                      disabled={si === def.sections.length - 1}
                      onClick={() => moveSection(si, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={t("builder.renameSection")} onClick={() => setSectionDialog({ open: true, section })}>
                      <Pencil aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={t("builder.deleteSection")} onClick={() => setToDelete({ kind: "section", id: section.id })}>
                      <Trash2 aria-hidden />
                    </Button>
                  </CardAction>
                ) : null}
              </CardHeader>
              <CardContent className="p-0">
                {section.questions.length === 0 ? (
                  <p className="px-6 py-4 text-sm text-muted-foreground">{t("builder.sectionEmpty")}</p>
                ) : (
                  <ul className="divide-y">
                    {section.questions.map((q, qi) => {
                      const Icon = questionTypeIcon[q.type] ?? Pencil;
                      const qIssues = issuesByQuestion.get(q.id) ?? [];
                      const first = si === 0 && qi === 0;
                      const last = si === def.sections.length - 1 && qi === section.questions.length - 1;
                      return (
                        <li key={q.id} className="flex items-start gap-3 px-6 py-3">
                          <span className="mt-0.5 w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{numberOf.get(q.id)}</span>
                          <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <button
                              type="button"
                              className="text-left text-sm font-medium hover:underline disabled:no-underline"
                              disabled={!editable}
                              onClick={() => setQuestionSheet({ sectionId: section.id, question: q })}
                            >
                              {q.label || <span className="text-destructive">{t("definitionErrors.question_label")}</span>}
                            </button>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <Badge variant="outline">{t(`questionTypes.${q.type}`)}</Badge>
                              {q.required ? <Badge variant="secondary">{t("builder.fields.required")}</Badge> : null}
                              {q.options ? <span>{t("builder.optionCount", { count: q.options.length })}</span> : null}
                              {q.label_sw ? null : <span>{t("builder.noSwahili")}</span>}
                              {q.show_if ? (
                                <span className="inline-flex items-center gap-1">
                                  <GitBranch aria-hidden className="size-3" />
                                  {conditionText(q)}
                                </span>
                              ) : null}
                            </div>
                            {qIssues.length ? (
                              <p className="text-xs text-destructive">{qIssues.map(issueText).join(" ")}</p>
                            ) : null}
                          </div>
                          {editable ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" aria-label={t("common.actions")}>
                                  <MoreHorizontal aria-hidden />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem onSelect={() => setQuestionSheet({ sectionId: section.id, question: q })}>
                                  <Pencil aria-hidden />
                                  {t("common.edit")}
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => duplicateQuestion(section.id, q)}>
                                  <Copy aria-hidden />
                                  {t("builder.duplicate")}
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled={first} onSelect={() => moveQuestion(si, qi, -1)}>
                                  <ArrowUp aria-hidden />
                                  {t("builder.moveUp")}
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled={last} onSelect={() => moveQuestion(si, qi, 1)}>
                                  <ArrowDown aria-hidden />
                                  {t("builder.moveDown")}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" onSelect={() => setToDelete({ kind: "question", id: q.id })}>
                                  <Trash2 aria-hidden />
                                  {t("common.delete")}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {editable ? (
                  <div className="border-t px-6 py-3">
                    <Button variant="outline" size="sm" onClick={() => setQuestionSheet({ sectionId: section.id, question: null })}>
                      <Plus aria-hidden />
                      {t("builder.addQuestion")}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
          {editable ? (
            <Button variant="outline" onClick={() => setSectionDialog({ open: true, section: null })}>
              <Plus aria-hidden />
              {t("builder.addSection")}
            </Button>
          ) : null}
        </div>
      )}

      <SectionDialog
        open={sectionDialog.open}
        section={sectionDialog.section}
        onOpenChange={(open) => setSectionDialog((s) => ({ ...s, open }))}
        onSave={saveSection}
      />
      <QuestionSheet
        open={Boolean(questionSheet)}
        onOpenChange={(o) => !o && setQuestionSheet(null)}
        question={questionSheet?.question ?? null}
        earlier={earlierThan(questionSheet)}
        onSave={saveQuestion}
      />
      <SurveyPreviewSheet open={previewOpen} onOpenChange={setPreviewOpen} title={title} definition={def} />
      <AssignmentFormDialog open={assignOpen} onOpenChange={setAssignOpen} surveyId={surveyId} />
      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={
          toDelete?.kind === "section"
            ? t("builder.deleteSectionTitle", { title: (deleting as Section | undefined)?.title ?? "" })
            : t("builder.deleteQuestionTitle")
        }
        description={
          toDelete?.kind === "section"
            ? t("builder.deleteSectionDescription", { count: (deleting as Section | undefined)?.questions.length ?? 0 })
            : dependants.length
              ? t("builder.deleteQuestionDependants", { count: dependants.length })
              : t("builder.deleteQuestionDescription")
        }
        confirmLabel={t("common.delete")}
        onConfirm={confirmDelete}
      />
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title={t("builder.discardTitle")}
        description={t("builder.discardDescription", { version: data.current?.version ?? 1 })}
        confirmLabel={t("builder.discard")}
        onConfirm={() => void discard()}
      />
      <ConfirmDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title={t("builder.publishTitle", { version: data.draft?.version ?? (data.current ? data.current.version + 1 : 1) })}
        description={data.current ? t("builder.publishDescriptionUpdate") : t("builder.publishDescriptionFirst")}
        confirmLabel={t("builder.publish")}
        destructive={false}
        pending={saving}
        onConfirm={() => void publish()}
      />
    </div>
  );
}
