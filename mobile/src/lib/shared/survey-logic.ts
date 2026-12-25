// GENERATED from web/src/lib/survey/logic.ts by scripts/sync-shared.mjs. Do not edit here.
/**
 * Questionnaire definition, conditional logic and answer validation.
 *
 * This file has no imports on purpose: it is copied verbatim to the Android
 * app (mobile/src/lib/survey-logic.ts) by scripts/sync-shared.mjs, and the
 * rule check fails if the copies differ. Edit it here only.
 *
 * Errors are returned as codes; each client translates them.
 */

export const QUESTION_TYPES = [
  "text",
  "number",
  "single_choice",
  "multiple_choice",
  "date",
  "gps",
  "photo",
  "signature",
  "yes_no",
  "rating",
  "table",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const CONDITION_OPS = ["equals", "not_equals", "includes", "answered", "not_answered", "gt", "lt"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export type ChoiceOption = { value: string; label: string; label_sw?: string };

/** Column of a table question. The author picks a type per column; the officer adds rows. */
export const TABLE_COLUMN_TYPES = ["text", "number", "date", "yes_no", "single_choice"] as const;
export type TableColumnType = (typeof TABLE_COLUMN_TYPES)[number];
export type TableColumn = {
  id: string;
  label: string;
  label_sw?: string;
  type: TableColumnType;
  required?: boolean;
  options?: ChoiceOption[];
};
export type TableCell = string | number | boolean | null;
export type TableRow = Record<string, TableCell | undefined>;
export const TABLE_DEFAULT_MAX_ROWS = 50;
export const TABLE_MAX_COLUMNS = 12;

export type ShowIf = { question: string; op: ConditionOp; value?: string | number | boolean };

export type Question = {
  id: string;
  type: QuestionType;
  label: string;
  label_sw?: string;
  help?: string;
  help_sw?: string;
  required?: boolean;
  options?: ChoiceOption[];
  /** table only: the columns each row has */
  columns?: TableColumn[];
  /** number: value range; text: maximum length (max only); rating: scale size (max, default 5); table: number of rows */
  min?: number;
  max?: number;
  show_if?: ShowIf;
};

export type Section = { id: string; title: string; title_sw?: string; questions: Question[] };

export type SurveyDefinition = { sections: Section[] };

export type GpsValue = { lat: number; lng: number; accuracy?: number };

export type AnswerValue = string | number | boolean | string[] | GpsValue | TableRow[] | null;

export type Answers = Record<string, AnswerValue | undefined>;

export type AnswerError = "required" | "type" | "min" | "max" | "option" | "length" | "cell";

export type DefinitionErrorCode =
  | "no_questions"
  | "section_title"
  | "question_label"
  | "question_type"
  | "question_options"
  | "option_value"
  | "option_label"
  | "condition_ref"
  | "condition_value"
  | "range"
  | "duplicate_id"
  | "table_columns"
  | "column_label";

export type DefinitionError = { code: DefinitionErrorCode; sectionId?: string; questionId?: string };

export const RATING_DEFAULT_MAX = 5;
export const TEXT_DEFAULT_MAX = 2000;

const CHOICE_TYPES: QuestionType[] = ["single_choice", "multiple_choice"];
const MEDIA_TYPES: QuestionType[] = ["photo", "signature"];

export const isChoice = (t: QuestionType) => CHOICE_TYPES.includes(t);
export const isMedia = (t: QuestionType) => MEDIA_TYPES.includes(t);

/** Short random id, unique enough within one questionnaire. */
export function makeId(prefix = "q"): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)];
  return `${prefix}_${s}`;
}

export function emptyDefinition(): SurveyDefinition {
  return { sections: [] };
}

/** Coerces unknown JSON (from the database) to a definition shape. */
export function parseDefinition(raw: unknown): SurveyDefinition {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as SurveyDefinition).sections)) return emptyDefinition();
  return raw as SurveyDefinition;
}

export function allQuestions(def: SurveyDefinition): Question[] {
  return def.sections.flatMap((s) => s.questions ?? []);
}

export function findQuestion(def: SurveyDefinition, id: string): Question | undefined {
  return allQuestions(def).find((q) => q.id === id);
}

