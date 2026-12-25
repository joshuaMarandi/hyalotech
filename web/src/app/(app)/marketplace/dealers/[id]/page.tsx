import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DealerRecord } from "@/components/marketplace/dealer-record";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Agro-dealer" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: PageProps<"/marketplace/dealers/[id]">) {
  await requirePermission("agro_dealers", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <DealerRecord id={id} />;
}
