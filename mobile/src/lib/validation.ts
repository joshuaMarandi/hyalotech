import { z } from "zod";
import type { FieldError } from "react-hook-form";

// Same rules and message format as web/src/lib/validation.ts: messages are
// JSON ({"k":"minLength","v":{"min":2}}) translated by the screen.
type Key = "required" | "minLength" | "maxLength" | "phone" | "birthYear" | "sizeHa" | "email" | "password";
export const msg = (k: Key, v?: Record<string, number | string>) => JSON.stringify(v ? { k, v } : { k });

/** Translates a field error produced by these schemas. */
export function errorText(error: FieldError | undefined, tx: (key: string, params?: Record<string, string | number>) => string): string | undefined {
  if (!error?.message) return undefined;
  try {
    const p = JSON.parse(error.message) as { k: string; v?: Record<string, string | number> };
    return tx(`validation.${p.k}`, p.v);
  } catch {
    return tx("validation.required");
  }
}

const requiredText = (max = 120) => z.string().trim().min(1, msg("required")).max(max, msg("maxLength", { max }));

export const signInSchema = z.object({
  email: z.string().trim().min(1, msg("required")).pipe(z.email(msg("email"))),
  password: z.string().min(1, msg("required")),
});
export type SignInForm = z.infer<typeof signInSchema>;

export const farmerFormSchema = z
  .object({
    full_name: requiredText(120).refine((v) => v.length >= 2, msg("minLength", { min: 2 })),
    phone: z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9 ]{9,16}$/, msg("phone"))]),
    gender: z.enum(["female", "male"]).nullable(),
    birth_year: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= new Date().getFullYear()), msg("birthYear")),
    region_id: z.number().int().positive().nullable(),
    district_id: z.number().int().positive().nullable(),
    ward_id: z.number().int().positive().nullable(),
    village_id: z.number().int().positive().nullable(),
    /** Place picked from the Tanzania Locations API; stands in for ids the phone does not know yet. */
    location: z.object({ url: z.string(), street_name: z.string().nullable().optional() }).nullable(),
    village_name: z.string().nullable(),
    crops: z.array(z.string()),
    language: z.enum(["sw", "en"]),
  })
  .superRefine((v, ctx) => {
    const depth = v.location ? v.location.url.split("/").filter(Boolean).length / 2 : 0;
    if (v.region_id === null && depth < 1) ctx.addIssue({ code: "custom", path: ["region_id"], message: msg("required") });
    if (v.district_id === null && depth < 2) ctx.addIssue({ code: "custom", path: ["district_id"], message: msg("required") });
  });
export type FarmerForm = z.infer<typeof farmerFormSchema>;

export const farmFormSchema = z.object({
  name: z.string().trim().max(120, msg("maxLength", { max: 120 })),
  crop: z.string().nullable().refine((v): boolean => Boolean(v), msg("required")),
  size_ha: z
    .string()
    .trim()
    .min(1, msg("required"))
    .refine((v) => Number.isFinite(Number(v.replace(",", "."))) && Number(v.replace(",", ".")) > 0 && Number(v.replace(",", ".")) < 100000, msg("sizeHa")),
  ownership: z.enum(["owned", "leased", "family", "communal", "other"]),
});
export type FarmForm = z.infer<typeof farmFormSchema>;
