import {
  Calendar,
  Camera,
  CircleDot,
  Hash,
  ListChecks,
  MapPin,
  PenLine,
  Star,
  Table2,
  ToggleLeft,
  Type,
  type LucideIcon,
} from "lucide-react";
import type { Question, QuestionType, TableColumn } from "@/lib/survey/logic";
import type { QuestionInput } from "@/lib/validation";

export const questionTypeIcon: Record<QuestionType, LucideIcon> = {
  text: Type,
  number: Hash,
  single_choice: CircleDot,
  multiple_choice: ListChecks,
  date: Calendar,
  gps: MapPin,
  photo: Camera,
  signature: PenLine,
  yes_no: ToggleLeft,
  rating: Star,
  table: Table2,
};

/** Option value derived from its label: "Drip irrigation" -> "drip_irrigation". */
export function optionValueFrom(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "option"
  );
}

export function questionToForm(q: Question | null, type: QuestionType = "text"): QuestionInput {
  return {
    type: q?.type ?? type,
    label: q?.label ?? "",
    label_sw: q?.label_sw ?? "",
    help: q?.help ?? "",
    help_sw: q?.help_sw ?? "",
    required: q?.required ?? false,
    options: (q?.options ?? []).map((o) => ({ value: o.value, label: o.label, label_sw: o.label_sw ?? "" })),
    columns: (q?.columns ?? []).map((c) => ({
      id: c.id,
      label: c.label,
      label_sw: c.label_sw ?? "",
      type: c.type,
      required: Boolean(c.required),
      options: (c.options ?? []).map((o) => (o.label_sw ? `${o.label} | ${o.label_sw}` : o.label)).join("\n"),
    })),
    min: q?.min !== undefined ? String(q.min) : "",
    max: q?.max !== undefined ? String(q.max) : "",
    show_if_question: q?.show_if?.question ?? "",
    show_if_op: q?.show_if?.op ?? "equals",
    show_if_value: q?.show_if?.value !== undefined ? String(q.show_if.value) : "",
  };
}

/** Builds the stored question; fields that do not apply to the type are dropped. */
export function formToQuestion(id: string, v: QuestionInput, source: Question | undefined): Question {
  const q: Question = { id, type: v.type, label: v.label };
  if (v.label_sw) q.label_sw = v.label_sw;
  if (v.help) q.help = v.help;
  if (v.help_sw) q.help_sw = v.help_sw;
  if (v.required) q.required = true;
  if (v.type === "single_choice" || v.type === "multiple_choice") {
    q.options = v.options.map((o) => ({ value: o.value, label: o.label, ...(o.label_sw ? { label_sw: o.label_sw } : {}) }));
  }
  if (v.type === "number") {
    if (v.min !== "") q.min = Number(v.min);
    if (v.max !== "") q.max = Number(v.max);
  }
  if ((v.type === "text" || v.type === "rating") && v.max !== "") q.max = Number(v.max);
  if (v.type === "table") {
    const used = new Set<string>();
    q.columns = v.columns.map((c) => {
      let cid = c.id || optionValueFrom(c.label);
      let n = 2;
      while (used.has(cid)) cid = `${c.id || optionValueFrom(c.label)}_${n++}`;
      used.add(cid);
      const col: TableColumn = { id: cid, label: c.label, type: c.type };
      if (c.label_sw) col.label_sw = c.label_sw;
      if (c.required) col.required = true;
      if (c.type === "single_choice") {
        const seen = new Set<string>();
        col.options = c.options
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [en, sw] = line.split("|").map((x) => x.trim());
            let value = optionValueFrom(en);
            let k = 2;
            while (seen.has(value)) value = `${optionValueFrom(en)}_${k++}`;
            seen.add(value);
            return { value, label: en, ...(sw ? { label_sw: sw } : {}) };
          });
      }
      return col;
    });
    if (v.min !== "") q.min = Number(v.min);
    if (v.max !== "") q.max = Number(v.max);
  }

  if (v.show_if_question && source) {
    const needsValue = v.show_if_op !== "answered" && v.show_if_op !== "not_answered";
    let value: string | number | boolean | undefined;
    if (needsValue) {
      if (source.type === "yes_no") value = v.show_if_value === "true";
      else if (source.type === "number" || source.type === "rating") value = v.show_if_value === "" ? undefined : Number(v.show_if_value);
      else value = v.show_if_value || undefined;
    }
    q.show_if = { question: v.show_if_question, op: v.show_if_op, ...(value !== undefined ? { value } : {}) };
  }
  return q;
}
