import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RequestDetail } from "@/components/produce/request-detail";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Purchase request" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: PageProps<"/market/requests/[id]">) {
  await requireBuyerPage("purchase_requests", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <RequestDetail id={id} side="buyer" />;
}