/** Text in the requested language, falling back to English. */
export function localized(en: string, sw: string | undefined, locale: string): string {
  return locale === "sw" && sw && sw.trim() ? sw : en;
}

export function isAnswered(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function sameValue(a: AnswerValue | undefined, b: ShowIf["value"]): boolean {
  if (a === undefined || a === null || b === undefined) return false;
  if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b);
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  return String(a) === String(b);
}

/**
 * A question is visible when it has no condition, or its condition holds and
 * the question it depends on is itself visible (chains are followed).
 */
export function isVisible(def: SurveyDefinition, question: Question, answers: Answers, depth = 0): boolean {
  const cond = question.show_if;
  if (!cond) return true;
  if (depth > 50) return false;
  const source = findQuestion(def, cond.question);
  if (!source || !isVisible(def, source, answers, depth + 1)) return false;
  const value = answers[source.id];
  switch (cond.op) {
    case "answered":
      return isAnswered(value);
    case "not_answered":
      return !isAnswered(value);
    case "equals":
      return sameValue(value, cond.value);
    case "not_equals":
      return isAnswered(value) && !sameValue(value, cond.value);
    case "includes":
      return cond.value !== undefined && choiceList(value).includes(String(cond.value));
    case "gt":
      return typeof value === "number" && cond.value !== undefined && value > Number(cond.value);
    case "lt":
      return typeof value === "number" && cond.value !== undefined && value < Number(cond.value);
    default:
      return false;
  }
}

export function visibleQuestions(def: SurveyDefinition, answers: Answers): Question[] {
  return allQuestions(def).filter((q) => isVisible(def, q, answers));
}

const isGps = (v: unknown): v is GpsValue =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  typeof (v as GpsValue).lat === "number" &&
  typeof (v as GpsValue).lng === "number" &&
  Math.abs((v as GpsValue).lat) <= 90 &&
  Math.abs((v as GpsValue).lng) <= 180;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates one answer; undefined means valid. Visibility is not checked here. */
export function validateAnswer(question: Question, value: AnswerValue | undefined): AnswerError | undefined {
  if (!isAnswered(value)) return question.required ? "required" : undefined;
  const v = value as AnswerValue;
  switch (question.type) {
    case "text": {
      if (typeof v !== "string") return "type";
      const max = question.max ?? TEXT_DEFAULT_MAX;
      return v.length > max ? "length" : undefined;
    }
    case "number":
      if (typeof v !== "number" || !Number.isFinite(v)) return "type";
      if (question.min !== undefined && v < question.min) return "min";
      if (question.max !== undefined && v > question.max) return "max";
      return undefined;
    case "single_choice":
      if (typeof v !== "string") return "type";
      return (question.options ?? []).some((o) => o.value === v) ? undefined : "option";
    case "multiple_choice":
      if (!Array.isArray(v) || (v as unknown[]).some((x) => typeof x !== "string")) return "type";
      return choiceList(v).every((x) => (question.options ?? []).some((o) => o.value === x)) ? undefined : "option";
    case "date":
      return typeof v === "string" && DATE_RE.test(v) && !Number.isNaN(Date.parse(v)) ? undefined : "type";
    case "gps":
      return isGps(v) ? undefined : "type";
    case "photo":
    case "signature":
      return typeof v === "string" ? undefined : "type";
    case "yes_no":
      return typeof v === "boolean" ? undefined : "type";
    case "rating": {
      const max = question.max ?? RATING_DEFAULT_MAX;
      if (typeof v !== "number" || !Number.isInteger(v)) return "type";
      if (v < 1) return "min";
      return v > max ? "max" : undefined;
    }
    case "table": {
      if (!Array.isArray(v) || v.some((r) => !r || typeof r !== "object" || Array.isArray(r))) return "type";
      const rows = v as TableRow[];
      if (question.min !== undefined && rows.length < question.min) return "min";
      if (rows.length > (question.max ?? TABLE_DEFAULT_MAX_ROWS)) return "max";
      for (const row of rows) {
        for (const col of question.columns ?? []) {
          if (validateCell(col, row[col.id])) return "cell";
        }
      }
      return undefined;
    }
    default:
      return "type";
  }
}

