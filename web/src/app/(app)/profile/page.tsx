import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth";
import { DetailsTab } from "@/components/profile/details-tab";
import { SecurityTab } from "@/components/profile/security-tab";
import { PreferencesTab } from "@/components/profile/preferences-tab";
import { SessionsTab } from "@/components/profile/sessions-tab";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser();
  const t = await getTranslations("profile");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <Tabs defaultValue="details" className="gap-4">
        <TabsList>
          <TabsTrigger value="details">{t("tabs.details")}</TabsTrigger>
          <TabsTrigger value="security">{t("tabs.security")}</TabsTrigger>
          <TabsTrigger value="preferences">{t("tabs.preferences")}</TabsTrigger>
          <TabsTrigger value="sessions">{t("tabs.sessions")}</TabsTrigger>
        </TabsList>
        <TabsContent value="details">
          <DetailsTab
            userId={user.id}
            email={user.email ?? ""}
            roleKey={user.role.key}
            regionName={user.regionName}
            avatarUrl={user.avatarUrl}
            defaults={{ full_name: user.profile.full_name, phone: user.profile.phone ?? "" }}
          />
        </TabsContent>
        <TabsContent value="security">
          <SecurityTab />
        </TabsContent>
        <TabsContent value="preferences">
          <PreferencesTab defaults={{ language: user.profile.language, notification_prefs: user.profile.notification_prefs }} />
        </TabsContent>
        <TabsContent value="sessions">
          <SessionsTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
