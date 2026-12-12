import type { Metadata } from "next";
import { DashboardView, type Summary } from "@/components/dashboard/dashboard-view";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const perms = user.permissions;
  const showResponses = can(perms, "survey_responses", "view");
  const showAssignments = can(perms, "survey_assignments", "view");

  const [summaryRes, queueRes, overdueRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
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

  return <DashboardView user={user} s={summaryRes.data as Summary | null} queue={queueRes?.data} overdue={overdueRes?.data} />;
}
