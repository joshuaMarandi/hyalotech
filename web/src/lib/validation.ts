import { z } from "zod";
import type en from "@/messages/en.json";

export type ValidationKey = keyof (typeof en)["validation"];

/**
 * Zod messages are stored as JSON so the client can translate them:
 * {"k":"minLength","v":{"min":10}}. See components/shared/form-field-error.tsx.
 */
export function msg(k: ValidationKey, v?: Record<string, number | string>): string {
  return JSON.stringify(v ? { k, v } : { k });
}

export function parseMsg(raw: string | undefined): { k: ValidationKey; v?: Record<string, number | string> } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { k: ValidationKey; v?: Record<string, number | string> };
    return typeof parsed.k === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export const requiredText = (max = 120) =>
  z.string().trim().min(1, msg("required")).max(max, msg("maxLength", { max }));

/** Tanzanian and international numbers: +255 754 000 111, 0754000111. */
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{9,16}$/, msg("phone"));

export const optionalPhone = z.union([z.literal(""), phoneSchema]);

export const emailSchema = z.string().trim().min(1, msg("required")).pipe(z.email(msg("email")));

export const passwordSchema = z
  .string()
  .min(10, msg("minLength", { min: 10 }))
  .max(72, msg("maxLength", { max: 72 }))
  .regex(/[A-Za-z]/, msg("passwordStrength"))
  .regex(/[0-9]/, msg("passwordStrength"));

// Shared form schemas (client and server).

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, msg("required")),
});

export const profileDetailsSchema = z.object({
  full_name: requiredText(120),
  phone: optionalPhone,
});

export const changePasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string().min(1, msg("required")) })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: msg("passwordsMatch") });

export const preferencesSchema = z.object({
  language: z.enum(["en", "sw"]),
  notification_prefs: z.object({ email: z.boolean(), in_app: z.boolean(), sms: z.boolean() }),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type ProfileDetailsInput = z.infer<typeof profileDetailsSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type PreferencesInput = z.infer<typeof preferencesSchema>;

// Users (admin)
const roleKey = z.enum([
  "super_admin",
  "admin",
  "agronomist",
  "lab_technician",
  "field_officer",
  "farmer",
  "agro_dealer",
  "service_provider",
  "financial_provider",
  "management_viewer",
  "buyer",
  "aggregator",
  "distributor",
]);

export const createUserSchema = z.object({
  full_name: requiredText(120),
  email: emailSchema,
  phone: optionalPhone,
  role_key: roleKey,
  region_id: z.number().int().positive().nullable(),
  password: passwordSchema,
});

export const updateUserSchema = z.object({
  full_name: requiredText(120),
  phone: optionalPhone,
  role_key: roleKey,
  region_id: z.number().int().positive().nullable(),
  is_active: z.boolean(),
  password: z.union([z.literal(""), passwordSchema]),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// Farmers and farms
const requiredId = z
  .number()
  .int()
  .positive()
  .nullable()
  // Return type widened on purpose so the form value type stays nullable.
  .refine((v): boolean => v !== null, msg("required"));

export const farmerSchema = z.object({
  full_name: requiredText(120).refine((v) => v.length >= 2, msg("minLength", { min: 2 })),
  phone: optionalPhone,
  gender: z.enum(["female", "male"]).nullable(),
  birth_year: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= new Date().getFullYear()), msg("birthYear")),
  region_id: requiredId,
  district_id: requiredId,
  ward_id: z.number().int().positive().nullable(),
  village_id: z.number().int().positive().nullable(),
  crops: z.array(z.string()),
  language: z.enum(["sw", "en"]),
  status: z.enum(["active", "inactive"]),
});

export type FarmerInput = z.infer<typeof farmerSchema>;

const latSchema = z.number().min(-12.5, msg("latitude")).max(-0.5, msg("latitude"));
const lngSchema = z.number().min(29, msg("longitude")).max(41, msg("longitude"));

export const farmSchema = z
  .object({
    farmer_id: z.string().uuid(msg("required")),
    name: z.string().trim().max(120, msg("maxLength", { max: 120 })),
    crop: z.string().min(1, msg("required")),
    // Entered in acres; stored in hectares (and square metres) by the form.
    size_acres: z
      .string()
      .trim()
      .min(1, msg("required"))
      .refine((v) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 240000, msg("sizeAcres")),
    region_id: z.number().int().positive().nullable(),
    district_id: z.number().int().positive().nullable(),
    ward_id: z.number().int().positive().nullable(),
    village_id: z.number().int().positive().nullable(),
    lat: latSchema.nullable(),
    lng: lngSchema.nullable(),
    gps_accuracy_m: z.number().nonnegative().nullable(),
    boundary: z
      .object({ type: z.literal("Polygon"), coordinates: z.array(z.array(z.array(z.number()))) })
      .nullable(),
    ownership: z.enum(["owned", "leased", "family", "communal", "other"]),
    ownership_notes: z.string().trim().max(500, msg("maxLength", { max: 500 })),
  })
  .refine((d) => (d.lat === null) === (d.lng === null), { path: ["lat"], message: msg("gpsPair") });

export type FarmInput = z.infer<typeof farmSchema>;

// Field officers
export const officerSchema = z.object({
  employee_no: z.string().trim().max(40, msg("maxLength", { max: 40 })),
  region_id: z.number().int().positive().nullable(),
  district_id: z.number().int().positive().nullable(),
  is_active: z.boolean(),
});

export type OfficerInput = z.infer<typeof officerSchema>;

// Settings
export const supportContactsSchema = z.object({
  phone: optionalPhone,
  whatsapp: optionalPhone,
  email: z.union([z.literal(""), emailSchema]),
});

export type SupportContactsInput = z.infer<typeof supportContactsSchema>;

export const maintenanceSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().max(300, msg("maxLength", { max: 300 })),
});