function cellAnswered(value: TableCell | undefined): boolean {
  if (value === undefined || value === null) return false;
  return typeof value === "string" ? value.trim() !== "" : true;
}

/** Validates one table cell; undefined means valid. */
export function validateCell(column: TableColumn, value: TableCell | undefined): AnswerError | undefined {
  if (!cellAnswered(value)) return column.required ? "required" : undefined;
  switch (column.type) {
    case "text":
      return typeof value === "string" && value.length <= 500 ? undefined : "type";
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? undefined : "type";
    case "date":
      return typeof value === "string" && DATE_RE.test(value) && !Number.isNaN(Date.parse(value)) ? undefined : "type";
    case "yes_no":
      return typeof value === "boolean" ? undefined : "type";
    case "single_choice":
      return typeof value === "string" && (column.options ?? []).some((o) => o.value === value) ? undefined : "option";
    default:
      return "type";
  }
}

export type AnswerCheck = {
  /** Errors keyed by question id; empty when the response is valid */
  errors: Record<string, AnswerError>;
  /** Answers of visible, known questions only */
  cleaned: Answers;
};

/** Validates a whole response: hidden questions are skipped and dropped. */
export function validateAnswers(def: SurveyDefinition, answers: Answers): AnswerCheck {
  const errors: Record<string, AnswerError> = {};
  const cleaned: Answers = {};
  for (const q of allQuestions(def)) {
    if (!isVisible(def, q, answers)) continue;
    const value = answers[q.id];
    const error = validateAnswer(q, value);
    if (error) errors[q.id] = error;
    if (isAnswered(value)) cleaned[q.id] = value;
  }
  return { errors, cleaned };
}

/** Builder checks. The database repeats the structural part at publish time. */
export function validateDefinition(def: SurveyDefinition): DefinitionError[] {
  const errors: DefinitionError[] = [];
  const seen = new Set<string>();
  const earlier = new Map<string, Question>();
  let count = 0;

  for (const section of def.sections) {
    if (!section.title?.trim()) errors.push({ code: "section_title", sectionId: section.id });
    for (const q of section.questions ?? []) {
      count++;
      const at = { sectionId: section.id, questionId: q.id };
      if (!q.id || seen.has(q.id)) errors.push({ code: "duplicate_id", ...at });
      seen.add(q.id);
      if (!q.label?.trim()) errors.push({ code: "question_label", ...at });
      if (!QUESTION_TYPES.includes(q.type)) errors.push({ code: "question_type", ...at });
      if (isChoice(q.type)) {
        const options = q.options ?? [];
        if (options.length < 2) errors.push({ code: "question_options", ...at });
        const values = options.map((o) => o.value.trim());
        if (values.some((v) => !v) || new Set(values).size !== values.length) errors.push({ code: "option_value", ...at });
        if (options.some((o) => !o.label.trim())) errors.push({ code: "option_label", ...at });
      }
      if (q.type === "table") {
        const columns = q.columns ?? [];
        if (columns.length < 1 || columns.length > TABLE_MAX_COLUMNS) errors.push({ code: "table_columns", ...at });
        const ids = columns.map((c) => c.id);
        if (ids.some((id) => !id) || new Set(ids).size !== ids.length) errors.push({ code: "duplicate_id", ...at });
        if (columns.some((c) => !c.label?.trim())) errors.push({ code: "column_label", ...at });
        if (columns.some((c) => !TABLE_COLUMN_TYPES.includes(c.type))) errors.push({ code: "question_type", ...at });
        if (columns.some((c) => c.type === "single_choice" && (c.options ?? []).length < 2)) errors.push({ code: "question_options", ...at });
        if (q.max !== undefined && (q.max < 1 || q.max > 200)) errors.push({ code: "range", ...at });
      }
      if (q.min !== undefined && q.max !== undefined && q.min > q.max) errors.push({ code: "range", ...at });
      if (q.type === "rating" && q.max !== undefined && (q.max < 2 || q.max > 10)) errors.push({ code: "range", ...at });

      if (q.show_if) {
        const source = earlier.get(q.show_if.question);
        if (!source) {
          errors.push({ code: "condition_ref", ...at });
        } else if (!conditionValueOk(source, q.show_if)) {
          errors.push({ code: "condition_value", ...at });
        }
      }
      earlier.set(q.id, q);
    }
  }
  if (count === 0) errors.push({ code: "no_questions" });
  return errors;
}

