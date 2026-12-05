import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Icon } from "@/components/icon";
import { Banner, Button, Card, FieldShell, Row, Screen, SectionTitle, SelectField, T, TextField, s as ui } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatHa, todayIso } from "@/lib/format";
import { inTanzania } from "@/lib/geo";
import { capturePoint, type Point } from "@/lib/location";
import { takePhoto } from "@/lib/media";
import { getFarmer, listFarms, useLocal } from "@/lib/repo";
import { saveSample } from "@/lib/repo-soil";
import { cropLabel } from "@/components/labels";
import { colors, radius } from "@/theme";

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A field officer records a soil sample taken on one of the farmer's farms. */
export default function SampleFormScreen() {
  const { farmer: farmerKey, farm: farmParam } = useLocalSearchParams<{ farmer: string; farm?: string }>();
  const { t, locale } = useI18n();
  const farmer = useLocal(() => getFarmer(farmerKey), [farmerKey]);
  const farms = useLocal(() => (farmer ? listFarms(farmer.key) : []), [farmer?.key]);
  const [farmKey, setFarmKey] = useState<string | null>(farmParam ?? (farms.length === 1 ? farms[0].key : null));
  const [sampledOn, setSampledOn] = useState(todayIso());
  const [depth, setDepth] = useState("20");
  const [notes, setNotes] = useState("");
  const [point, setPoint] = useState<Point | null>(null);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ farm?: string; depth?: string; date?: string; gps?: string }>({});

  if (!farmer) return null;

  const submit = () => {
    const depthCm = depth.trim() ? Number(depth) : null;
    const next: typeof errors = {};
    if (!farmKey) next.farm = t("validation.required");
    if (depthCm !== null && (!Number.isInteger(depthCm) || depthCm < 1 || depthCm > 200)) next.depth = t("samples.depthError");
    if (sampledOn > todayIso()) next.date = t("samples.futureDate");
    if (point && !inTanzania(point.lat, point.lng)) next.gps = t("farms.outsideTanzania");
    setErrors(next);
    if (Object.keys(next).length) return;
    const key = saveSample(
      { sampled_on: sampledOn, depth_cm: depthCm, lat: point?.lat ?? null, lng: point?.lng ?? null, notes: notes.trim() || null },
      { farmKey: farmKey!, photoUri: photo },
    );
    router.replace({ pathname: "/sample/[key]", params: { key } });
  };

  return (
    <Screen footer={<Button label={t("samples.save")} onPress={submit} />}>
      <Stack.Screen options={{ title: t("samples.formTitle") }} />
      <T color={colors.mutedForeground}>{t("samples.formHint", { name: farmer.full_name })}</T>
      <SelectField
        label={t("samples.farm")}
        required
        value={farmKey}
        clearable={false}
        options={farms.map((f) => ({ value: f.key, label: [f.farm_code || f.name || t("farms.unnamed"), cropLabel(f.crop, locale), formatHa(f.size_ha)].filter(Boolean).join("  |  ") }))}
        onChange={setFarmKey}
        error={errors.farm}
        hint={farms.length === 0 ? t("samples.noFarms") : undefined}
      />
      <FieldShell label={t("samples.sampledOn")} required error={errors.date}>
        <Pressable
          onPress={() =>
            DateTimePickerAndroid.open({
              value: new Date(`${sampledOn}T12:00:00`),
              mode: "date",
              maximumDate: new Date(),
              onChange: (event, date) => event.type === "set" && date && setSampledOn(isoDate(date)),
            })
          }
          style={[ui.input, ui.select]}
          accessibilityRole="button"
          accessibilityLabel={t("samples.sampledOn")}
        >
          <Icon name="calendar" size={20} color={colors.mutedForeground} />
          <T>{sampledOn}</T>
        </Pressable>
      </FieldShell>
      <TextField label={t("samples.depth")} value={depth} onChangeText={setDepth} keyboardType="number-pad" error={errors.depth} hint={t("samples.depthHint")} />
      <TextField label={t("samples.notes")} value={notes} onChangeText={setNotes} multiline placeholder={t("samples.notesPlaceholder")} />

      <SectionTitle>{t("samples.site")}</SectionTitle>
      <Card>
        {point ? <T>{`${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`}</T> : <T color={colors.mutedForeground}>{t("samples.gpsHint")}</T>}
        {errors.gps ? <Banner tone="destructive" title={errors.gps} /> : null}
        <Button
          variant="outline"
          icon="mapPin"
          label={point ? t("question.recaptureGps") : t("question.captureGps")}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            const r = await capturePoint();
            setBusy(false);
            if ("error" in r) setErrors((e) => ({ ...e, gps: t(`location.${r.error}`) }));
            else {
              setPoint(r.point);
              setErrors((e) => ({ ...e, gps: undefined }));
            }
          }}
        />
        {photo ? <Image source={{ uri: photo }} style={{ width: "100%", height: 180, borderRadius: radius }} accessibilityLabel={t("samples.photo")} /> : null}
        <Row>
          <Button
            variant="outline"
            icon="camera"
            label={photo ? t("samples.retakePhoto") : t("samples.addPhoto")}
            onPress={async () => {
              const r = await takePhoto();
              if ("uri" in r) setPhoto(r.uri);
            }}
          />
        </Row>
      </Card>
      <View style={{ height: 8 }} />
    </Screen>
  );
}
