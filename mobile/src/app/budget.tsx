import { useState } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { cropLabel } from "@/components/labels";
import { Button, Card, Chip, ConfirmModal, InfoRow, Row, Screen, SectionTitle, SelectField, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatTzs } from "@/lib/format";
import { getReference, useLocal } from "@/lib/repo";
import { cropHistory, listBudgets, removeBudget, saveBudget, type Budget } from "@/lib/repo-records";
import { colors } from "@/theme";

const COST_CATEGORIES = ["seed", "fertilizer", "pesticide", "labour", "irrigation", "transport", "equipment", "land", "storage", "other"] as const;
const UNITS = ["bags", "kg", "tonnes", "crates", "bunches", "pieces", "litres"] as const;

const num = (v: string) => {
  const n = Number(v.replace(/[\s,]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const str = (n: number | undefined) => (n ? String(n) : "");
const nextSeason = () => String(new Date().getFullYear() + (new Date().getMonth() >= 8 ? 1 : 0));

/** Next-season forecast and budget for one crop (FR-FIN-05). Kept on this phone only. */
export default function BudgetScreen() {
  const { t, tx, locale } = useI18n();
  const saved = useLocal(listBudgets);
  const crops = (getReference("crops") ?? []).filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const [crop, setCrop] = useState<string | null>(null);
  const [season, setSeason] = useState(nextSeason());
  const [area, setArea] = useState("");
  const [yieldHa, setYieldHa] = useState("");
  const [unit, setUnit] = useState<string>("bags");
  const [price, setPrice] = useState("");
  const [costs, setCosts] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<Budget | null>(null);

  const load = (b: Budget) => {
    setCrop(b.crop);
    setSeason(b.season);
    setArea(str(b.area_ha));
    setYieldHa(str(b.yield_per_ha));
    setUnit(b.unit);
    setPrice(str(b.price_per_unit));
    setCosts(Object.fromEntries(Object.entries(b.costs).map(([k, v]) => [k, str(v)])));
  };

  const pickCrop = (c: string | null) => {
    setCrop(c);
    if (!c) return;
    const existing = saved.find((b) => b.crop === c && b.season === season);
    if (existing) return load(existing);
    // Start from what was spent on this crop in the last 12 months.
    const history = cropHistory(c);
    setCosts(Object.fromEntries(Object.entries(history.costs).map(([k, v]) => [k, String(Math.round(v))])));
  };

  const areaN = num(area);
  const harvest = areaN * num(yieldHa);
  const income = harvest * num(price);
  const totalCost = COST_CATEGORIES.reduce((s, c) => s + num(costs[c] ?? ""), 0);
  const profit = income - totalCost;
  const breakEvenPrice = harvest > 0 ? totalCost / harvest : 0;
  const unitLabel = tx(`records.harvestUnits.${unit}`);

  const save = () => {
    if (!crop) return;
    saveBudget({
      crop,
      season: season.trim() || nextSeason(),
      area_ha: areaN,
      yield_per_ha: num(yieldHa),
      unit,
      price_per_unit: num(price),
      costs: Object.fromEntries(COST_CATEGORIES.map((c) => [c, num(costs[c] ?? "")]).filter(([, v]) => Number(v) > 0)),
    });
  };

  return (
    <Screen footer={<Button icon="check" label={t("budget.save")} onPress={save} disabled={!crop} />}>
      <Stack.Screen options={{ title: t("budget.title") }} />
      <T color={colors.mutedForeground}>{t("budget.intro")}</T>

      {saved.length ? (
        <>
          <SectionTitle>{t("budget.saved")}</SectionTitle>
          {saved.map((b) => (
            <Card key={`${b.crop}:${b.season}`} onPress={() => load(b)}>
              <Row>
                <T variant="label" style={{ flex: 1 }}>
                  {cropLabel(b.crop, locale)}  |  {b.season}
                </T>
                <Button variant="ghost" icon="trash" label={t("budget.remove")} onPress={() => setRemoving(b)} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle>{t("budget.plan")}</SectionTitle>
      <SelectField label={t("records.crop")} required value={crop} options={crops.map((c) => ({ value: c.code, label: locale === "sw" ? c.name_sw : c.name_en }))} onChange={pickCrop} />
      <TextField label={t("budget.season")} value={season} onChangeText={setSeason} hint={t("budget.seasonHint")} />
      <TextField label={t("budget.area")} value={area} onChangeText={setArea} keyboardType="decimal-pad" />
      <View style={{ gap: 8 }}>
        <T variant="label" weight="medium">
          {t("budget.unit")}
        </T>
        <Row style={{ flexWrap: "wrap" }}>
          {UNITS.map((u) => (
            <Chip key={u} label={tx(`records.harvestUnits.${u}`)} selected={unit === u} onPress={() => setUnit(u)} />
          ))}
        </Row>
      </View>
      <TextField label={t("budget.yield", { unit: unitLabel })} value={yieldHa} onChangeText={setYieldHa} keyboardType="decimal-pad" />
      <TextField label={t("budget.price", { unit: unitLabel })} value={price} onChangeText={setPrice} keyboardType="decimal-pad" />

      <SectionTitle>{t("budget.costs")}</SectionTitle>
      <T variant="caption" color={colors.mutedForeground}>
        {t("budget.costsHint")}
      </T>
      {COST_CATEGORIES.map((c) => (
        <TextField key={c} label={tx(`records.categories.${c}`)} value={costs[c] ?? ""} onChangeText={(v) => setCosts((x) => ({ ...x, [c]: v }))} keyboardType="decimal-pad" />
      ))}

      <Card>
        <T variant="title">{t("budget.result")}</T>
        <InfoRow label={t("budget.expectedHarvest")} value={`${Math.round(harvest * 10) / 10} ${unitLabel}`} />
        <InfoRow label={t("budget.expectedIncome")} value={formatTzs(income)} />
        <InfoRow label={t("budget.totalCost")} value={formatTzs(totalCost)} />
        <Row>
          <T style={{ flex: 1 }} color={colors.mutedForeground}>
            {profit < 0 ? t("business.loss") : t("business.profit")}
          </T>
          <T weight="semibold" color={profit < 0 ? colors.destructive : colors.success}>
            {formatTzs(profit)}
          </T>
        </Row>
        {harvest > 0 ? <InfoRow label={t("budget.breakEven", { unit: unitLabel })} value={formatTzs(breakEvenPrice)} /> : null}
      </Card>

      <ConfirmModal
        open={removing !== null}
        title={t("budget.removeTitle")}
        confirmLabel={t("budget.remove")}
        destructive
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) removeBudget(removing.crop, removing.season);
          setRemoving(null);
        }}
      />
    </Screen>
  );
}