export type MaintenanceInput = z.infer<typeof maintenanceSchema>;

export const cropSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, msg("required"))
    .max(40, msg("maxLength", { max: 40 }))
    .regex(/^[a-z_]+$/, msg("cropCode")),
  name_en: requiredText(80),
  name_sw: requiredText(80),
  sort_order: z.string().trim().refine((v) => v === "" || (/^\d{1,4}$/.test(v)), msg("wholeNumber")),
  is_active: z.boolean(),
});

export type CropInput = z.infer<typeof cropSchema>;

export const placeNameSchema = z.object({ name: requiredText(80) });

export type PlaceNameInput = z.infer<typeof placeNameSchema>;

// Surveys
export const surveySchema = z.object({
  title: requiredText(160).refine((v) => v.length >= 2, msg("minLength", { min: 2 })),
  title_sw: z.string().trim().max(160, msg("maxLength", { max: 160 })),
  description: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
});

export type SurveyInput = z.infer<typeof surveySchema>;

export const sectionSchema = z.object({
  title: requiredText(120),
  title_sw: z.string().trim().max(120, msg("maxLength", { max: 120 })),
});

export type SectionInput = z.infer<typeof sectionSchema>;

const optionalNumberText = z
  .string()
  .trim()
  .refine((v) => v === "" || Number.isFinite(Number(v)), msg("number"));

export const questionSchema = z
  .object({
    type: z.enum(["text", "number", "single_choice", "multiple_choice", "date", "gps", "photo", "signature", "yes_no", "rating", "table"]),
    label: requiredText(500),
    label_sw: z.string().trim().max(500, msg("maxLength", { max: 500 })),
    help: z.string().trim().max(500, msg("maxLength", { max: 500 })),
    help_sw: z.string().trim().max(500, msg("maxLength", { max: 500 })),
    required: z.boolean(),
    options: z.array(
      z.object({
        value: z.string().trim().max(60, msg("maxLength", { max: 60 })),
        label: z.string().trim().max(200, msg("maxLength", { max: 200 })),
        label_sw: z.string().trim().max(200, msg("maxLength", { max: 200 })),
      }),
    ),
    columns: z.array(
      z.object({
        id: z.string(),
        label: z.string().trim().max(200, msg("maxLength", { max: 200 })),
        label_sw: z.string().trim().max(200, msg("maxLength", { max: 200 })),
        type: z.enum(["text", "number", "date", "yes_no", "single_choice"]),
        required: z.boolean(),
        /** Choice columns: one option per line */
        options: z.string().max(2000, msg("maxLength", { max: 2000 })),
      }),
    ),
    min: optionalNumberText,
    max: optionalNumberText,
    show_if_question: z.string(),
    show_if_op: z.enum(["equals", "not_equals", "includes", "answered", "not_answered", "gt", "lt"]),
    show_if_value: z.string(),
  })
  .superRefine((d, ctx) => {
    if (d.type === "single_choice" || d.type === "multiple_choice") {
      if (d.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: msg("optionsMin") });
      const values = d.options.map((o) => o.value);
      d.options.forEach((o, i) => {
        if (!o.label) ctx.addIssue({ code: "custom", path: ["options", i, "label"], message: msg("required") });
        if (!o.value || values.indexOf(o.value) !== i)
          ctx.addIssue({ code: "custom", path: ["options", i, "value"], message: msg("optionValues") });
      });
    }
    if (d.type === "table") {
      if (d.columns.length < 1) ctx.addIssue({ code: "custom", path: ["columns"], message: msg("columnsMin") });
      if (d.columns.length > 12) ctx.addIssue({ code: "custom", path: ["columns"], message: msg("columnsMax") });
      d.columns.forEach((c, i) => {
        if (!c.label) ctx.addIssue({ code: "custom", path: ["columns", i, "label"], message: msg("required") });
        if (c.type === "single_choice" && c.options.split("\n").filter((x) => x.trim()).length < 2)
          ctx.addIssue({ code: "custom", path: ["columns", i, "options"], message: msg("optionsMin") });
      });
      for (const key of ["min", "max"] as const) {
        if (d[key] !== "" && (!Number.isInteger(Number(d[key])) || Number(d[key]) < (key === "min" ? 0 : 1) || Number(d[key]) > 200))
          ctx.addIssue({ code: "custom", path: [key], message: msg("tableRows") });
      }
    }
    if (d.min !== "" && d.max !== "" && Number(d.min) > Number(d.max)) {
      ctx.addIssue({ code: "custom", path: ["max"], message: msg("range") });
    }
    if (d.type === "rating" && d.max !== "" && (!Number.isInteger(Number(d.max)) || Number(d.max) < 2 || Number(d.max) > 10)) {
      ctx.addIssue({ code: "custom", path: ["max"], message: msg("ratingScale") });
    }
    if (d.type === "text" && d.max !== "" && (!Number.isInteger(Number(d.max)) || Number(d.max) < 1)) {
      ctx.addIssue({ code: "custom", path: ["max"], message: msg("wholeNumber") });
    }
  });

export type QuestionInput = z.infer<typeof questionSchema>;

const dateText = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), msg("date"));

const wholeText = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{1,6}$/.test(v) && Number(v) > 0), msg("wholeNumber"));

