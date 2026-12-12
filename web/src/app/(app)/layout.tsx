import { cookies } from "next/headers";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Topbar } from "@/components/layout/topbar";
import { MaintenanceBanner, MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { SessionProvider } from "@/components/providers/session-provider";
import { requireUser } from "@/lib/auth";
import { getMaintenance } from "@/lib/maintenance";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const maintenance = await getMaintenance();
  if (maintenance.enabled && !maintenance.exempt) return <MaintenanceScreen status={maintenance} />;

  const store = await cookies();
  const defaultOpen = store.get("sidebar_state")?.value !== "false";

  return (
    <SessionProvider value={{ userId: user.id, role: user.role.key, regionId: user.profile.region_id, permissions: user.permissions }}>
    <SidebarProvider defaultOpen={defaultOpen} className="app-backdrop">
      <AppSidebar />
      <SidebarInset className="bg-transparent">
        {maintenance.enabled ? <MaintenanceBanner /> : null}
        <Topbar user={user} />
        <main className="flex-1 p-4 md:p-6">
          <div className="mx-auto w-full max-w-7xl space-y-6">{children}</div>
        </main>
      </SidebarInset>
    </SidebarProvider>
    </SessionProvider>
  );
}
