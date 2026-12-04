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
