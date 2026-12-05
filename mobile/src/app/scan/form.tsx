import { useState } from "react";
import { Image, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { cropLabel } from "@/components/labels";
import { Banner, Button, Card, Screen, SelectField, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { capturePoint } from "@/lib/location";
import { takePhoto } from "@/lib/media";
import { getFarmer, getReference, listFarmers, listFarms, useLocal } from "@/lib/repo";
import { saveScan } from "@/lib/repo-soil";
import { colors, radius } from "@/theme";

/** Photo of an affected crop. The diagnosis arrives after sync. */
export default function ScanFormScreen() {
  const { farmer: farmerParam } = useLocalSearchParams<{ farmer?: string }>();
  const { t, locale } = useI18n();
  const farmers = useLocal(() => listFarmers(), []);
  // A farmer signed in on their own phone has exactly one farmer record.
  const [farmerKey, setFarmerKey] = useState<string | null>(farmerParam ?? (farmers.length === 1 ? farmers[0].key : null));
  const farmer = useLocal(() => (farmerKey ? getFarmer(farmerKey) : null), [farmerKey]);
  const farms = useLocal(() => (farmerKey ? listFarms(farmerKey) : []), [farmerKey]);
  const [farmKey, setFarmKey] = useState<string | null>(null);
  const [crop, setCrop] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const crops = (getReference("crops") ?? []).filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order);

  const shoot = async () => {
    setError(null);
    const r = await takePhoto();
    if ("error" in r) {
      if (r.error === "permission") setError(t("question.cameraPermission"));
      return;
    }
    setPhoto(r.uri);
  };

  const submit = async () => {
    if (!farmerKey) return setError(t("scans.chooseFarmer"));
    if (!photo) return setError(t("scans.photoRequired"));
    setSaving(true);
    const gps = await capturePoint();
    const farmCrop = farms.find((f) => f.key === farmKey)?.crop ?? null;
    const key = saveScan(
      { crop: crop ?? farmCrop, lat: "point" in gps ? gps.point.lat : null, lng: "point" in gps ? gps.point.lng : null, notes: notes.trim() || null },
      { farmerKey, farmKey, photoUri: photo },
    );
    setSaving(false);
    router.replace({ pathname: "/scan/[key]", params: { key } });
  };

  return (
    <Screen footer={<Button label={t("scans.save")} icon="check" onPress={() => void submit()} loading={saving} disabled={!photo} />}>
      <Stack.Screen options={{ title: t("scans.formTitle") }} />
      <Card>
        {photo ? (
          <Image source={{ uri: photo }} style={{ width: "100%", height: 260, borderRadius: radius }} accessibilityLabel={t("scans.photo")} />
        ) : (
          <T color={colors.mutedForeground}>{t("scans.photoHint")}</T>
        )}
        <Button variant={photo ? "outline" : "primary"} icon="camera" label={photo ? t("scans.retake") : t("scans.takePhoto")} onPress={() => void shoot()} />
      </Card>
      {error ? <Banner tone="destructive" title={error} /> : null}
      {farmers.length > 1 || !farmer ? (
        <SelectField
          label={t("scans.farmer")}
          required
          value={farmerKey}
          options={farmers.map((f) => ({ value: f.key, label: `${f.full_name}${f.farmer_code ? `  |  ${f.farmer_code}` : ""}` }))}
          onChange={(v) => {
            setFarmerKey(v);
            setFarmKey(null);
          }}
        />
      ) : null}
      {farms.length ? (
        <SelectField
          label={t("scans.farm")}
          value={farmKey}
          options={farms.map((f) => ({ value: f.key, label: [f.farm_code || f.name || t("farms.unnamed"), cropLabel(f.crop, locale)].filter(Boolean).join("  |  ") }))}
          onChange={setFarmKey}
        />
      ) : null}
      <SelectField
        label={t("scans.crop")}
        value={crop}
        options={crops.map((c) => ({ value: c.code, label: locale === "sw" ? c.name_sw : c.name_en }))}
        onChange={setCrop}
        hint={t("scans.cropHint")}
      />
      <TextField label={t("scans.notes")} value={notes} onChangeText={setNotes} multiline placeholder={t("scans.notesPlaceholder")} />
      <View style={{ height: 8 }} />
    </Screen>
  );
}
