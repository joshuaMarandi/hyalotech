import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ListingDetail } from "@/components/produce/listing-detail";
import { requireBuyerPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Produce listing" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: PageProps<"/market/listings/[id]">) {
  await requireBuyerPage("produce_listings", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <ListingDetail id={id} />;
}
