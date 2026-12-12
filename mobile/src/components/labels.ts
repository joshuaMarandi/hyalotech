import { localized } from "@/lib/shared/survey-logic";
import { currentVersion, getFarmer, getReference, getVersion } from "@/lib/repo";
import type { PullAssignment } from "@/lib/shared/sync-contract";
import type { Tone } from "./ui";

export const assignmentTone: Record<PullAssignment["status"], Tone> = {
  pending: "neutral",
  in_progress: "info",
  completed: "success",
  cancelled: "destructive",
};

export const responseTone: Record<"pending" | "valid" | "needs_correction", Tone> = {
  pending: "warning",
  valid: "success",
  needs_correction: "destructive",
};

export function surveyTitle(surveyId: string | null, locale: string, versionId?: string | null): string | null {
  if (!surveyId) return null;
  const v = (versionId ? getVersion(versionId) : null) ?? currentVersion(surveyId);
  return v ? localized(v.title, v.title_sw ?? undefined, locale) : null;
}

export function farmerName(farmerId: string | null): string | null {
  return farmerId ? (getFarmer(farmerId)?.full_name ?? null) : null;
}

export const sampleTone: Record<string, Tone> = {
  collected: "neutral",
  dispatched: "info",
  received: "info",
  in_analysis: "info",
  results_uploaded: "warning",
  verified: "warning",
  approved: "success",
};

export const scanTone: Record<string, Tone> = {
  pending: "neutral",
  diagnosed: "info",
  needs_review: "warning",
  confirmed: "success",
  corrected: "success",
};

export function cropLabel(code: string | null | undefined, locale: string): string {
  if (!code) return "";
  const c = (getReference("crops") ?? []).find((x) => x.code === code);
  return c ? (locale === "sw" ? c.name_sw : c.name_en) : code;
}

export const ticketTone: Record<"open" | "in_progress" | "resolved", Tone> = { open: "warning", in_progress: "info", resolved: "success" };

export const orderTone: Record<string, Tone> = {
  placed: "warning",
  accepted: "info",
  prepared: "accent",
  completed: "success",
  rejected: "destructive",
  cancelled: "neutral",
};