export const assignmentSchema = z
  .object({
    kind: z.enum(["survey", "visit"]),
    survey_id: z.string(),
    region_id: z.number().int().positive().nullable(),
    officer_ids: z.array(z.string()),
    farmer_id: z.string(),
    due_on: dateText,
    target_count: wholeText,
    notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "survey" && !d.survey_id) ctx.addIssue({ code: "custom", path: ["survey_id"], message: msg("required") });
    if (d.kind === "visit" && !d.farmer_id) ctx.addIssue({ code: "custom", path: ["farmer_id"], message: msg("required") });
    if (d.officer_ids.length === 0) ctx.addIssue({ code: "custom", path: ["officer_ids"], message: msg("selectOne") });
  });

export type AssignmentInput = z.infer<typeof assignmentSchema>;

export const assignmentEditSchema = z.object({
  due_on: dateText,
  target_count: wholeText,
  notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  status: z.enum(["pending", "in_progress", "completed", "cancelled"]),
});

export type AssignmentEditInput = z.infer<typeof assignmentEditSchema>;

export const reviewSchema = z
  .object({
    status: z.enum(["valid", "needs_correction", "pending"]),
    note: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  })
  .refine((d) => d.status !== "needs_correction" || d.note.length > 0, { path: ["note"], message: msg("noteRequired") });

export type ReviewInput = z.infer<typeof reviewSchema>;

// Soil, recommendations and crop protection (Phase 4)

/** Optional number typed into a text input, within bounds. */
const boundedNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || Number.isFinite(Number(v.replace(",", "."))), msg("number"))
    .refine((v) => v === "" || (Number(v.replace(",", ".")) >= min && Number(v.replace(",", ".")) <= max), msg("between", { min, max }));

const requiredNumber = (min: number, max: number) =>
  boundedNumber(min, max).refine((v) => v !== "", msg("required"));

export const toNumber = (v: string): number | null => (v.trim() === "" ? null : Number(v.trim().replace(",", ".")));

export const sampleSchema = z
  .object({
    farm_id: z.string().uuid(msg("required")),
    sampled_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg("date")),
    depth_cm: requiredNumber(5, 100),
    lat: boundedNumber(-12.5, -0.5),
    lng: boundedNumber(29, 41),
    notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  })
  .refine((d) => (d.lat === "") === (d.lng === ""), { path: ["lat"], message: msg("gpsPair") });

export type SampleInput = z.infer<typeof sampleSchema>;

export const MICRONUTRIENTS = ["s", "zn", "b", "cu", "fe", "mn"] as const;
export const TEXTURES = [
  "sand", "loamy_sand", "sandy_loam", "loam", "silt_loam", "silt",
  "sandy_clay_loam", "clay_loam", "silty_clay_loam", "sandy_clay", "silty_clay", "clay",
] as const;

export const soilResultSchema = z
  .object({
    ph: requiredNumber(2, 11),
    organic_matter_pct: boundedNumber(0, 100),
    nitrogen_pct: boundedNumber(0, 5),
    phosphorus_mgkg: boundedNumber(0, 2000),
    potassium_cmolkg: boundedNumber(0, 50),
    calcium_cmolkg: boundedNumber(0, 200),
    magnesium_cmolkg: boundedNumber(0, 100),
    cec_cmolkg: boundedNumber(0, 300),
    ec_dsm: boundedNumber(0, 100),
    s: boundedNumber(0, 1000),
    zn: boundedNumber(0, 1000),
    b: boundedNumber(0, 1000),
    cu: boundedNumber(0, 1000),
    fe: boundedNumber(0, 5000),
    mn: boundedNumber(0, 5000),
    texture: z.union([z.literal(""), z.enum(TEXTURES)]),
    analysed_on: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg("date"))]),
    lab_reference: z.string().trim().max(60, msg("maxLength", { max: 60 })),
    method_notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  });

export type SoilResultInput = z.infer<typeof soilResultSchema>;

export const SOIL_PARAMETER_KEYS = [
  "ph", "organic_matter", "nitrogen", "phosphorus", "potassium", "calcium", "magnesium", "sulphur", "zinc", "boron", "ec",
] as const;
export const NUTRIENT_KEYS = ["n", "p2o5", "k2o", "ca", "mg", "s", "zn", "b", "lime"] as const;

export const cropRequirementSchema = z
  .object({
    crop: z.string().min(1, msg("required")),
    parameter: z.enum(SOIL_PARAMETER_KEYS, msg("required")),
    unit: requiredText(20),
    deficient_below: boundedNumber(-1000, 100000),
    optimal_min: requiredNumber(-1000, 100000),
    optimal_max: requiredNumber(-1000, 100000),
    apply_nutrient: z.union([z.literal(""), z.enum(NUTRIENT_KEYS)]),
    apply_deficient: requiredNumber(0, 100000),
    apply_low: requiredNumber(0, 100000),
    apply_optimal: requiredNumber(0, 100000),
    apply_high: requiredNumber(0, 100000),
    notes: z.string().trim().max(500, msg("maxLength", { max: 500 })),
  })
  .refine((d) => d.optimal_min === "" || d.optimal_max === "" || Number(d.optimal_min) <= Number(d.optimal_max), {
    path: ["optimal_max"],
    message: msg("range"),
  })
  .refine((d) => d.deficient_below === "" || d.optimal_min === "" || Number(d.deficient_below) <= Number(d.optimal_min), {
    path: ["deficient_below"],
    message: msg("thresholdOrder"),
  });

export type CropRequirementInput = z.infer<typeof cropRequirementSchema>;

export const PRODUCT_KINDS = ["fertilizer", "foliar", "lime", "organic"] as const;
export const PRODUCT_STAGES = ["pre_planting", "planting", "top_dressing", "foliar"] as const;
export const COMPOSITION_KEYS = ["n", "p2o5", "k2o", "ca", "mg", "s", "zn", "b", "caco3"] as const;

