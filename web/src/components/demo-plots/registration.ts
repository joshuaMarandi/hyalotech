"use client";

import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import type { FieldSpec, FormValues } from "@/components/shared/crud/record-form-dialog";
import type { Translate } from "@/components/shared/crud/crud-page";
import { useCropOptions } from "@/components/finance/shared";
import type { DemoPlotRow } from "@/lib/datasets";
import { list, num, opts, specSchema, str, txt } from "@/lib/demo-plots/options";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";

/** Field officers and agronomists who can be assigned to a demo plot. */
export function useOfficerOptions() {
  return useQuery({
    queryKey: ["demo-officers"],
    queryFn: async () => {
      const { data, error } = await createClient().from("users_list").select("id, full_name, email, role_key").in("role_key", ["field_officer", "agronomist"]).order("full_name");
      if (error) throw error;
      return data.map((u) => ({ value: u.id!, label: u.full_name || u.email || "-" }));
    },
  });
}

/** A. Registration and A1. Demonstration details. */
export function useRegistrationForm() {
  const t = useTranslations() as unknown as Translate;
  const crops = useCropOptions();
  const officers = useOfficerOptions();
  const f = (k: string) => t(`demo.fields.${k}`);
  const fields: FieldSpec[] = [
    { name: "name", type: "text", label: f("name"), required: true, span: "half" },
    { name: "season", type: "text", label: f("season"), span: "third", hint: t("demo.hints.season") },
    { name: "objective", type: "textarea", label: f("objective"), span: "full", rows: 2 },
    { name: "crop", type: "select", label: f("crop"), options: crops, required: true, span: "third" },
    { name: "variety", type: "text", label: f("variety"), span: "third" },
    { name: "products", type: "multi", label: f("products"), options: opts(t, "products"), span: "half" },
    { name: "products_other", type: "text", label: f("productsOther"), span: "half" },
    { name: "site_owner", type: "select", label: f("siteOwner"), options: opts(t, "siteOwner"), required: true, span: "third" },
    { name: "host_farmer_id", type: "farmer", label: f("hostFarmer"), span: "third", hint: t("demo.hints.hostFarmer") },
    { name: "institution_name", type: "text", label: f("institution"), span: "third" },
    { name: "farm_id", type: "farm", farmerField: "host_farmer_id", allowNone: t("demo.noFarm"), label: f("farm"), span: "third" },
    { name: "farm_name", type: "text", label: f("farmName"), span: "third" },
    {
      name: "region_id",
      type: "location",
      label: f("region"),
      depth: "street",
      districtField: "district_id",
      wardField: "ward_id",
      villageField: "village_id",
      wardNameField: "ward",
      villageNameField: "village",
    },
    { name: "district_id", type: "hidden", label: f("district") },
    { name: "ward_id", type: "hidden", label: f("ward") },
    { name: "village_id", type: "hidden", label: f("village") },
    { name: "ward", type: "hidden", label: f("ward") },
    { name: "village", type: "hidden", label: f("village") },
    {
      name: "boundary",
      type: "mapping",
      label: f("mapping"),
      required: true,
      span: "full",
      latField: "lat",
      lngField: "lng",
      areaField: "area_m2",
      accuracyField: "gps_accuracy_m",
      altitudeField: "altitude_m",
      altitudeSourceField: "altitude_source",
      regionField: "region_id",
      districtField: "district_id",
    },
    { name: "lat", type: "hidden", label: f("lat"), required: true },
    { name: "lng", type: "hidden", label: f("lng"), required: true },
    { name: "gps_accuracy_m", type: "hidden", label: "" },
    { name: "altitude_m", type: "hidden", label: f("altitude") },
    { name: "altitude_source", type: "hidden", label: "" },
    { name: "area_m2", type: "hidden", label: f("areaM2"), required: true },
    { name: "directions", type: "textarea", label: f("directions"), span: "full", rows: 2 },
    { name: "consent_type", type: "select", label: f("consent"), options: opts(t, "consent"), required: true, span: "third" },
    { name: "consent_photo", type: "switch", label: f("consentPhoto"), span: "third" },
    { name: "water_source", type: "select", label: f("water"), options: opts(t, "water"), span: "third" },
    { name: "previous_crop", type: "text", label: f("previousCrop"), span: "third" },
    { name: "soil_type", type: "select", label: f("soilType"), options: opts(t, "soilType"), span: "third" },
    { name: "soil_type_other", type: "text", label: f("soilTypeOther"), span: "third" },
    { name: "officer_id", type: "select", label: f("officer"), options: officers.data ?? [], span: "third" },
    { name: "planned_planting_on", type: "date", label: f("plannedPlanting"), span: "third" },
    { name: "planned_harvest_on", type: "date", label: f("plannedHarvest"), span: "third" },
    // A1
    { name: "target_audience", type: "multi", label: f("audience"), options: opts(t, "audience"), span: "full" },
    { name: "expected_visitors", type: "number", integer: true, label: f("visitors"), span: "third" },
    { name: "road_distance_m", type: "number", label: f("roadDistance"), span: "third" },
    { name: "signboard", type: "select", label: f("signboard"), options: [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }], allowNone: "-", span: "third" },
    { name: "signboard_photo", type: "switch", label: f("signboardPhoto"), span: "third" },
    { name: "planned_field_day_on", type: "date", label: f("plannedFieldDay"), span: "third" },
    { name: "partners", type: "multi", label: f("partners"), options: opts(t, "partners"), span: "half" },
    { name: "partner_other", type: "text", label: f("partnerOther"), span: "third" },
    { name: "linked_trial", type: "text", label: f("linkedTrial"), span: "half" },
  ];
  const schema = specSchema(fields, {
    lat: [-90, 90],
    lng: [-180, 180],
    area_m2: [0.01, 1e9],
    altitude_m: [-500, 6000],
    gps_accuracy_m: [0, 100000],
    expected_visitors: [0, 100000],
    road_distance_m: [0, 1e7],
  });

  const toValues = (r: DemoPlotRow | null): FormValues => ({
    name: str(r?.name),
    season: str(r?.season),
    objective: str(r?.objective),
    crop: str(r?.crop),
    variety: str(r?.variety),
    products: r?.products ?? [],
    products_other: str(r?.products_other),
    site_owner: str(r?.site_owner),
    host_farmer_id: str(r?.host_farmer_id),
    institution_name: str(r?.institution_name),
    farm_id: str(r?.farm_id),
    farm_name: str(r?.farm_name),
    region_id: str(r?.region_id),
    district_id: str(r?.district_id),
    ward_id: str(r?.ward_id),
    village_id: str(r?.village_id),
    ward: str(r?.ward),
    village: str(r?.village),
    lat: str(r?.lat),
    lng: str(r?.lng),
    altitude_m: str(r?.altitude_m),
    altitude_source: str(r?.altitude_source),
    gps_accuracy_m: str(r?.gps_accuracy_m),
    boundary: r?.boundary ? JSON.stringify(r.boundary) : "",
    area_m2: str(r?.area_m2),
    directions: str(r?.directions),
    consent_type: str(r?.consent_type),
    consent_photo: Boolean(r?.consent_photo),
    water_source: str(r?.water_source),
    previous_crop: str(r?.previous_crop),
    soil_type: str(r?.soil_type),
    soil_type_other: str(r?.soil_type_other),
    officer_id: str(r?.officer_id),
    planned_planting_on: str(r?.planned_planting_on),
    planned_harvest_on: str(r?.planned_harvest_on),
    target_audience: r?.target_audience ?? [],
    expected_visitors: str(r?.expected_visitors),
    road_distance_m: str(r?.road_distance_m),
    signboard: r?.signboard === true ? "yes" : r?.signboard === false ? "no" : "",
    signboard_photo: Boolean(r?.signboard_photo),
    planned_field_day_on: str(r?.planned_field_day_on),
    partners: r?.partners ?? [],
    partner_other: str(r?.partner_other),
    linked_trial: str(r?.linked_trial),
  });

  const toRow = (v: FormValues) => ({
    name: txt(v.name) ?? "",
    season: txt(v.season),
    objective: txt(v.objective),
    crop: txt(v.crop),
    variety: txt(v.variety),
    products: list(v.products),
    products_other: list(v.products).includes("other") ? txt(v.products_other) : null,
    site_owner: txt(v.site_owner),
    host_farmer_id: txt(v.host_farmer_id),
    institution_name: txt(v.institution_name),
    farm_id: txt(v.farm_id),
    farm_name: txt(v.farm_name),
    region_id: num(v.region_id),
    district_id: num(v.district_id),
    ward_id: num(v.ward_id),
    village_id: num(v.village_id),
    ward: txt(v.ward),
    village: txt(v.village),
    lat: num(v.lat),
    lng: num(v.lng),
    altitude_m: num(v.altitude_m),
    altitude_source: txt(v.altitude_source),
    gps_accuracy_m: num(v.gps_accuracy_m),
    boundary: txt(v.boundary) ? (JSON.parse(String(v.boundary)) as Json) : null,
    area_m2: num(v.area_m2),
    directions: txt(v.directions),
    consent_type: txt(v.consent_type),
    consent_photo: Boolean(v.consent_photo),
    water_source: txt(v.water_source),
    previous_crop: txt(v.previous_crop),
    soil_type: txt(v.soil_type),
    soil_type_other: v.soil_type === "other" ? txt(v.soil_type_other) : null,
    officer_id: txt(v.officer_id),
    planned_planting_on: txt(v.planned_planting_on),
    planned_harvest_on: txt(v.planned_harvest_on),
    target_audience: list(v.target_audience),
    expected_visitors: num(v.expected_visitors),
    road_distance_m: num(v.road_distance_m),
    signboard: v.signboard === "yes" ? true : v.signboard === "no" ? false : null,
    signboard_photo: Boolean(v.signboard_photo),
    planned_field_day_on: txt(v.planned_field_day_on),
    partners: list(v.partners),
    partner_other: list(v.partners).includes("other") ? txt(v.partner_other) : null,
    linked_trial: txt(v.linked_trial),
  });

  return { fields, schema, toValues, toRow };
}
