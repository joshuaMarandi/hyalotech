// Run with: npm test   (Node's built-in runner, TypeScript stripped by Node)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answerText,
  isVisible,
  validateAnswers,
  validateDefinition,
  visibleQuestions,
  type SurveyDefinition,
} from "../src/lib/survey/logic.ts";

const def: SurveyDefinition = {
  sections: [
    {
      id: "s1",
      title: "Household",
      questions: [
        { id: "size", type: "number", label: "Household size", required: true, min: 1, max: 40 },
        { id: "irrig", type: "yes_no", label: "Uses irrigation", required: true },
        {
          id: "source",
          type: "single_choice",
          label: "Water source",
          required: true,
          options: [
            { value: "river", label: "River", label_sw: "Mto" },
            { value: "well", label: "Well", label_sw: "Kisima" },
          ],
          show_if: { question: "irrig", op: "equals", value: true },
        },
        {
          id: "pump",
          type: "yes_no",
          label: "Has a pump",
          required: true,
          show_if: { question: "source", op: "equals", value: "river" },
        },
      ],
    },
    {
      id: "s2",
      title: "Crops",
      questions: [
        {
          id: "crops",
          type: "multiple_choice",
          label: "Crops grown",
          options: [
            { value: "maize", label: "Maize" },
            { value: "beans", label: "Beans" },
          ],
        },
        { id: "beans_ha", type: "number", label: "Beans area", show_if: { question: "crops", op: "includes", value: "beans" } },
        { id: "rating", type: "rating", label: "Season rating", max: 5 },
        { id: "planted", type: "date", label: "Planting date" },
        { id: "where", type: "gps", label: "Location" },
      ],
    },
  ],
};

test("conditional questions follow their source answer", () => {
  assert.equal(isVisible(def, def.sections[0].questions[2], { irrig: false }), false);
  assert.equal(isVisible(def, def.sections[0].questions[2], { irrig: true }), true);
  assert.deepEqual(
    visibleQuestions(def, { irrig: true, source: "river", crops: ["maize"] }).map((q) => q.id),
    ["size", "irrig", "source", "pump", "crops", "rating", "planted", "where"],
  );
});

test("a condition chain hides dependants when the first link is hidden", () => {
  // source = river would show pump, but source itself is hidden when irrig is false
  const visible = visibleQuestions(def, { irrig: false, source: "river" }).map((q) => q.id);
  assert.ok(!visible.includes("source"));
  assert.ok(!visible.includes("pump"));
});

test("required answers are enforced only for visible questions", () => {
  const { errors } = validateAnswers(def, { size: 5, irrig: false });
  assert.deepEqual(errors, {});
  const second = validateAnswers(def, { size: 5, irrig: true });
  assert.deepEqual(second.errors, { source: "required" });
});

test("hidden and unknown answers are dropped from the cleaned response", () => {
  const { cleaned } = validateAnswers(def, { size: 5, irrig: false, source: "river", pump: true, bogus: "x" });
  assert.deepEqual(cleaned, { size: 5, irrig: false });
});

test("types, ranges and options are checked", () => {
  const { errors } = validateAnswers(def, {
    size: 41,
    irrig: "yes",
    crops: ["maize", "rice"],
    rating: 6,
    planted: "12/03/2026",
    where: { lat: -7.7, lng: 236 },
  });
  assert.deepEqual(errors, { size: "max", irrig: "type", crops: "option", rating: "max", planted: "type", where: "type" });
});

test("valid complete response passes", () => {
  const { errors } = validateAnswers(def, {
    size: 6,
    irrig: true,
    source: "well",
    crops: ["maize", "beans"],
    beans_ha: 0.5,
    rating: 4,
    planted: "2026-11-20",
    where: { lat: -7.68, lng: 36.03, accuracy: 6 },
  });
  assert.deepEqual(errors, {});
});

test("definition checks catch builder mistakes", () => {
  const bad: SurveyDefinition = {
    sections: [
      {
        id: "a",
        title: "",
        questions: [
          { id: "x", type: "single_choice", label: "Pick", options: [{ value: "a", label: "A" }] },
          { id: "y", type: "text", label: "Later", show_if: { question: "z", op: "answered" } },
          { id: "z", type: "number", label: "Count", min: 5, max: 1 },
          { id: "w", type: "text", label: "Bad value", show_if: { question: "x", op: "equals", value: "nope" } },
          { id: "w", type: "text", label: "" },
        ],
      },
    ],
  };
  const codes = validateDefinition(bad).map((e) => e.code).sort();
  assert.deepEqual(codes, ["condition_ref", "condition_value", "duplicate_id", "question_label", "question_options", "range", "section_title"]);
  assert.deepEqual(validateDefinition({ sections: [] }).map((e) => e.code), ["no_questions"]);
  assert.deepEqual(validateDefinition(def), []);
});

test("answer text uses option labels in the requested language", () => {
  const source = def.sections[0].questions[2];
  assert.equal(answerText(source, "well", { locale: "sw", yes: "Ndiyo", no: "Hapana" }), "Kisima");
  assert.equal(answerText(def.sections[0].questions[1], false, { locale: "en", yes: "Yes", no: "No" }), "No");
  assert.equal(answerText(def.sections[1].questions[4], { lat: -7.68, lng: 36.03 }, { locale: "en", yes: "", no: "" }), "-7.680000, 36.030000");
});

const tableDef: SurveyDefinition = {
  sections: [
    {
      id: "s",
      title: "Plots",
      questions: [
        {
          id: "plots",
          type: "table",
          label: "Plots",
          required: true,
          max: 2,
          columns: [
            { id: "name", type: "text", label: "Name", required: true },
            { id: "acres", type: "number", label: "Acres" },
            { id: "crop", type: "single_choice", label: "Crop", options: [{ value: "maize", label: "Maize", label_sw: "Mahindi" }, { value: "beans", label: "Beans" }] },
            { id: "irrigated", type: "yes_no", label: "Irrigated" },
          ],
        },
      ],
    },
  ],
};

test("table question: rows are checked cell by cell", () => {
  assert.deepEqual(validateDefinition(tableDef), []);
  assert.deepEqual(validateAnswers(tableDef, {}).errors, { plots: "required" });
  assert.deepEqual(validateAnswers(tableDef, { plots: [{ name: "Lower", acres: 1.5, crop: "maize", irrigated: true }] }).errors, {});
  assert.deepEqual(validateAnswers(tableDef, { plots: [{ acres: 1 }] }).errors, { plots: "cell" }, "a required cell is empty");
  assert.deepEqual(validateAnswers(tableDef, { plots: [{ name: "A", crop: "rice" }] }).errors, { plots: "cell" }, "an unknown choice");
  assert.deepEqual(validateAnswers(tableDef, { plots: [{ name: "A" }, { name: "B" }, { name: "C" }] }).errors, { plots: "max" }, "too many rows");
  assert.deepEqual(validateAnswers(tableDef, { plots: "Lower" }).errors, { plots: "type" });
});

test("table question: definition checks and plain text", () => {
  const noColumns: SurveyDefinition = { sections: [{ id: "s", title: "A", questions: [{ id: "t", type: "table", label: "T", columns: [] }] }] };
  assert.equal(validateDefinition(noColumns)[0]?.code, "table_columns");
  const q = tableDef.sections[0]!.questions[0]!;
  assert.equal(
    answerText(q, [{ name: "Lower", acres: 2, crop: "maize", irrigated: false }], { locale: "sw", yes: "Ndiyo", no: "Hapana" }),
    "Name: Lower, Acres: 2, Crop: Mahindi, Irrigated: Hapana",
  );
});
