import { NewsPage } from "@/components/knowledge/news-page";
import { requirePermission } from "@/lib/auth";

/** A direct visit or refresh of the "new" address: the form as a page. */
export default async function Page() {
  await requirePermission("news", "create");
  return <NewsPage mode="page" />;
}
