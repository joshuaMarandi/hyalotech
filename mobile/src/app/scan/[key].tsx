import { Image, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { cropLabel, scanTone } from "@/components/labels";
import { Badge, Banner, Card, EmptyState, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { getFarmer, useLocal } from "@/lib/repo";
import { getLibraryEntry, getScan } from "@/lib/repo-soil";
import { colors, radius } from "@/theme";

const LOW_CONFIDENCE = 0.7;

export default function ScanDetail() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { t, tx, locale } = useI18n();
  const scan = useLocal(() => getScan(key), [key]);
  const farmer = useLocal(() => (scan ? getFarmer(scan.farmer_key) : null), [scan?.farmer_key]);
  const reviewed = scan?.status === "confirmed" || scan?.status === "corrected";
  const entry = useLocal(() => getLibraryEntry(scan ? (scan.final_code ?? scan.top_code) : null), [scan?.final_code, scan?.top_code]);

  if (!scan) return <EmptyState icon="bug" title={t("scans.notFound")} />;
  const text = (en: string, sw: string) => (locale === "sw" ? sw || en : en || sw);
  const low = !reviewed && scan.confidence !== null && scan.confidence < LOW_CONFIDENCE;

  let banner: { tone: "info" | "warning" | "success"; title: string; text?: string } | null = null;
  if (scan.pending || scan.status === "pending") banner = { tone: "info", title: t("scans.waitingTitle"), text: t("scans.waitingText") };
  else if (scan.status === "needs_review") banner = { tone: "warning", title: t("scans.reviewTitle"), text: t("scans.reviewText") };
  else if (reviewed) banner = { tone: "success", title: t("scans.reviewedTitle") };

  return (
    <Screen>
      <Stack.Screen options={{ title: scan.scan_code || t("scans.detailTitle") }} />
      {scan.photo_local ? <Image source={{ uri: scan.photo_local }} style={{ width: "100%", height: 240, borderRadius: radius }} accessibilityLabel={t("scans.photo")} /> : null}
      {banner ? <Banner tone={banner.tone} title={banner.title} text={banner.text} /> : null}

      <Card>
        <Row>
          <T variant="title" style={{ flex: 1 }}>
            {entry ? text(entry.name_en, entry.name_sw) : t("scans.noDiagnosis")}
          </T>
          <Badge label={tx(`scans.status.${scan.status}`)} tone={scanTone[scan.status] ?? "neutral"} />
        </Row>
        {entry ? <T color={colors.mutedForeground}>{tx(`scans.kinds.${entry.kind}`)}</T> : null}
        {!reviewed && scan.confidence !== null ? <InfoRow label={t("scans.confidence")} value={`${Math.round(scan.confidence * 100)}%`} /> : null}
        {low ? <T color={colors.warning}>{t("scans.lowConfidence")}</T> : null}
        {scan.review_note ? <InfoRow label={t("scans.agronomistNote")} value={scan.review_note} /> : null}
        <InfoRow label={t("scans.farmer")} value={farmer?.full_name ?? ""} />
        <InfoRow label={t("scans.crop")} value={cropLabel(scan.crop, locale)} />
        <InfoRow label={t("scans.taken")} value={formatDateTime(scan.created_at, locale)} />
      </Card>

      {entry ? (
        <>
          {(["symptoms", "prevention", "control"] as const).map((k) => {
            const body = text(entry[`${k}_en`], entry[`${k}_sw`]);
            return body ? (
              <View key={k}>
                <SectionTitle>{t(`scans.sections.${k}`)}</SectionTitle>
                <Card>
                  <T>{body}</T>
                </Card>
              </View>
            ) : null;
          })}
          <SectionTitle>{t("scans.sections.pesticides")}</SectionTitle>
          {entry.pesticides.length ? (
            entry.pesticides.map((p) => (
              <Card key={p.name}>
                <T variant="label" weight="semibold">
                  {p.name}
                </T>
                <T color={colors.mutedForeground}>{p.active_ingredient}</T>
                {p.rate ? <InfoRow label={t("scans.rate")} value={p.rate} /> : null}
                {p.phi_days !== null ? <InfoRow label={t("scans.phi")} value={t("scans.phiDays", { days: p.phi_days })} /> : null}
              </Card>
            ))
          ) : (
            <T color={colors.mutedForeground}>{t("scans.noPesticides")}</T>
          )}
          <T variant="caption" color={colors.mutedForeground}>
            {t("scans.safety")}
          </T>
        </>
      ) : null}
    </Screen>
  );
}
