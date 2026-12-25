import type { Metadata } from "next";
import { DashboardView, type Period, type Summary } from "@/components/dashboard/dashboard-view";
import { rangeFromParams } from "@/lib/date-range";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { isBuyerRole } from "@/lib/types";
import { BuyerDashboard } from "@/components/produce/buyer-pages";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  // Buyer accounts get the buyer portal dashboard (Part 6).
  if (isBuyerRole(user.role.key)) return <BuyerDashboard />;
  const range = rangeFromParams(await searchParams, "all");
  const ranged = Boolean(range.from || range.to);
  const supabase = await createClient();
  const perms = user.permissions;
  const showResponses = can(perms, "survey_responses", "view");
  const showAssignments = can(perms, "survey_assignments", "view");

  const [summaryRes, periodRes, queueRes, overdueRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
    ranged ? supabase.rpc("dashboard_period", { p_from: range.from ?? undefined, p_to: range.to ?? undefined }) : null,
    showResponses
      ? supabase
          .from("survey_responses_list")
          .select("id, survey_title, survey_title_sw, farmer_name, region_name, submitted_by_name, submitted_at")
          .eq("validation_status", "pending")
          .is("deleted_at", null)
          .order("submitted_at", { ascending: true })
          .limit(5)
      : null,
    showAssignments
      ? supabase
          .from("survey_assignments_list")
          .select("id, kind, survey_title, survey_title_sw, officer_name, farmer_name, region_name, due_on")
          .eq("overdue", true)
          .order("due_on", { ascending: true })
          .limit(5)
      : null,
  ]);

  return <DashboardView user={user} s={summaryRes.data as Summary | null} queue={queueRes?.data} overdue={overdueRes?.data} period={(periodRes?.data as Period | null) ?? null} />;
}