export const productSchema = z
  .object({
    name: requiredText(120),
    brand: z.string().trim().max(60, msg("maxLength", { max: 60 })),
    kind: z.enum(PRODUCT_KINDS),
    stage: z.enum(PRODUCT_STAGES),
    unit: z.enum(["kg", "l"]),
    pack_size: boundedNumber(0.01, 10000),
    foliar_rate_per_ha: boundedNumber(0.01, 1000),
    composition: z.object(Object.fromEntries(COMPOSITION_KEYS.map((k) => [k, boundedNumber(0, 100)])) as Record<(typeof COMPOSITION_KEYS)[number], ReturnType<typeof boundedNumber>>),
    is_preferred: z.boolean(),
    is_active: z.boolean(),
    notes: z.string().trim().max(500, msg("maxLength", { max: 500 })),
    confirm_status: z.enum(["confirmed", "confirm", "assumed"]),
    status_note: z.string().trim().max(200, msg("maxLength", { max: 200 })),
  })
  .refine((d) => Object.values(d.composition).some((v) => v !== "" && Number(v) > 0), { path: ["composition"], message: msg("compositionRequired") })
  .refine((d) => d.stage !== "foliar" || d.foliar_rate_per_ha !== "", { path: ["foliar_rate_per_ha"], message: msg("required") });

export type ProductInput = z.infer<typeof productSchema>;

export const generateRecommendationSchema = z.object({
  sample_id: z.string().uuid(msg("required")),
  crop: z.string().min(1, msg("required")),
  area_ha: requiredNumber(0.01, 100000),
  planting_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg("date")),
  language: z.enum(["sw", "en"]),
});

export type GenerateRecommendationInput = z.infer<typeof generateRecommendationSchema>;

export const decisionNoteSchema = z.object({ note: requiredText(1000) });
export const optionalNoteSchema = z.object({ note: z.string().trim().max(1000, msg("maxLength", { max: 1000 })) });

export const pestLibrarySchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9_]{2,60}$/, msg("codeSlug")),
  kind: z.enum(["pest", "disease", "deficiency"]),
  name_en: requiredText(120),
  name_sw: requiredText(120),
  scientific_name: z.string().trim().max(120, msg("maxLength", { max: 120 })),
  crops: z.array(z.string()),
  symptoms_en: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
  symptoms_sw: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
  prevention_en: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
  prevention_sw: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
  control_en: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
  control_sw: z.string().trim().max(2000, msg("maxLength", { max: 2000 })),
  is_active: z.boolean(),
});

export type PestLibraryInput = z.infer<typeof pestLibrarySchema>;

export const pesticideSchema = z.object({
  name: requiredText(120),
  active_ingredient: requiredText(200),
  formulation: z.string().trim().max(40, msg("maxLength", { max: 40 })),
  registration_no: z.string().trim().max(60, msg("maxLength", { max: 60 })),
  rate: z.string().trim().max(120, msg("maxLength", { max: 120 })),
  phi_days: boundedNumber(0, 365).refine((v) => v === "" || Number.isInteger(Number(v)), msg("wholeNumber")),
  rei_hours: boundedNumber(0, 720).refine((v) => v === "" || Number.isInteger(Number(v)), msg("wholeNumber")),
  who_class: z.union([z.literal(""), z.enum(["Ia", "Ib", "II", "III", "U"])]),
  targets: z.array(z.string()),
  is_active: z.boolean(),
  notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
});

export type PesticideInput = z.infer<typeof pesticideSchema>;

export const labSchema = z.object({
  name: requiredText(120),
  region_id: z.string(),
  phone: optionalPhone,
  email: z.union([z.literal(""), z.email(msg("email"))]),
  address: z.string().trim().max(300, msg("maxLength", { max: 300 })),
  is_active: z.boolean(),
});

export type LabInput = z.infer<typeof labSchema>;

// Client change requests, Part 1: soil parameters (Settings) -------------------
const optionalNumber = z
  .string()
  .trim()
  .refine((v) => v === "" || Number.isFinite(Number(v.replace(",", "."))), msg("number"));

export const soilParameterSchema = z
  .object({
    code: z.string().trim().regex(/^[a-z][a-z0-9_]{1,40}$/, msg("codeSlug")),
    name_en: requiredText(80),
    name_sw: requiredText(80),
    unit: z.string().trim().max(20, msg("maxLength", { max: 20 })),
    kind: z.enum(["numeric", "text"]),
    report_group: z.enum(["nutrient", "property", "description"]),
    options: z.string().trim().max(600, msg("maxLength", { max: 600 })),
    min_value: optionalNumber,
    max_value: optionalNumber,
    per_acre: z.boolean(),
    ratable: z.boolean(),
    display_order: z
      .string()
      .trim()
      .refine((v) => /^\d{1,4}$/.test(v), msg("wholeNumber")),
    is_active: z.boolean(),
  })
  .refine((d) => d.min_value === "" || d.max_value === "" || Number(d.min_value.replace(",", ".")) < Number(d.max_value.replace(",", ".")), {
    path: ["max_value"],
    message: msg("range"),
  });

export type SoilParameterInput = z.infer<typeof soilParameterSchema>;

