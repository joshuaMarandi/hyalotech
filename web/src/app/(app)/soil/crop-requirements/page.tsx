import type { Metadata } from "next";
import { CropRequirementsPage } from "@/components/soil/crop-requirements-page";
import { requirePermission } from "@/lib/auth";

export const metadata: Metadata = { title: "Crop requirements" };

export default async function Page() {
  await requirePermission("crop_requirements", "view");
  return <CropRequirementsPage />;
}