/** Which operators make sense for a question used as a condition source. */
export function conditionOpsFor(type: QuestionType): ConditionOp[] {
  switch (type) {
    case "single_choice":
    case "yes_no":
      return ["equals", "not_equals", "answered", "not_answered"];
    case "multiple_choice":
      return ["includes", "answered", "not_answered"];
    case "number":
    case "rating":
      return ["equals", "not_equals", "gt", "lt", "answered", "not_answered"];
    default:
      return ["answered", "not_answered"];
  }
}

export const conditionNeedsValue = (op: ConditionOp) => op !== "answered" && op !== "not_answered";

function conditionValueOk(source: Question, cond: ShowIf): boolean {
  if (!conditionOpsFor(source.type).includes(cond.op)) return false;
  if (!conditionNeedsValue(cond.op)) return true;
  if (cond.value === undefined || cond.value === "") return false;
  if (isChoice(source.type)) return (source.options ?? []).some((o) => o.value === String(cond.value));
  if (source.type === "yes_no") return typeof cond.value === "boolean";
  if (source.type === "number" || source.type === "rating") return Number.isFinite(Number(cond.value));
  return true;
}

/** Questions that other questions depend on (cannot be deleted without breaking them). */
export function dependentsOf(def: SurveyDefinition, questionId: string): Question[] {
  return allQuestions(def).filter((q) => q.show_if?.question === questionId);
}

/** Storage path for a photo or signature answer; known before upload. */
export function mediaPath(responseClientUuid: string, questionId: string, ext = "jpg"): string {
  return `${responseClientUuid}/${questionId}.${ext}`;
}

/** Plain text of one table cell. */
export function cellText(column: TableColumn, value: TableCell | undefined, opts: { locale: string; yes: string; no: string }): string {
  if (!cellAnswered(value)) return "";
  if (column.type === "yes_no") return value === true ? opts.yes : opts.no;
  if (column.type === "single_choice") {
    const o = (column.options ?? []).find((x) => x.value === value);
    return o ? localized(o.label, o.label_sw, opts.locale) : String(value);
  }
  return String(value);
}

/** Values of a multiple-choice answer, or an empty list. */
export function choiceList(value: AnswerValue | undefined): string[] {
  return Array.isArray(value) ? (value as unknown[]).filter((x): x is string => typeof x === "string") : [];
}

/** Rows of a table answer, or an empty list when the answer is not a table. */
export function tableRows(value: AnswerValue | undefined): TableRow[] {
  return Array.isArray(value) ? (value as unknown[]).filter((r): r is TableRow => Boolean(r) && typeof r === "object" && !Array.isArray(r)) : [];
}

/** Plain text of an answer for tables and exports. Yes/No words come from the caller (i18n). */
export function answerText(
  question: Question,
  value: AnswerValue | undefined,
  opts: { locale: string; yes: string; no: string },
): string {
  const locale = opts.locale;
  if (!isAnswered(value)) return "";
  const v = value as AnswerValue;
  const optionLabel = (val: string) => {
    const o = (question.options ?? []).find((x) => x.value === val);
    return o ? localized(o.label, o.label_sw, locale) : val;
  };
  switch (question.type) {
    case "single_choice":
      return optionLabel(String(v));
    case "multiple_choice":
      return choiceList(v).map(optionLabel).join("; ");
    case "yes_no":
      return v === true ? opts.yes : opts.no;
    case "gps":
      return isGps(v) ? `${v.lat.toFixed(6)}, ${v.lng.toFixed(6)}` : "";
    case "table":
      return tableRows(v)
        .map((row) => (question.columns ?? []).map((c) => `${localized(c.label, c.label_sw, locale)}: ${cellText(c, row[c.id], opts)}`).join(", "))
        .join(" | ");
    default:
      return String(v);
  }
}