// Phase 5: farm activity log (FR-FIN-01, FR-FIN-02) -------------------------
export const ACTIVITY_TYPES = [
  "land_preparation", "planting", "weeding", "fertilizer", "foliar", "spraying", "irrigation", "harvesting", "general_expense", "other",
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
/** Activity types that record an input product and quantity. */
export const INPUT_ACTIVITIES: readonly ActivityType[] = ["fertilizer", "foliar", "spraying", "planting"];
/** Activity types that can be linked to the farm's approved fertilizer plan. */
export const PLAN_ACTIVITIES: readonly ActivityType[] = ["fertilizer", "foliar"];
export const ACTIVITY_UNITS = ["kg", "g", "l", "ml", "bags", "other"] as const;
export type ActivityUnit = (typeof ACTIVITY_UNITS)[number];

export const activitySchema = z
  .object({
    farm_id: z.string().uuid(msg("required")),
    activity_type: z.enum(ACTIVITY_TYPES, msg("required")),
    done_on: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, msg("date"))
      .refine((d) => d <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), msg("notFuture")),
    recommendation_id: z.string(),
    calendar_entry_id: z.string(),
    product: z.string().trim().max(200, msg("maxLength", { max: 200 })),
    quantity: boundedNumber(0, 1_000_000),
    unit: z.string(),
    plot_id: z.string(),
    area_ha: boundedNumber(0.0001, 100_000),
    labour_workers: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d{1,5}$/.test(v) && Number(v) <= 10_000), msg("wholeNumber")),
    labour_days: boundedNumber(0, 10_000),
    notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
    // Harvesting: becomes the harvest record (D-061).
    harvest_quantity: boundedNumber(0.01, 10_000_000),
    harvest_unit: z.string(),
    harvest_weight_per_unit_kg: boundedNumber(0.001, 5000),
    harvest_grade: z.string().trim().max(40, msg("maxLength", { max: 40 })),
    // Cost lines: become the expenses (D-061).
    costs: z
      .array(
        z.object({
          id: z.string(),
          category_code: z.string().min(1, msg("required")),
          description: z.string().trim().max(200, msg("maxLength", { max: 200 })),
          amount_tzs: requiredNumber(1, 10_000_000_000),
        }),
      )
      .max(30),
  })
  .refine((d) => d.quantity === "" || d.unit !== "", { path: ["unit"], message: msg("required") })
  .refine((d) => d.activity_type !== "harvesting" || d.harvest_quantity === "" || (HARVEST_UNITS as readonly string[]).includes(d.harvest_unit), {
    path: ["harvest_unit"],
    message: msg("required"),
  });

export type ActivityInput = z.infer<typeof activitySchema>;

// Irrigation (FR-FIN-03)
export const IRRIGATION_METHODS = ["drip", "sprinkler", "furrow", "flood", "hose", "bucket", "other"] as const;
export type IrrigationMethod = (typeof IRRIGATION_METHODS)[number];
export const WATER_SOURCES = ["borehole", "well", "river", "dam", "rainwater", "piped", "other"] as const;
export type WaterSource = (typeof WATER_SOURCES)[number];
export const IRRIGATION_STATUSES = ["active", "paused", "completed", "cancelled"] as const;
export type IrrigationStatus = (typeof IRRIGATION_STATUSES)[number];
export const DUE_STATES = ["overdue", "today", "upcoming"] as const;
export type DueState = (typeof DUE_STATES)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg("date"));
const notAfterTomorrow = (d: string) => d <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

export const irrigationSchema = z
  .object({
    farm_id: z.string().uuid(msg("required")),
    provider_id: z.string(),
    method: z.enum(IRRIGATION_METHODS, msg("required")),
    water_source: z.string(),
    starts_on: isoDate,
    ends_on: z.union([z.literal(""), isoDate]),
    every_days: requiredNumber(1, 60).refine((v) => v === "" || Number.isInteger(Number(v)), msg("wholeNumber")),
    duration_minutes: boundedNumber(1, 1440).refine((v) => v === "" || Number.isInteger(Number(v)), msg("wholeNumber")),
    volume_litres: boundedNumber(0.1, 10_000_000),
    status: z.enum(IRRIGATION_STATUSES),
    notes: z.string().trim().max(1000, msg("maxLength", { max: 1000 })),
  })
  .refine((d) => d.ends_on === "" || d.ends_on >= d.starts_on, { path: ["ends_on"], message: msg("endAfterStart") });

export type IrrigationInput = z.infer<typeof irrigationSchema>;

export const irrigationRunSchema = z.object({
  done_on: isoDate.refine(notAfterTomorrow, msg("notFuture")),
  duration_minutes: boundedNumber(1, 1440).refine((v) => v === "" || Number.isInteger(Number(v)), msg("wholeNumber")),
  volume_litres: boundedNumber(0.1, 10_000_000),
  notes: z.string().trim().max(500, msg("maxLength", { max: 500 })),
});

export type IrrigationRunInput = z.infer<typeof irrigationRunSchema>;

// Finance (FR-FIN-04, FR-FIN-06). Form values are strings; see RecordFormDialog.
export const EXPENSE_CATEGORIES = ["seed", "fertilizer", "pesticide", "labour", "irrigation", "transport", "equipment", "land", "storage", "other"] as const;
export const HARVEST_UNITS = ["kg", "bags", "tonnes", "crates", "bunches", "pieces", "litres"] as const;
export const PAYMENT_METHODS = ["cash", "mobile_money", "bank", "credit", "other"] as const;
export const LENDER_TYPES = ["bank", "microfinance", "sacco", "vicoba", "input_credit", "government", "family", "other"] as const;
export const LOAN_STATUSES = ["active", "repaid", "defaulted", "written_off"] as const;
export const REPAYMENT_METHODS = ["cash", "mobile_money", "bank", "deduction", "other"] as const;

const pastDate = isoDate.refine(notAfterTomorrow, msg("notFuture"));
const optionalDate = z.union([z.literal(""), isoDate]);
const uuidRequired = z.string().uuid(msg("required"));
const text = (max: number) => z.string().trim().max(max, msg("maxLength", { max }));

export const EXPENSE_UNITS = ["kg", "g", "tonnes", "litres", "ml", "bags", "crates", "pieces", "acres", "ha", "hours", "days", "trips", "person_days", "other"] as const;

