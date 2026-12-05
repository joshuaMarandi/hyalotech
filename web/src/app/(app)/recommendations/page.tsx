import type { Metadata } from "next";
import { RecommendationsPage } from "@/components/recommendations/recommendations-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Recommendations" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function Page({ searchParams }: PageProps<"/recommendations">) {
  await requirePermission("recommendations", "view");
  const sp = await searchParams;
  return <RecommendationsPage initialOpen={one(sp.open)} initialFilters={{ status: one(sp.status), farmer: one(sp.farmer), sample: one(sp.sample) }} />;
}
