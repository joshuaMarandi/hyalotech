import { View } from "react-native";
import { router } from "expo-router";
import { Icon } from "@/components/icon";
import { cropLabel, sampleTone, scanTone } from "@/components/labels";
import { Badge, Button, Card, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, todayIso } from "@/lib/format";
import { getFarmer, useLocal } from "@/lib/repo";
import { listPlans, listSamples, listScans, upcomingTasks } from "@/lib/repo-soil";
import { useSession } from "@/lib/session";
import { colors } from "@/theme";

/** Soil plans, calendar tasks, pest scans and samples on this phone. */
export default function CropCare() {
  const { t, tx, locale } = useI18n();
  const { can } = useSession();
  const tasks = useLocal(() => upcomingTasks().slice(0, 5), []);
  const plans = useLocal(() => listPlans(), []);
  const scans = useLocal(() => listScans().slice(0, 20), []);
  const samples = useLocal(() => (can("soil_samples", "view") ? listSamples().slice(0, 20) : []), []);
  const today = todayIso();
  const canScan = can("pest_scans", "create");

  return (
    <Screen>
      {canScan ? <Button icon="camera" label={t("scans.new")} onPress={() => router.push("/scan/form")} /> : null}

      <SectionTitle>{t("plans.nextTasks")}</SectionTitle>
      {tasks.length === 0 ? (
        <T color={colors.mutedForeground}>{t("plans.noTasks")}</T>
      ) : (
        tasks.map(({ plan, entry }) => (
          <Card key={entry.id} onPress={() => router.push({ pathname: "/plan/[id]", params: { id: plan.id } })}>
            <Row gap={12}>
              <Icon name="calendar" color={entry.due_on < today ? colors.destructive : colors.primary} />
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="semibold">{formatDate(entry.due_on, locale)}</T>
                <T>{entry.activity}</T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[plan.rec_code, getFarmer(plan.farmer_id)?.full_name].filter(Boolean).join("  |  ")}
                </T>
              </View>
            </Row>
          </Card>
        ))
      )}

      <SectionTitle>{t("plans.title")}</SectionTitle>
      {plans.length === 0 ? (
        <T color={colors.mutedForeground}>{t("plans.empty")}</T>
      ) : (
        plans.map((p) => (
          <Card key={p.id} onPress={() => router.push({ pathname: "/plan/[id]", params: { id: p.id } })}>
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label" weight="semibold">
                  {t("plans.headline", { crop: cropLabel(p.crop, locale) })}
                </T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[p.rec_code, getFarmer(p.farmer_id)?.full_name, t("plans.doneCount", { done: p.calendar.filter((c) => c.done_at).length, total: p.calendar.length })]
                    .filter(Boolean)
                    .join("  |  ")}
                </T>
              </View>
              <Icon name="chevronRight" color={colors.mutedForeground} />
            </Row>
          </Card>
        ))
      )}

      <SectionTitle>{t("scans.title")}</SectionTitle>
      {scans.length === 0 ? (
        <T color={colors.mutedForeground}>{t("scans.empty")}</T>
      ) : (
        scans.map((s) => (
          <Card key={s.client_uuid} onPress={() => router.push({ pathname: "/scan/[key]", params: { key: s.client_uuid } })}>
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label">{s.scan_code || t("farmers.notSynced")}</T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[cropLabel(s.crop, locale), formatDate(s.created_at, locale)].filter(Boolean).join("  |  ")}
                </T>
              </View>
              <Badge label={tx(`scans.status.${s.status}`)} tone={s.pending ? "warning" : (scanTone[s.status] ?? "neutral")} />
            </Row>
          </Card>
        ))
      )}

      {samples.length ? (
        <>
          <SectionTitle>{t("samples.title")}</SectionTitle>
          {samples.map((s) => (
            <Card key={s.key} onPress={() => router.push({ pathname: "/sample/[key]", params: { key: s.key } })}>
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="label">{s.sample_code || t("farmers.notSynced")}</T>
                  <T variant="caption" color={colors.mutedForeground}>
                    {[getFarmer(s.farmer_key)?.full_name, formatDate(s.sampled_on, locale)].filter(Boolean).join("  |  ")}
                  </T>
                </View>
                <Badge label={tx(`samples.status.${s.status}`)} tone={s.pending ? "warning" : (sampleTone[s.status] ?? "neutral")} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
