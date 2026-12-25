import { NewsPage } from "@/components/knowledge/news-page";
import { requirePermission } from "@/lib/auth";

/** "New" opened from inside the app: the form as a dialog over the current page. */
export default async function Modal() {
  await requirePermission("news", "create");
  return <NewsPage mode="dialog" />;
}
