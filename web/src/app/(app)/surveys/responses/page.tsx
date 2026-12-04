import type { Metadata } from "next";
import { ResponsesPage } from "@/components/surveys/responses-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Survey responses" };

const FILTERS = ["survey", "assignment", "farmer", "status"] as const;

export default async function Page({ searchParams }: PageProps<"/surveys/responses">) {
  await requirePermission("survey_responses", "view");
  const params = await searchParams;
  const initialFilters = Object.fromEntries(
    FILTERS.map((k) => [k, typeof params[k] === "string" ? (params[k] as string) : undefined]),
  );
  return <ResponsesPage initialFilters={initialFilters} />;
}
