import type { Json, TablesInsert } from "@/lib/database.types";
import { norm, type ImportDef, type ImportIssue } from "./types";

type Lookups = {
  /** sample_code -> { id, status, has result } for samples the user may see */
  samples: Map<string, { id: string; status: string; hasResult: boolean }>;
};

const TEXTURES = new Set([
  "sand", "loamy_sand", "sandy_loam", "loam", "silt_loam", "silt",
  "sandy_clay_loam", "clay_loam", "silty_clay_loam", "sandy_clay", "silty_clay", "clay",
]);

/** column -> [min, max] */
const NUMBERS: Record<string, [number, number]> = {
  ph: [2, 11],
  organic_matter_pct: [0, 100],
  nitrogen_pct: [0, 5],
  phosphorus_mgkg: [0, 2000],
  potassium_cmolkg: [0, 50],
  calcium_cmolkg: [0, 200],
  magnesium_cmolkg: [0, 100],
  cec_cmolkg: [0, 300],
  ec_dsm: [0, 100],
  sulphur_mgkg: [0, 1000],
  zinc_mgkg: [0, 1000],
  boron_mgkg: [0, 1000],
};

const MICRO: Record<string, string> = { sulphur_mgkg: "s", zinc_mgkg: "zn", boron_mgkg: "b" };

/**
 * Lab results for samples the lab has received. One row per sample; samples
 * that already have results are refused so nothing is overwritten silently.
 */
export const soilResultsImport: ImportDef<TablesInsert<"soil_results">, Lookups> = {
  module: "soil_results",
  sheetName: "Results",
  columns: [
    { key: "sample_id", required: true, example: "HF-S-000001", hintKey: "sampleId" },
    { key: "ph", required: true, example: "5.4", hintKey: "ph" },
    { key: "organic_matter_pct", required: false, example: "2.1", hintKey: "organicMatter" },
    { key: "nitrogen_pct", required: false, example: "0.12", hintKey: "nitrogen" },
    { key: "phosphorus_mgkg", required: false, example: "9.5", hintKey: "phosphorus" },
    { key: "potassium_cmolkg", required: false, example: "0.31", hintKey: "potassium" },
    { key: "calcium_cmolkg", required: false, example: "4.2", hintKey: "calcium" },
    { key: "magnesium_cmolkg", required: false, example: "1.1", hintKey: "magnesium" },
    { key: "cec_cmolkg", required: false, example: "12.5", hintKey: "cec" },
    { key: "ec_dsm", required: false, example: "0.21", hintKey: "ec" },
    { key: "sulphur_mgkg", required: false, example: "8.0", hintKey: "sulphur" },
    { key: "zinc_mgkg", required: false, example: "0.9", hintKey: "zinc" },
    { key: "boron_mgkg", required: false, example: "0.4", hintKey: "boron" },
    { key: "texture", required: false, example: "sandy_clay_loam", hintKey: "texture" },
    { key: "analysed_on", required: false, example: "2026-12-01", hintKey: "analysedOn" },
    { key: "lab_reference", required: false, example: "LAB-26-0012", hintKey: "labReference" },
  ],

  async load(db, records) {
    const codes = [...new Set(records.map((r) => (r.sample_id ?? "").trim().toUpperCase()).filter(Boolean))];
    const samples: Lookups["samples"] = new Map();
    for (let i = 0; i < codes.length; i += 200) {
      const { data } = await db
        .from("soil_samples_list")
        .select("id, sample_code, status, result_id")
        .in("sample_code", codes.slice(i, i + 200))
        .is("deleted_at", null);
      data?.forEach((s) => s.sample_code && s.id && samples.set(s.sample_code, { id: s.id, status: s.status ?? "", hasResult: Boolean(s.result_id) }));
    }
    return { samples };
  },

  validate(r, row, l) {
    const issues: ImportIssue[] = [];
    const issue = (column: string, key: string, params?: Record<string, string | number>) => issues.push({ row, column, key, params });

    const code = (r.sample_id ?? "").trim().toUpperCase();
    const sample = l.samples.get(code);
    if (!code) issue("sample_id", "required");
    else if (!sample) issue("sample_id", "unknownSample", { value: code });
    else if (sample.hasResult) issue("sample_id", "sampleHasResults", { value: code });
    else if (!["received", "in_analysis"].includes(sample.status)) issue("sample_id", "sampleNotInLab", { value: code });

    const values: Record<string, number | null> = {};
    for (const [key, [min, max]] of Object.entries(NUMBERS)) {
      const raw = (r[key] ?? "").trim().replace(",", ".");
      if (!raw) {
        if (key === "ph") issue(key, "required");
        values[key] = null;
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < min || n > max) issue(key, "between", { min, max });
      values[key] = n;
    }

    const texture = norm(r.texture).replace(/ /g, "_");
    if (texture && !TEXTURES.has(texture)) issue("texture", "texture");
    const analysed = (r.analysed_on ?? "").trim();
    if (analysed && !/^\d{4}-\d{2}-\d{2}$/.test(analysed)) issue("analysed_on", "date");
    const ref = (r.lab_reference ?? "").trim();
    if (ref.length > 60) issue("lab_reference", "tooLong", { max: 60 });

    if (issues.length) return { issues };
    const micronutrients = Object.fromEntries(Object.entries(MICRO).flatMap(([col, k]) => (values[col] === null ? [] : [[k, values[col]]])));
    return {
      issues,
      value: {
        sample_id: sample!.id,
        ph: values.ph,
        organic_matter_pct: values.organic_matter_pct,
        nitrogen_pct: values.nitrogen_pct,
        phosphorus_mgkg: values.phosphorus_mgkg,
        potassium_cmolkg: values.potassium_cmolkg,
        calcium_cmolkg: values.calcium_cmolkg,
        magnesium_cmolkg: values.magnesium_cmolkg,
        cec_cmolkg: values.cec_cmolkg,
        ec_dsm: values.ec_dsm,
        micronutrients: micronutrients as Json,
        texture: texture || null,
        analysed_on: analysed || null,
        lab_reference: ref || null,
      },
    };
  },

  async crossCheck(values) {
    const seen = new Map<string, number>();
    const issues: ImportIssue[] = [];
    for (const v of values) {
      const first = seen.get(v.value.sample_id);
      if (first) issues.push({ row: v.row, column: "sample_id", key: "duplicateSample", params: { row: first } });
      else seen.set(v.value.sample_id, v.row);
    }
    return issues;
  },

  async insert(db, values) {
    const { data, error } = await db.from("soil_results").insert(values).select("id");
    return { created: data?.length ?? 0, error: error?.message };
  },
};
