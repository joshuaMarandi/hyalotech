import { localized } from "@/lib/shared/survey-logic";
import { currentVersion, getFarmer, getVersion } from "@/lib/repo";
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
