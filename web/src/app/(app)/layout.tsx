import { Suspense } from "react";
import { TzCredit } from "@/components/shared/tz-credit";
import { cookies } from "next/headers";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { OfflineBanner } from "@/components/layout/offline-banner";
import { PageProvider } from "@/components/layout/page-context";
import { Topbar } from "@/components/layout/topbar";
import { MaintenanceBanner, MaintenanceScreen } from "@/components/maintenance/maintenance-screen";
import { PermissionProvider } from "@/components/providers/session-provider";
import { requireUser } from "@/lib/auth";
import { getMaintenance } from "@/lib/maintenance";

/**
 * Shell for every signed-in page. Session, permissions and shell counts are
 * loaded here once (getSessionUser fetches them together) and passed down.
 * `modal` is the parallel slot that shows "New" forms over the current page.
 */
export default async function AppLayout({ children, modal }: LayoutProps<"/"> & { modal?: React.ReactNode }) {
  const [user, maintenance, store] = await Promise.all([requireUser(), getMaintenance(), cookies()]);
  if (maintenance.enabled && !maintenance.exempt) return <MaintenanceScreen status={maintenance} />;
  const defaultOpen = store.get("sidebar_state")?.value !== "false";
  const fieldOfficer = user.role.key === "field_officer";

  return (
    <PermissionProvider
      value={{
        userId: user.id,
        role: user.role.key,
        regionId: user.profile.region_id,
        permissions: user.permissions,
        counts: user.counts,
        name: user.profile.full_name,
        email: user.email ?? "",
        avatarUrl: user.avatarUrl,
      }}
    >
      <PageProvider>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <SidebarProvider defaultOpen={defaultOpen}>
          <AppSidebar />
          <SidebarInset className="min-w-0">
            <Topbar />
            <OfflineBanner />
            {maintenance.enabled ? <MaintenanceBanner /> : null}
            <main className="flex-1 p-4 md:p-6">
              <div className="mx-auto w-full max-w-350 space-y-6">{children}</div>
            </main>
            <footer className={fieldOfficer ? "px-4 pb-24 md:px-6" : "px-4 pb-4 md:px-6"}>
              <TzCredit className="mx-auto w-full max-w-350" />
            </footer>
            <BottomNav />
          </SidebarInset>
        </SidebarProvider>
        {modal}
      </PageProvider>
    </PermissionProvider>
  );
}
