import type { Metadata } from "next";
import { ScansPage } from "@/components/crop-protection/scans-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Pest scans" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function Page({ searchParams }: PageProps<"/crop-protection/scans">) {
  await requirePermission("pest_scans", "view");
  const sp = await searchParams;
  return <ScansPage initialFilters={{ status: one(sp.status), farmer: one(sp.farmer) }} />;
}
