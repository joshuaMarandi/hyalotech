import { MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { getMaintenance } from "@/lib/maintenance";

export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  const maintenance = await getMaintenance();
  if (maintenance.enabled && !maintenance.exempt) return <MaintenanceScreen status={maintenance} />;
  return <div className="light min-h-screen bg-white text-foreground">{children}</div>;
}
