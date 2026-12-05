"use client";

import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { CropsSettings } from "./crops-settings";
import { GeographySettings } from "./geography-settings";
import { LabsSettings } from "./labs-settings";
import { SupportContactsForm } from "./support-contacts-form";

export function SettingsPage() {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t("nav.settings")} description={t("settings.description")} />
      <Tabs defaultValue="contacts">
        <TabsList>
          <TabsTrigger value="contacts">{t("settings.tabs.contacts")}</TabsTrigger>
          <TabsTrigger value="crops">{t("settings.tabs.crops")}</TabsTrigger>
          <TabsTrigger value="geography">{t("settings.tabs.geography")}</TabsTrigger>
          <TabsTrigger value="labs">{t("settings.tabs.labs")}</TabsTrigger>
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
      </Tabs>
    </>
  );
}
