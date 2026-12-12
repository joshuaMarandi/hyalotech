import { useState } from "react";
import { Linking, View } from "react-native";
import { router } from "expo-router";
import Constants from "expo-constants";
import { Icon, type IconName } from "@/components/icon";
import { Banner, Button, Card, Chip, ConfirmModal, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { getReference, useLocal } from "@/lib/repo";
import { unsyncedCount, useSession } from "@/lib/session";
import { colors, setThemeMode, themeMode } from "@/theme";

export default function More() {
  const { t, locale, setLocale } = useI18n();
  const { profile, signOut, can } = useSession();
  const support = useLocal(() => getReference("support"));
  const [confirm, setConfirm] = useState<null | "signOut" | "wipe">(null);
  const unsynced = useLocal(unsyncedCount);

  const contact = (icon: IconName, label: string, value: string | undefined, url: string) =>
    value ? (
      <Button key={label} variant="outline" icon={icon} label={`${label}: ${value}`} onPress={() => void Linking.openURL(url)} style={{ justifyContent: "flex-start" }} />
    ) : null;

  return (
    <Screen>
      <Card>
        <Row gap={12}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
            <Icon name="user" color={colors.mutedForeground} />
          </View>
          <View style={{ flex: 1 }}>
            <T variant="label" weight="semibold">
              {profile?.full_name ?? ""}
            </T>
            <T variant="caption" color={colors.mutedForeground}>
              {[profile?.role_name, profile?.region_name].filter(Boolean).join("  |  ")}
            </T>
          </View>
        </Row>
        {profile?.email ? <InfoRow label={t("more.email")} value={profile.email} /> : null}
      </Card>

      <SectionTitle>{t("more.language")}</SectionTitle>
      <Row>
        <Chip label="Kiswahili" selected={locale === "sw"} onPress={() => setLocale("sw")} />
        <Chip label="English" selected={locale === "en"} onPress={() => setLocale("en")} />
      </Row>

      <SectionTitle>{t("more.appearance")}</SectionTitle>
      <Row style={{ flexWrap: "wrap" }}>
        <Chip label={t("more.dark")} selected={themeMode === "dark"} onPress={() => themeMode !== "dark" && void setThemeMode("dark")} />
        <Chip label={t("more.light")} selected={themeMode === "light"} onPress={() => themeMode !== "light" && void setThemeMode("light")} />
      </Row>
      <T variant="caption" color={colors.mutedForeground}>
        {t("more.appearanceNote")}
      </T>

      <SectionTitle>{t("more.knowledge")}</SectionTitle>
      <View style={{ gap: 8 }}>
        {can("agro_dealers", "view") ? (
          <Button variant="outline" icon="sprout" label={t("home.market")} onPress={() => router.push("/market")} style={{ justifyContent: "flex-start" }} />
        ) : null}
        {can("finance", "view") || can("loans", "view") ? (
          <Button variant="outline" icon="clipboard" label={t("home.money")} onPress={() => router.push("/business")} style={{ justifyContent: "flex-start" }} />
        ) : null}
        {can("news", "view") ? (
          <Button variant="outline" icon="message" label={t("news.title")} onPress={() => router.push("/news")} style={{ justifyContent: "flex-start" }} />
        ) : null}
        {can("learning_resources", "view") ? (
          <Button variant="outline" icon="star" label={t("learning.title")} onPress={() => router.push("/learning")} style={{ justifyContent: "flex-start" }} />
        ) : null}
        {can("support_tickets", "create") ? (
          <Button variant="outline" icon="alert" label={t("support.title")} onPress={() => router.push("/support")} style={{ justifyContent: "flex-start" }} />
        ) : null}
      </View>

      <SectionTitle>{t("more.support")}</SectionTitle>
      <View style={{ gap: 8 }}>
        {support ? (
          <>
            {contact("phone", t("more.call"), support.phone, `tel:${support.phone?.replace(/\s/g, "")}`)}
            {contact("message", "WhatsApp", support.whatsapp, `https://wa.me/${support.whatsapp?.replace(/[^0-9]/g, "")}`)}
            {contact("mail", t("more.email"), support.email, `mailto:${support.email}`)}
          </>
        ) : (
          <T color={colors.mutedForeground}>{t("more.supportAfterSync")}</T>
        )}
      </View>

      <SectionTitle>{t("more.account")}</SectionTitle>
      {unsynced > 0 ? <Banner tone="warning" title={t("more.unsyncedTitle", { count: unsynced })} text={t("more.unsyncedText")} /> : null}
      <Button variant="outline" icon="logOut" label={t("more.signOut")} onPress={() => setConfirm("signOut")} />
      <Button variant="ghost" icon="trash" label={t("more.signOutWipe")} onPress={() => setConfirm("wipe")} />

      <T variant="caption" color={colors.mutedForeground} style={{ textAlign: "center" }}>
        {t("more.version", { version: Constants.expoConfig?.version ?? "" })}
      </T>

      <ConfirmModal
        open={confirm === "signOut"}
        title={t("more.signOutTitle")}
        message={t("more.signOutText")}
        confirmLabel={t("more.signOut")}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void signOut();
        }}
      />
      <ConfirmModal
        open={confirm === "wipe"}
        title={t("more.wipeTitle")}
        message={unsynced > 0 ? t("more.wipeUnsynced", { count: unsynced }) : t("more.wipeText")}
        confirmLabel={t("more.signOutWipe")}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void signOut({ wipe: true });
        }}
      />
    </Screen>
  );
}
