import { useState } from "react";
import { View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { cropLabel } from "@/components/labels";
import { Banner, Button, Chip, Row, Screen, SelectField, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { todayIso } from "@/lib/format";
import { getReference, listFarms, useLocal } from "@/lib/repo";
import { saveActivity, saveExpense, saveHarvest, type RecordKind } from "@/lib/repo-records";
import type { ActivityPayload, ExpensePayload, HarvestPayload } from "@/lib/shared/sync-contract";
import { colors } from "@/theme";

const ACTIVITY_TYPES: ActivityPayload["activity_type"][] = ["land_preparation", "planting", "weeding", "fertilizer", "foliar", "spraying", "irrigation", "harvesting", "other"];
const ACTIVITY_UNITS: NonNullable<ActivityPayload["unit"]>[] = ["kg", "bags", "l", "ml", "g", "other"];
const EXPENSE_CATEGORIES: ExpensePayload["category"][] = ["seed", "fertilizer", "pesticide", "labour", "irrigation", "transport", "equipment", "land", "storage", "other"];
const HARVEST_UNITS: HarvestPayload["unit"][] = ["kg", "bags", "tonnes", "crates", "bunches", "pieces", "litres"];

/** Accepts 1,500 or 1500.5; empty is null. */
function toNumber(v: string): number | null | "bad" {
  const clean = v.replace(/[\s,]/g, "");
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : "bad";
}

/** Logs an activity, an expense or a harvest for one of the farmer's farms. Works offline. */
export default function RecordFormScreen() {
  const params = useLocalSearchParams<{ farmer: string; kind: RecordKind }>();
  const kind: RecordKind = params.kind === "expense" || params.kind === "harvest" ? params.kind : "activity";
  const { t, tx, locale } = useI18n();
  const farms = useLocal(() => listFarms(params.farmer), [params.farmer]);
  const [farmKey, setFarmKey] = useState<string | null>(farms.length === 1 ? farms[0].key : null);
  const [type, setType] = useState<string>(kind === "expense" ? "seed" : kind === "harvest" ? "bags" : "weeding");
  const [date, setDate] = useState(todayIso());
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<string | null>(null);
  const [product, setProduct] = useState("");
  const [labour, setLabour] = useState("");
  const [crop, setCrop] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const crops = (getReference("crops") ?? []).filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order);

  const submit = () => {
    const e: Record<string, string> = {};
    if (kind !== "expense" && !farmKey) e.farm = t("records.errors.farm");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) e.date = t("records.errors.date");
    else if (date > todayIso()) e.date = t("records.errors.future");
    const n = toNumber(amount);
    const days = toNumber(labour);
    if (n === "bad") e.amount = t("records.errors.number");
    if (days === "bad") e.labour = t("records.errors.number");
    if (kind === "expense" && (n === null || n === 0)) e.amount = t("records.errors.amount");
    if (kind === "harvest" && (n === null || n === 0)) e.amount = t("records.errors.quantity");
    if (kind === "activity" && typeof n === "number" && !unit) e.unit = t("records.errors.unit");
    setErrors(e);
    if (Object.keys(e).length) return;

    const num = n as number | null;
    const farmCrop = farms.find((f) => f.key === farmKey)?.crop ?? null;
    if (kind === "activity") {
      saveActivity(
        {
          activity_type: type as ActivityPayload["activity_type"],
          done_on: date,
          crop: crop ?? farmCrop,
          product: product.trim() || null,
          quantity: num,
          unit: num === null ? null : (unit as ActivityPayload["unit"]),
          labour_days: days as number | null,
          notes: notes.trim() || null,
        },
        farmKey!,
      );
    } else if (kind === "expense") {
      saveExpense(
        {
          category: type as ExpensePayload["category"],
          amount_tzs: num!,
          spent_on: date,
          crop: crop ?? farmCrop,
          description: text.trim() || null,
          notes: notes.trim() || null,
        },
        { farmerKey: params.farmer, farmKey },
      );
    } else {
      saveHarvest(
        { harvested_on: date, quantity: num!, unit: type as HarvestPayload["unit"], crop: crop ?? farmCrop, grade: text.trim() || null, notes: notes.trim() || null },
        farmKey!,
      );
    }
    router.back();
  };

  const choices = kind === "activity" ? ACTIVITY_TYPES : kind === "expense" ? EXPENSE_CATEGORIES : HARVEST_UNITS;
  const choiceKey = kind === "activity" ? "records.activityTypes" : kind === "expense" ? "records.categories" : "records.harvestUnits";

  return (
    <Screen footer={<Button label={t("records.save")} icon="check" onPress={submit} />}>
      <Stack.Screen options={{ title: tx(`records.titles.${kind}`) }} />
      {farms.length === 0 ? <Banner tone="warning" title={t("records.noFarms")} /> : null}
      <SelectField
        label={t("records.farm")}
        required={kind !== "expense"}
        value={farmKey}
        error={errors.farm}
        hint={kind === "expense" ? t("records.farmOptional") : undefined}
        options={farms.map((f) => ({ value: f.key, label: [f.farm_code || f.name || t("farms.unnamed"), cropLabel(f.crop, locale)].filter(Boolean).join("  |  ") }))}
        onChange={setFarmKey}
      />
      <View style={{ gap: 8 }}>
        <T variant="label" weight="medium">
          {tx(`records.choiceLabel.${kind}`)}
        </T>
        <Row style={{ flexWrap: "wrap" }}>
          {choices.map((c) => (
            <Chip key={c} label={tx(`${choiceKey}.${c}`)} selected={type === c} onPress={() => setType(c)} />
          ))}
        </Row>
      </View>
      <TextField label={t("records.date")} required value={date} onChangeText={setDate} error={errors.date} hint={t("records.dateHint")} keyboardType="numbers-and-punctuation" />
      <TextField
        label={kind === "expense" ? t("records.amount") : kind === "harvest" ? t("records.quantity") : t("records.activityQuantity")}
        required={kind !== "activity"}
        value={amount}
        onChangeText={setAmount}
        error={errors.amount}
        keyboardType="decimal-pad"
      />
      {kind === "activity" ? (
        <>
          <SelectField
            label={t("records.unit")}
            value={unit}
            error={errors.unit}
            options={ACTIVITY_UNITS.map((u) => ({ value: u, label: tx(`records.units.${u}`) }))}
            onChange={setUnit}
          />
          <TextField label={t("records.product")} value={product} onChangeText={setProduct} placeholder={t("records.productPlaceholder")} />
          <TextField label={t("records.labourDays")} value={labour} onChangeText={setLabour} error={errors.labour} keyboardType="decimal-pad" hint={t("records.labourHint")} />
        </>
      ) : (
        <TextField
          label={kind === "expense" ? t("records.description") : t("records.grade")}
          value={text}
          onChangeText={setText}
          placeholder={kind === "expense" ? t("records.descriptionPlaceholder") : undefined}
        />
      )}
      <SelectField
        label={t("records.crop")}
        value={crop}
        hint={t("records.cropHint")}
        options={crops.map((c) => ({ value: c.code, label: locale === "sw" ? c.name_sw : c.name_en }))}
        onChange={setCrop}
      />
      <TextField label={t("records.notes")} value={notes} onChangeText={setNotes} multiline />
      <T variant="caption" color={colors.mutedForeground}>
        {t("records.offlineNote")}
      </T>
    </Screen>
  );
}
