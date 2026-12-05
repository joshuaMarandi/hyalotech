import { Image } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Icon } from "@/components/icon";
import { sampleTone } from "@/components/labels";
import { Badge, Card, EmptyState, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate } from "@/lib/format";
import { getFarm, useLocal } from "@/lib/repo";
import { getSample, listPlans } from "@/lib/repo-soil";
import { colors, radius } from "@/theme";

/** Values shown on the phone report, in lab units. */
const RESULT_ROWS: { key: string; unit: string }[] = [
  { key: "ph", unit: "" },
  { key: "organic_matter_pct", unit: "%" },
  { key: "nitrogen_pct", unit: "%" },
  { key: "phosphorus_mgkg", unit: "mg/kg" },
  { key: "potassium_cmolkg", unit: "cmol/kg" },
  { key: "calcium_cmolkg", unit: "cmol/kg" },
  { key: "magnesium_cmolkg", unit: "cmol/kg" },
  { key: "cec_cmolkg", unit: "cmol/kg" },
  { key: "ec_dsm", unit: "dS/m" },
];

export default function SampleDetail() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { t, tx, locale } = useI18n();
  const sample = useLocal(() => getSample(key), [key]);
  const farm = useLocal(() => (sample ? getFarm(sample.farm_key) : null), [sample?.farm_key]);
  const plans = useLocal(() => (sample?.id ? listPlans().filter((p) => p.sample_id === sample.id) : []), [sample?.id]);

  if (!sample) return <EmptyState icon="flask" title={t("samples.notFound")} />;
  const r = sample.result;

  return (
    <Screen>
      <Stack.Screen options={{ title: sample.sample_code || t("samples.detailTitle") }} />
      <Card>
        <Row>
          <T variant="title" style={{ flex: 1 }}>
            {sample.sample_code || t("farmers.notSynced")}
          </T>
          <Badge label={tx(`samples.status.${sample.status}`)} tone={sample.pending ? "warning" : (sampleTone[sample.status] ?? "neutral")} />
        </Row>
        <InfoRow label={t("samples.farm")} value={farm ? farm.farm_code || farm.name || "" : ""} />
        <InfoRow label={t("samples.sampledOn")} value={formatDate(sample.sampled_on, locale)} />
        <InfoRow label={t("samples.depth")} value={sample.depth_cm ? `${sample.depth_cm} cm` : ""} />
        <InfoRow label={t("samples.lab")} value={sample.lab_name ?? ""} />
        {sample.notes ? <InfoRow label={t("samples.notes")} value={sample.notes} /> : null}
        {sample.photo_local ? (
          <Image source={{ uri: sample.photo_local }} style={{ width: "100%", height: 180, borderRadius: radius }} accessibilityLabel={t("samples.photo")} />
        ) : null}
      </Card>

      <SectionTitle>{t("samples.report")}</SectionTitle>
      {r ? (
        <Card>
          {RESULT_ROWS.filter((row) => r[row.key] !== null && r[row.key] !== undefined).map((row) => (
            <InfoRow key={row.key} label={tx(`samples.params.${row.key}`)} value={`${r[row.key]}${row.unit ? ` ${row.unit}` : ""}`} />
          ))}
          {r.texture ? <InfoRow label={t("samples.texture")} value={String(r.texture).replace(/_/g, " ")} /> : null}
          {r.analysed_on ? <InfoRow label={t("samples.analysedOn")} value={formatDate(String(r.analysed_on), locale)} /> : null}
        </Card>
      ) : (
        <T color={colors.mutedForeground}>{sample.pending ? t("samples.notSyncedYet") : t("samples.waitingResults")}</T>
      )}

      {plans.length ? (
        <>
          <SectionTitle>{t("plans.title")}</SectionTitle>
          {plans.map((p) => (
            <Card key={p.id} onPress={() => router.push({ pathname: "/plan/[id]", params: { id: p.id } })}>
              <Row>
                <T variant="label" style={{ flex: 1 }}>
                  {p.rec_code}
                </T>
                <Icon name="chevronRight" color={colors.mutedForeground} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
