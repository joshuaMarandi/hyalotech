"use client";

import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { useSession } from "@/components/providers/session-provider";
import { CropsSettings } from "./crops-settings";
import { GeographySettings } from "./geography-settings";
import { LabsSettings } from "./labs-settings";
import { SoilParametersSettings } from "./soil-parameters-settings";
import { SoilReferencesSettings } from "./soil-references-settings";
import { ExpenseCategoriesSettings } from "./expense-categories-settings";
import { MaintenanceSettings } from "./maintenance-settings";
import { LiveWalksSettings } from "./live-walks-settings";
import { ImagerySettingsCard } from "./imagery-settings";
import { IdleSettings } from "./idle-settings";
import { SupportContactsForm } from "./support-contacts-form";

const TABS = ["contacts", "crops", "geography", "labs", "soil", "soil-references", "expenses", "system"];

export function SettingsPage({ initialTab }: { initialTab?: string }) {
  const t = useTranslations();
  // Maintenance mode is a Super Admin switch (RLS enforces it too).
  const isSuperAdmin = useSession().role === "super_admin";
  return (
    <>
      <PageHeader title={t("nav.settings")} description={t("settings.description")} />
      <Tabs defaultValue={initialTab && TABS.includes(initialTab) && (initialTab !== "system" || isSuperAdmin) ? initialTab : "contacts"}>
        <TabsList>
          <TabsTrigger value="contacts">{t("settings.tabs.contacts")}</TabsTrigger>
          <TabsTrigger value="crops">{t("settings.tabs.crops")}</TabsTrigger>
          <TabsTrigger value="geography">{t("settings.tabs.geography")}</TabsTrigger>
          <TabsTrigger value="labs">{t("settings.tabs.labs")}</TabsTrigger>
          <TabsTrigger value="soil">{t("settings.tabs.soil")}</TabsTrigger>
          <TabsTrigger value="soil-references">{t("settings.tabs.soilReferences")}</TabsTrigger>
          <TabsTrigger value="expenses">{t("settings.tabs.expenses")}</TabsTrigger>
          {isSuperAdmin ? <TabsTrigger value="system">{t("settings.tabs.system")}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="contacts" className="pt-4">
          <SupportContactsForm />
        </TabsContent>
        <TabsContent value="crops" className="pt-4">
          <CropsSettings />
        </TabsContent>
        <TabsContent value="geography" className="pt-4">
          <GeographySettings />
        </TabsContent>
        <TabsContent value="labs" className="pt-4">
          <LabsSettings />
        </TabsContent>
        <TabsContent value="soil" className="pt-4">
          <SoilParametersSettings />
        </TabsContent>
        <TabsContent value="soil-references" className="pt-4">
          <SoilReferencesSettings />
        </TabsContent>
        <TabsContent value="expenses" className="pt-4">
          <ExpenseCategoriesSettings />
        </TabsContent>
        {isSuperAdmin ? (
          <TabsContent value="system" className="pt-4">
            <div className="space-y-6">
              <MaintenanceSettings />
              <LiveWalksSettings />
              <IdleSettings />
              <ImagerySettingsCard />
            </div>
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}