export const expenseSchema = z
  .object({
    farmer_id: uuidRequired,
    farm_id: z.string(),
    plot_id: z.string(),
    crop: z.string(),
    season: text(20),
    spent_on: pastDate,
    category_code: z.string().min(1, msg("required")),
    subcategory_id: z.string(),
    item: text(120),
    amount_tzs: requiredNumber(1, 1_000_000_000_000),
    quantity: boundedNumber(0.001, 1_000_000_000),
    quantity_unit: z.string(),
    description: text(200),
    notes: text(1000),
  })
  .refine((d) => d.item === "" || d.item.length >= 2, { path: ["item"], message: msg("minLength", { min: 2 }) })
  .refine((d) => d.item === "" || d.subcategory_id !== "", { path: ["subcategory_id"], message: msg("required") })
  .refine((d) => (d.quantity === "") === (d.quantity_unit === ""), { path: ["quantity_unit"], message: msg("required") });
export type ExpenseInput = z.infer<typeof expenseSchema>;

/** A main category or subcategory of expenses, edited in Settings. */
export const expenseGroupSchema = z.object({
  category_code: z.string(),
  name_en: requiredText(80).refine((v) => v.trim().length >= 2, msg("minLength", { min: 2 })),
  name_sw: requiredText(80).refine((v) => v.trim().length >= 2, msg("minLength", { min: 2 })),
  position: requiredNumber(0, 10_000),
  is_active: z.boolean(),
});
export type ExpenseGroupInput = z.infer<typeof expenseGroupSchema>;

export const HARVEST_GRADES = ["A", "B", "C", "AA", "AB"] as const;
export const SALE_PAYMENT_STATUSES = ["paid", "partial", "unpaid"] as const;
export const SALE_POINTS = ["farm", "market"] as const;
export const SALE_TYPES = ["wholesale", "retail"] as const;
/** Units whose kg is known without a weight per unit. */
export const unitHasKg = (unit: string) => unit === "kg" || unit === "tonnes";

export const harvestSchema = z
  .object({
    farmer_id: uuidRequired,
    farm_id: uuidRequired,
    plot_id: z.string(),
    crop: z.string(),
    variety: text(80),
    season: text(20),
    harvested_on: pastDate,
    quantity: requiredNumber(0.01, 1_000_000_000),
    unit: z.enum(HARVEST_UNITS, msg("required")),
    weight_per_unit_kg: boundedNumber(0.001, 5000),
    grade: text(40),
    notes: text(1000),
  })
  .refine((d) => unitHasKg(d.unit) || d.weight_per_unit_kg !== "", { path: ["weight_per_unit_kg"], message: msg("required") });

export const saleSchema = z
  .object({
    farmer_id: uuidRequired,
    farm_id: z.string(),
    crop: z.string(),
    variety: text(80),
    season: text(20),
    sold_on: pastDate,
    quantity: requiredNumber(0.01, 1_000_000_000),
    unit: z.enum(HARVEST_UNITS, msg("required")),
    weight_per_unit_kg: boundedNumber(0.001, 5000),
    unit_price_tzs: requiredNumber(0, 10_000_000_000),
    buyer: text(120),
    payment_method: z.string(),
    payment_status: z.enum(SALE_PAYMENT_STATUSES),
    amount_paid_tzs: boundedNumber(0, 100_000_000_000),
    sale_point: z.string(),
    market: text(120),
    sale_type: z.string(),
    notes: text(1000),
  })
  .refine((d) => d.payment_status !== "partial" || d.amount_paid_tzs !== "", { path: ["amount_paid_tzs"], message: msg("required") });
export type SaleInput = z.infer<typeof saleSchema>;

export const loanSchema = z
  .object({
    farmer_id: uuidRequired,
    lender_type: z.enum(LENDER_TYPES, msg("required")),
    lender_name: requiredText(120),
    purpose: text(200),
    principal_tzs: requiredNumber(1, 1_000_000_000_000),
    interest_rate_pct: boundedNumber(0, 200),
    issued_on: pastDate,
    due_on: optionalDate,
    status: z.enum(LOAN_STATUSES),
    notes: text(1000),
  })
  .refine((d) => d.due_on === "" || d.due_on >= d.issued_on, { path: ["due_on"], message: msg("endAfterStart") });

export const repaymentSchema = z.object({
  paid_on: pastDate,
  amount_tzs: requiredNumber(1, 1_000_000_000_000),
  method: z.string(),
  reference: text(80),
  notes: text(500),
});
export type RepaymentInput = z.infer<typeof repaymentSchema>;

// Prices and marketplace (FR-FIN-07, FR-FIN-08, FR-FIN-09)
export const PRICE_KINDS = ["fertilizer", "pesticide", "seed", "other"] as const;
export const PACK_UNITS = ["kg", "g", "l", "ml", "pieces"] as const;
export const PRODUCT_CATEGORIES = ["fertilizer", "seed", "pesticide", "equipment", "animal_feed", "other"] as const;
export const DEALER_STATUSES = ["pending", "active", "suspended"] as const;
export const STOCK_STATUSES = ["in_stock", "low_stock", "out_of_stock"] as const;
export const ORDER_STATUSES = ["placed", "accepted", "prepared", "completed", "rejected", "cancelled"] as const;
export const ORDER_PAYMENT_METHODS = ["cash", "mobile_money", "bank", "credit"] as const;
export const ORDER_PAYMENT_STATUSES = ["unpaid", "partial", "paid"] as const;
export const FULFILMENTS = ["pickup", "delivery"] as const;
export const PROVIDER_KINDS = ["bank", "microfinance", "sacco", "insurer", "mobile_money", "government", "other"] as const;
export const PROVIDER_SERVICES = ["loan", "insurance", "savings", "input_credit", "leasing", "other"] as const;
export const LINK_PURPOSES = ["loan", "insurance", "savings", "input_credit", "leasing", "other"] as const;
export const LINK_STATUSES = ["pending", "consented", "declined", "withdrawn", "revoked"] as const;

