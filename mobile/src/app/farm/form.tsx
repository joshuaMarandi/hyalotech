import { useState } from "react";
import { Image, ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { BoundaryPreview } from "@/components/boundary-preview";
import { Banner, Button, Card, Chip, ConfirmModal, FieldShell, Row, Screen, SectionTitle, SelectField, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatHa } from "@/lib/format";
import { fromPolygon, inTanzania, polygonAreaHa, toPolygon } from "@/lib/geo";
import { capturePoint, useBoundaryWalk, type Point } from "@/lib/location";
import { takePhoto } from "@/lib/media";
import { addFarmPhoto, getFarm, getFarmer, getReference, saveFarm, useLocal } from "@/lib/repo";
import { useSync } from "@/lib/sync-provider";
import { errorText, farmFormSchema, type FarmForm } from "@/lib/validation";
import { colors, radius } from "@/theme";

const OWNERSHIP = ["owned", "leased", "family", "communal", "other"] as const;

export default function FarmFormScreen() {
  const { farmer, key } = useLocalSearchParams<{ farmer: string; key?: string }>();
  const { t, tx, locale } = useI18n();
  const existing = useLocal(() => (key ? getFarm(key) : null), [key]);
  const [initial] = useState(existing);
  const [point, setPoint] = useState<Point | null>(
    initial?.lat != null && initial.lng != null ? { lat: initial.lat, lng: initial.lng, accuracy: null } : null,
  );
  const [pointBusy, setPointBusy] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const { online } = useSync();
  // Server id of the farmer, once synced; shown to the office during a live walk.
  const [farmerId] = useState(() => getFarmer(farmer)?.id || null);
  const walk = useBoundaryWalk(fromPolygon(initial?.boundary), { online, farmerId });
  const [confirmClear, setConfirmClear] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const crops = (getReference("crops") ?? []).filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const { control, handleSubmit, setValue, formState } = useForm<FarmForm>({
    resolver: zodResolver(farmFormSchema),
    defaultValues: {
      name: initial?.name ?? "",
      crop: initial?.crop ?? null,
      size_ha: initial?.size_ha ? String(initial.size_ha) : "",
      ownership: (initial?.ownership as FarmForm["ownership"]) ?? "owned",
    },
  });

  const polygon = toPolygon(walk.points);
  const areaHa = polygonAreaHa(polygon);
  const outside = point ? !inTanzania(point.lat, point.lng) : false;

  const submit = handleSubmit((v) => {
    if (outside) return;
    walk.end();
    const saved = saveFarm(
      {
        name: v.name.trim() || null,
        crop: v.crop,
        size_ha: Number(v.size_ha.replace(",", ".")),
        lat: point?.lat ?? null,
        lng: point?.lng ?? null,
        gps_accuracy_m: point?.accuracy ?? null,
        boundary: polygon,
        ownership: v.ownership,
      },
      { farmerKey: farmer, key: initial?.key },
    );
    if (initial) router.back();
    else router.replace({ pathname: "/farm/form", params: { farmer, key: saved } });
  });

  return (
    <Screen footer={<Button label={initial ? t("common.save") : t("farms.save")} onPress={() => void submit()} loading={formState.isSubmitting} disabled={outside} />}>
      <Stack.Screen options={{ title: initial ? (initial.farm_code || t("farms.editTitle")) : t("farms.formTitle") }} />

      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField label={t("farms.name")} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errorText(fieldState.error, tx)} placeholder={t("farms.namePlaceholder")} />
        )}
      />
      <Controller
        control={control}
        name="crop"
        render={({ field, fieldState }) => (
          <SelectField
            label={t("farms.crop")}
            required
            value={field.value}
            options={crops.map((c) => ({ value: c.code, label: locale === "sw" ? c.name_sw : c.name_en }))}
            onChange={field.onChange}
            error={errorText(fieldState.error, tx)}
          />
        )}
      />
      <Controller
        control={control}
        name="size_ha"
        render={({ field, fieldState }) => (
          <TextField
            label={t("farms.size")}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errorText(fieldState.error, tx)}
            keyboardType="decimal-pad"
            required
            hint={t("farms.sizeHint")}
          />
        )}
      />
      <Controller
        control={control}
        name="ownership"
        render={({ field }) => (
          <FieldShell label={t("farms.ownership")}>
            <Row style={{ flexWrap: "wrap" }}>
              {OWNERSHIP.map((o) => (
                <Chip key={o} label={tx(`farms.ownershipTypes.${o}`)} selected={field.value === o} onPress={() => field.onChange(o)} />
              ))}
            </Row>
          </FieldShell>
        )}
      />

      <SectionTitle>{t("farms.location")}</SectionTitle>
      <Card>
        <T variant="label">{t("farms.gpsPoint")}</T>
        {point ? (
          <T>
            {`${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`}
            {point.accuracy != null ? <T color={colors.mutedForeground}>{`  ${t("question.accuracy", { m: point.accuracy })}`}</T> : null}
          </T>
        ) : (
          <T color={colors.mutedForeground}>{t("farms.gpsHint")}</T>
        )}
        {outside ? <Banner tone="destructive" title={t("farms.outsideTanzania")} /> : null}
        {locError ? <T color={colors.destructive}>{locError}</T> : null}
        <Button
          variant="outline"
          icon="mapPin"
          label={point ? t("question.recaptureGps") : t("question.captureGps")}
          loading={pointBusy}
          onPress={async () => {
            setPointBusy(true);
            setLocError(null);
            const r = await capturePoint();
            setPointBusy(false);
            if ("error" in r) setLocError(t(`location.${r.error}`));
            else setPoint(r.point);
          }}
        />
      </Card>

      <Card>
        <T variant="label">{t("farms.boundary")}</T>
        <T variant="caption" color={colors.mutedForeground}>
          {t("farms.boundaryHint")}
        </T>
        <BoundaryPreview points={walk.points} position={walk.walking ? walk.position : null} walking={walk.walking} />
        <Row style={{ flexWrap: "wrap" }}>
          <T variant="caption" color={colors.mutedForeground}>
            {t("farms.points", { count: walk.points.length })}
          </T>
          {areaHa > 0 ? (
            <T variant="caption" weight="semibold">
              {t("farms.mappedArea", { area: formatHa(areaHa) })}
            </T>
          ) : null}
          {walk.shared ? (
            <T variant="caption" color={colors.mutedForeground}>
              {t("farms.sharedLive")}
            </T>
          ) : null}
          {walk.walking && walk.accuracy != null ? (
            <T variant="caption" color={walk.accuracy > 25 ? colors.warning : colors.mutedForeground}>
              {t("question.accuracy", { m: walk.accuracy })}
            </T>
          ) : null}
        </Row>
        {walk.error ? <T color={colors.destructive}>{t(`location.${walk.error}`)}</T> : null}
        {walk.walking ? (
          <Button variant="secondary" icon="check" label={t("farms.stopWalking")} onPress={walk.stop} />
        ) : (
          <Button variant="secondary" icon="route" label={walk.points.length ? t("farms.continueWalking") : t("farms.startWalking")} onPress={() => void walk.start()} />
        )}
        <Row style={{ flexWrap: "wrap" }}>
          <Button variant="outline" icon="mapPin" label={t("farms.addCorner")} onPress={() => void walk.addCorner()} />
          <Button variant="ghost" icon="undo" label={t("farms.undoPoint")} onPress={walk.undo} disabled={walk.points.length === 0} />
          <Button variant="ghost" icon="trash" label={t("common.clear")} onPress={() => setConfirmClear(true)} disabled={walk.points.length === 0} />
        </Row>
        {areaHa > 0 ? (
          <Button variant="ghost" label={t("farms.useMappedArea")} onPress={() => setValue("size_ha", areaHa.toFixed(2), { shouldValidate: true })} />
        ) : null}
      </Card>

      {initial ? (
        <>
          <SectionTitle>{t("farms.photos")}</SectionTitle>
          <Card>
            {existing?.photos_local?.length ? (
              <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
                {existing.photos_local.map((uri) => (
                  <Image key={uri} source={{ uri }} style={{ width: 120, height: 90, borderRadius: radius }} accessibilityLabel={t("farms.photos")} />
                ))}
              </ScrollView>
            ) : (
              <T color={colors.mutedForeground}>{t("farms.noPhotos")}</T>
            )}
            {photoError ? <T color={colors.destructive}>{photoError}</T> : null}
            <View style={{ alignSelf: "flex-start" }}>
              <Button
                variant="outline"
                icon="camera"
                label={t("farms.addPhoto")}
                onPress={async () => {
                  setPhotoError(null);
                  const r = await takePhoto();
                  if ("error" in r) {
                    if (r.error === "permission") setPhotoError(t("question.cameraPermission"));
                    return;
                  }
                  const gps = await capturePoint();
                  addFarmPhoto(initial.key, r.uri, "point" in gps ? gps.point : null);
                }}
              />
            </View>
          </Card>
        </>
      ) : (
        <T variant="caption" color={colors.mutedForeground}>
          {t("farms.photosAfterSave")}
        </T>
      )}

      <ConfirmModal
        open={confirmClear}
        title={t("farms.clearTitle")}
        message={t("farms.clearText")}
        confirmLabel={t("common.clear")}
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          walk.end();
          walk.reset();
          setConfirmClear(false);
        }}
      />
    </Screen>
  );
}
