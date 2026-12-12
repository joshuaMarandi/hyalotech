import type { Metadata } from "next";
import { NewsPage } from "@/components/knowledge/news-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "News" };

export default async function Page() {
  await requirePermission("news", "view");
  return <NewsPage />;
}