const optionalEmail = z.string().trim().refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), msg("email"));

export const priceSchema = z
  .object({
    kind: z.enum(PRICE_KINDS, msg("required")),
    name: requiredText(120),
    pack_size: requiredNumber(0.001, 100_000),
    pack_unit: z.enum(PACK_UNITS, msg("required")),
    price_tzs: requiredNumber(0, 1_000_000_000),
    region_id: z.string(),
    effective_from: isoDate,
    effective_to: optionalDate,
    source: text(120),
    notes: text(500),
  })
  .refine((d) => d.effective_to === "" || d.effective_to >= d.effective_from, { path: ["effective_to"], message: msg("endAfterStart") });

export const dealerSchema = z.object({
  business_name: requiredText(120),
  owner_profile_id: z.string(),
  contact_name: text(120),
  phone: optionalPhone,
  email: optionalEmail,
  licence_no: text(60),
  region_id: z.string(),
  district_id: z.string(),
  address: text(200),
  lat: boundedNumber(-12.5, -0.5),
  lng: boundedNumber(29, 41),
  gps_accuracy_m: z.string(),
  location_source: z.enum(["", "gps", "map", "address"]),
  delivers: z.boolean(),
  status: z.enum(DEALER_STATUSES),
  notes: text(1000),
}).refine((d) => (d.lat === "") === (d.lng === ""), { path: ["lng"], message: msg("gpsPair") });

export const dealerProductSchema = z
  .object({
    dealer_id: uuidRequired,
    name: requiredText(120),
    category: z.enum(PRODUCT_CATEGORIES, msg("required")),
    pack_size: boundedNumber(0.001, 100_000),
    pack_unit: z.string(),
    price_tzs: requiredNumber(0, 1_000_000_000),
    stock_status: z.enum(STOCK_STATUSES, msg("required")),
    description: text(1000),
  })
  .refine((d) => (d.pack_size === "") === (d.pack_unit === ""), { path: ["pack_unit"], message: msg("required") });

export const providerSchema = z.object({
  name: requiredText(120),
  kind: z.enum(PROVIDER_KINDS, msg("required")),
  owner_profile_id: z.string(),
  services: z.array(z.string()),
  contact_name: text(120),
  phone: optionalPhone,
  email: optionalEmail,
  website: z.string().trim().refine((v) => v === "" || /^https?:\/\/\S+$/.test(v), msg("url")).pipe(text(200)),
  region_id: z.string(),
  address: text(200),
  description: text(1000),
  status: z.enum(DEALER_STATUSES),
});

// Knowledge, support and news (FR-KNW-01 to 04)
export const KNOWLEDGE_TOPICS = ["soil_fertility", "crop_protection", "irrigation", "post_harvest", "finance", "marketing", "climate", "livestock", "other"] as const;
export const TRAINING_STATUSES = ["planned", "done", "cancelled"] as const;
export const RESOURCE_KINDS = ["article", "video", "photo", "document"] as const;
export const TICKET_CATEGORIES = ["general", "account", "soil", "crop_protection", "marketplace", "finance", "app", "other"] as const;
export const TICKET_PRIORITIES = ["low", "normal", "high"] as const;
export const TICKET_STATUSES = ["open", "in_progress", "resolved"] as const;

const dateTimeLocal = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, msg("date"));

export const trainingSchema = z
  .object({
    title: requiredText(160),
    topic: z.enum(KNOWLEDGE_TOPICS, msg("required")),
    description: text(2000),
    venue: requiredText(160),
    region_id: z.string(),
    district_id: z.string(),
    starts_at: dateTimeLocal,
    ends_at: z.union([z.literal(""), dateTimeLocal]),
    trainer: text(120),
    capacity: boundedNumber(1, 10_000).refine((v) => v === "" || Number.isInteger(Number(v)), msg("wholeNumber")),
    status: z.enum(TRAINING_STATUSES),
  })
  .refine((d) => d.ends_at === "" || d.ends_at >= d.starts_at, { path: ["ends_at"], message: msg("endAfterStart") });

export const learningSchema = z
  .object({
    kind: z.enum(RESOURCE_KINDS, msg("required")),
    category: z.enum(KNOWLEDGE_TOPICS, msg("required")),
    title_en: requiredText(160),
    title_sw: text(160),
    summary_en: text(400),
    summary_sw: text(400),
    body_en: text(20_000),
    body_sw: text(20_000),
    video_url: z.string().trim().refine((v) => v === "" || /^https:\/\/\S+$/.test(v), msg("url")),
    crops: z.array(z.string()),
    published: z.boolean(),
  })
  .refine((d) => d.kind !== "video" || d.video_url !== "", { path: ["video_url"], message: msg("required") });

export const newsSchema = z.object({
  title_en: requiredText(160),
  title_sw: text(160),
  body_en: requiredText(10_000),
  body_sw: text(10_000),
  audience: z.array(z.string()),
  pinned: z.boolean(),
  published: z.boolean(),
  expires_on: optionalDate,
});

export const ticketSchema = z.object({
  subject: requiredText(160),
  body: requiredText(4000),
  category: z.enum(TICKET_CATEGORIES),
  priority: z.enum(TICKET_PRIORITIES),
});
export type TicketInput = z.infer<typeof ticketSchema>;

export const savedReportSchema = z.object({
  name: requiredText(120),
  description: text(500),
  shared: z.boolean(),
});

