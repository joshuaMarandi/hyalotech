import { Image, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Icon } from "@/components/icon";
import { responseTone, sampleTone, surveyTitle } from "@/components/labels";
import { Badge, Button, Card, EmptyState, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, formatDateTime, formatHa, formatTzs } from "@/lib/format";
import { getFarmer, getReference, listAssignments, listFarms, listResponses, useLocal } from "@/lib/repo";
import { listRecords, recordTotals } from "@/lib/repo-records";
import { listPlans, listSamples } from "@/lib/repo-soil";
import { useSession } from "@/lib/session";
import { colors, radius } from "@/theme";

export default function FarmerDetail() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { t, tx, locale } = useI18n();
  const { can } = useSession();
  const farmer = useLocal(() => getFarmer(key), [key]);
  const farms = useLocal(() => (farmer ? listFarms(farmer.key) : []), [farmer?.key]);
  // Responses point at the farmer by local key, or by server id before the farmer was on this phone.
  const responses = useLocal(() => {
    if (!farmer) return [];
    const all = [...listResponses({ farmerKey: farmer.key }), ...(farmer.id && farmer.id !== farmer.key ? listResponses({ farmerKey: farmer.id }) : [])];
    return [...new Map(all.map((r) => [r.client_uuid, r])).values()];
  }, [farmer?.key, farmer?.id]);
  const samples = useLocal(() => (farmer ? listSamples({ farmerKey: farmer.key }) : []), [farmer?.key]);
  const plans = useLocal(() => (farmer?.id ? listPlans(farmer.id) : []), [farmer?.id]);
  const records = useLocal(() => (farmer ? listRecords({ farmerKey: farmer.key, limit: 8 }) : []), [farmer?.key]);
  const totals = useLocal(() => (farmer ? recordTotals(farmer.key) : { spent: 0, harvests: 0 }), [farmer?.key]);
  const visits = useLocal(() => (farmer?.id ? listAssignments().filter((a) => a.farmer_id === farmer.id && a.status !== "completed") : []), [farmer?.id]);

  if (!farmer) return <EmptyState icon="users" title={t("farmers.notFound")} />;

  const crops = getReference("crops") ?? [];
  const cropName = (code: string) => {
    const c = crops.find((x) => x.code === code);
    return c ? (locale === "sw" ? c.name_sw : c.name_en) : code;
  };
  const region = (getReference("regions") ?? []).find((r) => r.id === farmer.region_id)?.name;
  const district = (getReference("districts") ?? []).find((d) => d.id === farmer.district_id)?.name;
  const canEdit = can("farmers", "edit");
  const canAddFarm = can("farms", "create");

  return (
    <Screen>
      <Stack.Screen options={{ title: farmer.full_name }} />
      <Card>
        <Row style={{ alignItems: "flex-start" }} gap={12}>
          {farmer.photo_local ? (
            <Image source={{ uri: farmer.photo_local }} style={{ width: 72, height: 72, borderRadius: radius }} accessibilityLabel={farmer.full_name} />
          ) : (
            <View style={{ width: 72, height: 72, borderRadius: radius, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center" }}>
              <Icon name="user" size={32} color={colors.mutedForeground} />
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <T variant="title">{farmer.full_name}</T>
            <T color={colors.mutedForeground}>{farmer.farmer_code || t("farmers.notSynced")}</T>
            {farmer.pending ? <Badge label={t("sync.waitingShort")} tone="warning" /> : null}
          </View>
        </Row>
        <InfoRow label={t("farmers.phone")} value={farmer.phone ?? ""} />
        <InfoRow label={t("farmers.gender")} value={farmer.gender ? tx(`farmers.genders.${farmer.gender}`) : ""} />
        <InfoRow label={t("farmers.birthYear")} value={farmer.birth_year ?? ""} />
        <InfoRow label={t("farmers.location")} value={[farmer.village_name, district, region].filter(Boolean).join(", ")} />
        <InfoRow label={t("farmers.crops")} value={farmer.crops.map(cropName).join(", ")} />
        {canEdit ? (
          <Button variant="outline" icon="pencil" label={t("common.edit")} onPress={() => router.push({ pathname: "/farmer/form", params: { key: farmer.key } })} />
        ) : null}
      </Card>

      {visits.length ? (
        <>
          <SectionTitle>{t("farmers.openAssignments")}</SectionTitle>
          {visits.map((a) => (
            <Card key={a.id} onPress={() => router.push({ pathname: "/assignment/[id]", params: { id: a.id } })}>
              <Row>
                <T style={{ flex: 1 }} variant="label">
                  {a.kind === "visit" ? t("assignments.visit") : (surveyTitle(a.survey_id, locale) ?? "")}
                </T>
                <Icon name="chevronRight" color={colors.mutedForeground} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle
        action={
          canAddFarm ? (
            <Button variant="ghost" icon="plus" label={t("farms.add")} onPress={() => router.push({ pathname: "/farm/form", params: { farmer: farmer.key } })} />
          ) : undefined
        }
      >
        {t("farms.title")}
      </SectionTitle>
      {farms.length === 0 ? (
        <T color={colors.mutedForeground}>{t("farms.empty")}</T>
      ) : (
        farms.map((f) => (
          <Card key={f.key} onPress={() => router.push({ pathname: "/farm/form", params: { farmer: farmer.key, key: f.key } })}>
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label" weight="semibold">
                  {f.name || (f.crop ? cropName(f.crop) : t("farms.unnamed"))}
                </T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[f.farm_code || t("farmers.notSynced"), formatHa(f.size_ha), f.boundary ? t("farms.mapped") : t("farms.notMapped")].join("  |  ")}
                </T>
              </View>
              {f.pending ? <Icon name="clock" size={18} color={colors.warning} /> : null}
              <Icon name="chevronRight" color={colors.mutedForeground} />
            </Row>
          </Card>
        ))
      )}

      {plans.length ? (
        <>
          <SectionTitle>{t("plans.title")}</SectionTitle>
          {plans.map((p) => (
            <Card key={p.id} onPress={() => router.push({ pathname: "/plan/[id]", params: { id: p.id } })}>
              <Row>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="label">{t("plans.headline", { crop: cropName(p.crop) })}</T>
                  <T variant="caption" color={colors.mutedForeground}>
                    {p.rec_code}
                  </T>
                </View>
                <Icon name="chevronRight" color={colors.mutedForeground} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {can("soil_samples", "view") ? (
        <>
          <SectionTitle
            action={
              can("soil_samples", "create") && farms.length ? (
                <Button variant="ghost" icon="plus" label={t("samples.add")} onPress={() => router.push({ pathname: "/sample/form", params: { farmer: farmer.key } })} />
              ) : undefined
            }
          >
            {t("samples.title")}
          </SectionTitle>
          {samples.length === 0 ? (
            <T color={colors.mutedForeground}>{t("samples.empty")}</T>
          ) : (
            samples.map((sm) => (
              <Card key={sm.key} onPress={() => router.push({ pathname: "/sample/[key]", params: { key: sm.key } })}>
                <Row>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="label">{sm.sample_code || t("farmers.notSynced")}</T>
                    <T variant="caption" color={colors.mutedForeground}>
                      {sm.sampled_on}
                    </T>
                  </View>
                  <Badge label={tx(`samples.status.${sm.status}`)} tone={sm.pending ? "warning" : (sampleTone[sm.status] ?? "neutral")} />
                </Row>
              </Card>
            ))
          )}
        </>
      ) : null}

      {can("farm_activities", "view") || can("expenses", "view") || can("harvests", "view") ? (
        <>
          <SectionTitle>{t("records.title")}</SectionTitle>
          {farms.length ? (
            <Row style={{ flexWrap: "wrap" }}>
              {can("farm_activities", "create") ? (
                <Button variant="outline" icon="plus" label={t("records.addActivity")} onPress={() => router.push({ pathname: "/record/form", params: { farmer: farmer.key, kind: "activity" } })} />
              ) : null}
              {can("expenses", "create") ? (
                <Button variant="outline" icon="plus" label={t("records.addExpense")} onPress={() => router.push({ pathname: "/record/form", params: { farmer: farmer.key, kind: "expense" } })} />
              ) : null}
              {can("harvests", "create") ? (
                <Button variant="outline" icon="plus" label={t("records.addHarvest")} onPress={() => router.push({ pathname: "/record/form", params: { farmer: farmer.key, kind: "harvest" } })} />
              ) : null}
            </Row>
          ) : null}
          {totals.spent > 0 || totals.harvests > 0 ? (
            <T variant="caption" color={colors.mutedForeground}>
              {t("records.totals", { spent: formatTzs(totals.spent, locale), harvests: totals.harvests })}
            </T>
          ) : null}
          {records.length === 0 ? (
            <T color={colors.mutedForeground}>{t("records.empty")}</T>
          ) : (
            records.map((r) => (
              <Card key={r.key}>
                <Row>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="label">
                      {r.kind === "activity"
                        ? tx(`records.activityTypes.${r.activity_type}`)
                        : r.kind === "expense"
                          ? `${tx(`records.categories.${r.category}`)}: ${formatTzs(r.amount_tzs ?? 0, locale)}`
                          : t("records.harvestLine", { quantity: r.quantity ?? 0, unit: tx(`records.harvestUnits.${r.unit}`) })}
                    </T>
                    <T variant="caption" color={colors.mutedForeground}>
                      {[tx(`records.kinds.${r.kind}`), formatDate(r.on_date, locale), r.product].filter(Boolean).join("  |  ")}
                    </T>
                  </View>
                  {r.pending ? <Icon name="clock" size={18} color={colors.warning} /> : null}
                </Row>
              </Card>
            ))
          )}
        </>
      ) : null}

      {can("pest_scans", "create") ? (
        <Button variant="outline" icon="camera" label={t("scans.new")} onPress={() => router.push({ pathname: "/scan/form", params: { farmer: farmer.key } })} />
      ) : null}

      <SectionTitle>{t("farmers.responses")}</SectionTitle>
      {responses.length === 0 ? (
        <T color={colors.mutedForeground}>{t("farmers.noResponses")}</T>
      ) : (
        responses.map((r) => (
          <Card
            key={r.client_uuid}
            onPress={r.validation_status === "valid" ? undefined : () => router.push({ pathname: "/survey/fill", params: { response: r.client_uuid } })}
          >
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label">{surveyTitle(r.survey_id, locale, r.version_id) ?? ""}</T>
                <T variant="caption" color={colors.mutedForeground}>
                  {formatDateTime(r.submitted_at, locale)}
                </T>
              </View>
              <Badge label={tx(`responses.status.${r.validation_status}`)} tone={responseTone[r.validation_status]} />
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}
