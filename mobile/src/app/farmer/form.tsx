import { useState } from "react";
import { Image, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Chip, FieldShell, Row, Screen, SelectField, T, TextField } from "@/components/ui";
import { TzLocationFields } from "@/components/tz-location-fields";
import { useI18n } from "@/i18n";
import { takePhoto } from "@/lib/media";
import { districtsOf, getFarmer, getReference, saveFarmer, villagesOf, wardsOf } from "@/lib/repo";
import { useSession } from "@/lib/session";
import { errorText, farmerFormSchema, type FarmerForm } from "@/lib/validation";
import { colors, radius } from "@/theme";

const toId = (v: string | null) => (v ? Number(v) : null);

export default function FarmerFormScreen() {
  const { key } = useLocalSearchParams<{ key?: string }>();
  const { t, tx, locale } = useI18n();
  const { profile } = useSession();
  const existing = key ? getFarmer(key) : null;
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const { control, handleSubmit, watch, setValue, formState } = useForm<FarmerForm>({
    resolver: zodResolver(farmerFormSchema),
    defaultValues: {
      full_name: existing?.full_name ?? "",
      phone: existing?.phone ?? "",
      gender: (existing?.gender as FarmerForm["gender"]) ?? null,
      birth_year: existing?.birth_year ? String(existing.birth_year) : "",
      region_id: existing?.region_id ?? profile?.region_id ?? null,
      district_id: existing?.district_id ?? null,
      ward_id: existing?.ward_id ?? null,
      village_id: existing?.village_id ?? null,
      location: null,
      village_name: existing?.village_name ?? null,
      crops: existing?.crops ?? [],
      language: existing?.language === "en" ? "en" : "sw",
    },
  });

  const regionId = watch("region_id");
  const districtId = watch("district_id");
  const wardId = watch("ward_id");
  const regions = getReference("regions") ?? [];
  const crops = (getReference("crops") ?? []).filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const opt = (rows: { id: number; name: string }[]) => rows.map((r) => ({ value: String(r.id), label: r.name }));

  const submit = handleSubmit((v) => {
    const village = villagesOf(v.ward_id).find((x) => x.id === v.village_id);
    // A place from the API (or a typed street) carries its own name; the phone's lists are the fallback.
    const villageName = v.location ? v.village_name : (village?.name ?? null);
    const savedKey = saveFarmer(
      {
        full_name: v.full_name.trim(),
        phone: v.phone.trim() || null,
        gender: v.gender,
        birth_year: v.birth_year ? Number(v.birth_year) : null,
        region_id: v.region_id,
        district_id: v.district_id,
        ward_id: v.ward_id,
        village_id: v.village_id,
        ...(v.location ? { location: v.location } : {}),
        crops: v.crops,
        language: v.language,
        village_name: villageName,
      },
      { key: existing?.key, photoUri: photo },
    );
    if (existing) router.back();
    else router.replace({ pathname: "/farmer/[key]", params: { key: savedKey } });
  });

  return (
    <Screen footer={<Button label={existing ? t("common.save") : t("farmers.register")} onPress={() => void submit()} loading={formState.isSubmitting} />}>
      <Stack.Screen options={{ title: existing ? t("farmers.editTitle") : t("farmers.formTitle") }} />
      <T color={colors.mutedForeground}>{t("farmers.offlineNote")}</T>

      <Controller
        control={control}
        name="full_name"
        render={({ field, fieldState }) => (
          <TextField label={t("farmers.fullName")} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errorText(fieldState.error, tx)} autoCapitalize="words" autoComplete="name" required />
        )}
      />
      <Controller
        control={control}
        name="phone"
        render={({ field, fieldState }) => (
          <TextField label={t("farmers.phone")} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errorText(fieldState.error, tx)} keyboardType="phone-pad" autoComplete="tel" placeholder="+255 754 000 111" />
        )}
      />
      <Controller
        control={control}
        name="gender"
        render={({ field }) => (
          <FieldShell label={t("farmers.gender")}>
            <Row>
              {(["female", "male"] as const).map((g) => (
                <Chip key={g} label={tx(`farmers.genders.${g}`)} selected={field.value === g} onPress={() => field.onChange(field.value === g ? null : g)} />
              ))}
            </Row>
          </FieldShell>
        )}
      />
      <Controller
        control={control}
        name="birth_year"
        render={({ field, fieldState }) => (
          <TextField label={t("farmers.birthYear")} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={errorText(fieldState.error, tx)} keyboardType="number-pad" placeholder="1985" />
        )}
      />

      <TzLocationFields
        initial={{
          region_id: existing?.region_id ?? profile?.region_id ?? null,
          district_id: existing?.district_id ?? null,
          ward_id: existing?.ward_id ?? null,
          village_id: existing?.village_id ?? null,
          village_name: existing?.village_name ?? null,
        }}
        errors={{ region_id: errorText(formState.errors.region_id, tx), district_id: errorText(formState.errors.district_id, tx) }}
        onChange={(p) => {
          const opts = { shouldValidate: formState.isSubmitted };
          setValue("region_id", p.region_id, opts);
          setValue("district_id", p.district_id, opts);
          setValue("ward_id", p.ward_id);
          setValue("village_id", p.village_id);
          setValue("location", p.location, opts);
          setValue("village_name", p.village_name);
        }}
        fallback={
          <>
          <Controller
            control={control}
            name="region_id"
            render={({ field, fieldState }) => (
              <SelectField
                label={t("farmers.region")}
                required
                value={field.value ? String(field.value) : null}
                options={opt(regions)}
                onChange={(v) => {
                  field.onChange(toId(v));
                  setValue("district_id", null);
                  setValue("ward_id", null);
                  setValue("village_id", null);
                }}
                error={errorText(fieldState.error, tx)}
              />
            )}
          />
          <Controller
            control={control}
            name="district_id"
            render={({ field, fieldState }) => (
              <SelectField
                label={t("farmers.district")}
                required
                disabled={!regionId}
                value={field.value ? String(field.value) : null}
                options={opt(districtsOf(regionId))}
                onChange={(v) => {
                  field.onChange(toId(v));
                  setValue("ward_id", null);
                  setValue("village_id", null);
                }}
                error={errorText(fieldState.error, tx)}
              />
            )}
          />
          <Controller
            control={control}
            name="ward_id"
            render={({ field }) => (
              <SelectField
                label={t("farmers.ward")}
                disabled={!districtId}
                value={field.value ? String(field.value) : null}
                options={opt(wardsOf(districtId))}
                onChange={(v) => {
                  field.onChange(toId(v));
                  setValue("village_id", null);
                }}
                hint={districtId && wardsOf(districtId).length === 0 ? t("farmers.noWards") : undefined}
              />
            )}
          />
          <Controller
            control={control}
            name="village_id"
            render={({ field }) => (
              <SelectField label={t("farmers.village")} disabled={!wardId} value={field.value ? String(field.value) : null} options={opt(villagesOf(wardId))} onChange={(v) => field.onChange(toId(v))} />
            )}
          />
          </>
        }
      />

      <Controller
        control={control}
        name="crops"
        render={({ field }) => (
          <FieldShell label={t("farmers.crops")}>
            <Row style={{ flexWrap: "wrap" }}>
              {crops.map((c) => {
                const on = field.value.includes(c.code);
                return (
                  <Chip
                    key={c.code}
                    label={locale === "sw" ? c.name_sw : c.name_en}
                    selected={on}
                    onPress={() => field.onChange(on ? field.value.filter((x) => x !== c.code) : [...field.value, c.code])}
                  />
                );
              })}
            </Row>
          </FieldShell>
        )}
      />
      <Controller
        control={control}
        name="language"
        render={({ field }) => (
          <FieldShell label={t("farmers.language")}>
            <Row>
              <Chip label="Kiswahili" selected={field.value === "sw"} onPress={() => field.onChange("sw")} />
              <Chip label="English" selected={field.value === "en"} onPress={() => field.onChange("en")} />
            </Row>
          </FieldShell>
        )}
      />

      <FieldShell label={t("farmers.photo")} error={photoError ?? undefined} hint={t("farmers.photoHint")}>
        {photo || existing?.photo_local ? (
          <Image source={{ uri: photo ?? existing?.photo_local ?? undefined }} style={{ width: 120, height: 120, borderRadius: radius }} accessibilityLabel={t("farmers.photo")} />
        ) : null}
        <View style={{ alignSelf: "flex-start" }}>
          <Button
            variant="outline"
            icon="camera"
            label={photo || existing?.photo_local ? t("question.retakePhoto") : t("question.takePhoto")}
            onPress={async () => {
              setPhotoError(null);
              const r = await takePhoto();
              if ("uri" in r) setPhoto(r.uri);
              else if (r.error === "permission") setPhotoError(t("question.cameraPermission"));
            }}
          />
        </View>
      </FieldShell>
    </Screen>
  );
}