// Buyer marketplace (Part 6)
export const PRODUCE_UNITS = ["kg", "mt", "bags", "crates"] as const;
export const PRODUCE_GRADES = ["export", "A", "B", "C", "AA", "AB"] as const;
export const PRODUCE_AVAILABILITY = ["ready_now", "scheduled", "future"] as const;
export const PRODUCE_METHODS = ["conventional", "organic", "other"] as const;
export const LISTING_STATUSES = ["draft", "published", "paused", "closed"] as const;
export const INQUIRY_STATUSES = ["pending", "accepted", "declined", "withdrawn"] as const;
export const PRODUCE_ORDER_STATUSES = ["pending", "confirmed", "in_transit", "delivered", "completed", "declined", "cancelled"] as const;
export const REQUEST_STATUSES = ["open", "fulfilled", "closed", "cancelled"] as const;
export const BUYER_TYPES = ["exporter", "local"] as const;
export const REQUEST_UNITS = ["kg", "mt"] as const;

export const listingSchema = z
  .object({
    farmer_id: uuidRequired,
    harvest_id: z.string(),
    crop: z.string().min(1, msg("required")),
    variety: text(80),
    quantity: requiredNumber(0.01, 1_000_000_000),
    unit: z.enum(PRODUCE_UNITS),
    weight_per_unit_kg: boundedNumber(0.01, 5000),
    price_tzs: boundedNumber(0, 10_000_000_000),
    price_negotiable: z.boolean(),
    harvest_date: optionalDate,
    grade: z.string(),
    moisture_pct: boundedNumber(0, 60),
    production_method: z.string(),
    availability: z.enum(PRODUCE_AVAILABILITY),
    available_from: optionalDate,
    status: z.enum(LISTING_STATUSES),
    description: text(1000),
  })
  .refine((d) => d.unit === "kg" || d.unit === "mt" || d.weight_per_unit_kg !== "", { path: ["weight_per_unit_kg"], message: msg("required") })
  .refine((d) => d.price_negotiable || d.price_tzs !== "", { path: ["price_tzs"], message: msg("required") })
  .refine((d) => d.availability !== "ready_now" || d.harvest_id !== "", { path: ["harvest_id"], message: msg("required") })
  .refine((d) => d.availability === "ready_now" || d.available_from !== "", { path: ["available_from"], message: msg("required") });
export type ListingInput = z.infer<typeof listingSchema>;

export const purchaseRequestSchema = z
  .object({
    crop: z.string().min(1, msg("required")),
    variety: text(80),
    quantity: requiredNumber(0.01, 1_000_000_000),
    unit: z.enum(REQUEST_UNITS),
    grade: z.string(),
    max_moisture_pct: boundedNumber(0, 60),
    source_region_ids: z.array(z.string()),
    delivery_location: text(200),
    delivery_from: optionalDate,
    delivery_to: optionalDate,
    price_tzs_per_kg: boundedNumber(0, 10_000_000),
    negotiable: z.boolean(),
    buyer_type: z.string(),
    notes: text(1000),
    status: z.enum(REQUEST_STATUSES),
  })
  .refine((d) => d.negotiable || d.price_tzs_per_kg !== "", { path: ["price_tzs_per_kg"], message: msg("required") })
  .refine((d) => d.delivery_from === "" || d.delivery_to === "" || d.delivery_to >= d.delivery_from, { path: ["delivery_to"], message: msg("endAfterStart") });

export const produceOrderSchema = z.object({
  quantity_kg: requiredNumber(0.01, 1_000_000_000),
  price_tzs_per_kg: requiredNumber(0, 10_000_000),
  delivery_location: text(200),
  delivery_date: optionalDate,
  notes: text(1000),
});
export type ProduceOrderInput = z.infer<typeof produceOrderSchema>;

export const inquirySchema = z.object({
  quantity_kg: boundedNumber(0.01, 1_000_000_000),
  message: requiredText(1000),
});
export type InquiryInput = z.infer<typeof inquirySchema>;

export const buyerProfileSchema = z.object({
  business_name: requiredText(160),
  buyer_type: z.string(),
  contact_person: text(120),
  phone: optionalPhone,
  email: z.union([z.literal(""), emailSchema]),
  region_id: z.string(),
  district_id: z.string(),
  address: text(300),
  tin: text(30),
  crops: z.array(z.string()),
  description: text(1000),
});
export type BuyerProfileInput = z.infer<typeof buyerProfileSchema>;

/** Public "Create a buyer account" form. `website` is a hidden trap field that people leave empty. */
export const registerBuyerSchema = z
  .object({
    full_name: requiredText(120),
    business_name: z.string().trim().min(2, msg("minLength", { min: 2 })).max(160, msg("maxLength", { max: 160 })),
    role_key: z.enum(["buyer", "aggregator", "distributor"]),
    buyer_type: z.enum(["exporter", "local"]),
    phone: phoneSchema,
    email: emailSchema,
    password: passwordSchema,
    confirm: z.string().min(1, msg("required")),
    website: z.string().max(0),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: msg("passwordsMatch") });
export type RegisterBuyerInput = z.infer<typeof registerBuyerSchema>;

/** Staff register a crop aggregator or distributor (D-062). The account starts verified. */
export const staffBuyerSchema = z.object({
  full_name: requiredText(120),
  business_name: z.string().trim().min(2, msg("minLength", { min: 2 })).max(160, msg("maxLength", { max: 160 })),
  role_key: z.enum(["aggregator", "distributor", "buyer"]),
  buyer_type: z.enum(["exporter", "local"]),
  phone: phoneSchema,
  email: emailSchema,
  password: passwordSchema,
  region_id: z.string(),
});
export type StaffBuyerInput = z.infer<typeof staffBuyerSchema>;
