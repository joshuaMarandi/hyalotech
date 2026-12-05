import type { Metadata } from "next";
import { LibraryPage } from "@/components/crop-protection/library-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Pest library" };

export default async function Page() {
  await requirePermission("pest_library", "view");
  return <LibraryPage />;
}
