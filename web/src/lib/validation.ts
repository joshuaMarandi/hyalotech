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
    size_ha: z
      .string()
      .trim()
      .min(1, msg("required"))
      .refine((v) => Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 100000, msg("sizeHa")),
    lat: latSchema.nullable(),
    lng: lngSchema.nullable(),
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
    type: z.enum(["text", "number", "single_choice", "multiple_choice", "date", "gps", "photo", "signature", "yes_no", "rating"]),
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
