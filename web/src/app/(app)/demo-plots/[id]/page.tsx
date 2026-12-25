import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoPlotRecord } from "@/components/demo-plots/demo-plot-record";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Demo plot" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: PageProps<"/demo-plots/[id]">) {
  await requirePermission("demo_plots", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <DemoPlotRecord id={id} />;
}
