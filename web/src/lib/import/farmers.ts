import type { TablesInsert } from "@/lib/database.types";
import { norm, type ImportDef, type ImportIssue } from "./types";

type Lookups = {
  regions: Map<string, number>;
  districts: Map<string, number>; // `${regionId}|name`
  wards: Map<string, number>; // `${districtId}|name`
  villages: Map<string, number>; // `${wardId}|name`
  crops: Map<string, string>; // code, English or Swahili name -> code
  existingPhones: Set<string>;
  geo: { regions: string[][]; crops: string[][] };
};

const PHONE = /^\+?[0-9 ]{9,16}$/;
const normPhone = (p: string) => p.replace(/\s+/g, "");

export const farmersImport: ImportDef<TablesInsert<"farmers">, Lookups> = {
  module: "farmers",
  sheetName: "Farmers",
  columns: [
    { key: "full_name", required: true, example: "Neema Mushi", hintKey: "fullName" },
    { key: "phone", required: false, example: "+255754000111", hintKey: "phone" },
    { key: "gender", required: false, example: "female", hintKey: "gender" },
    { key: "birth_year", required: false, example: "1984", hintKey: "birthYear" },
    { key: "region", required: true, example: "Iringa", hintKey: "region" },
    { key: "district", required: true, example: "Kilolo", hintKey: "district" },
    { key: "ward", required: false, example: "Ilula", hintKey: "ward" },
    { key: "village", required: false, example: "Majengo", hintKey: "village" },
    { key: "crops", required: false, example: "maize, beans", hintKey: "crops" },
    { key: "language", required: false, example: "sw", hintKey: "language" },
  ],

  async load(db, records) {
    const [regions, districts, wards, villages, crops] = await Promise.all([
      db.from("regions").select("id, name"),
      db.from("districts").select("id, name, region_id"),
      db.from("wards").select("id, name, district_id"),
      db.from("villages").select("id, name, ward_id"),
      db.from("crops").select("code, name_en, name_sw").eq("is_active", true),
    ]);
    const phones = [...new Set(records.map((r) => normPhone(r.phone ?? "")).filter(Boolean))];
    const existing = new Set<string>();
    for (let i = 0; i < phones.length; i += 200) {
      const { data } = await db.from("farmers").select("phone").in("phone", phones.slice(i, i + 200)).is("deleted_at", null);
      data?.forEach((f) => f.phone && existing.add(normPhone(f.phone)));
    }
    const cropMap = new Map<string, string>();
    crops.data?.forEach((c) => [c.code, c.name_en, c.name_sw].forEach((n) => cropMap.set(norm(n), c.code)));
    return {
      regions: new Map(regions.data?.map((r) => [norm(r.name), r.id])),
      districts: new Map(districts.data?.map((d) => [`${d.region_id}|${norm(d.name)}`, d.id])),
      wards: new Map(wards.data?.map((w) => [`${w.district_id}|${norm(w.name)}`, w.id])),
      villages: new Map(villages.data?.map((v) => [`${v.ward_id}|${norm(v.name)}`, v.id])),
      crops: cropMap,
      existingPhones: existing,
      geo: {
        regions: (regions.data ?? []).map((r) => [r.name]),
        crops: (crops.data ?? []).map((c) => [c.code, c.name_en, c.name_sw]),
      },
    };
  },

  validate(r, row, l) {
    const issues: ImportIssue[] = [];
    const issue = (column: string, key: string, params?: Record<string, string | number>) => issues.push({ row, column, key, params });

    const fullName = (r.full_name ?? "").trim().replace(/\s+/g, " ");
    if (fullName.length < 2) issue("full_name", "required");
    if (fullName.length > 120) issue("full_name", "tooLong", { max: 120 });

    const phone = (r.phone ?? "").trim();
    if (phone && !PHONE.test(phone)) issue("phone", "phone");

    const gender = norm(r.gender);
    const genderValue = gender === "" ? null : ["female", "f", "mwanamke", "ke"].includes(gender) ? "female" : ["male", "m", "mwanaume", "me"].includes(gender) ? "male" : undefined;
    if (genderValue === undefined) issue("gender", "gender");

    const by = r.birth_year ? Number(r.birth_year) : null;
    if (by !== null && (!Number.isInteger(by) || by < 1900 || by > new Date().getFullYear())) issue("birth_year", "birthYear");

    const regionId = l.regions.get(norm(r.region));
    if (!r.region) issue("region", "required");
    else if (!regionId) issue("region", "unknownRegion", { value: r.region });

    const districtId = regionId ? l.districts.get(`${regionId}|${norm(r.district)}`) : undefined;
    if (!r.district) issue("district", "required");
    else if (regionId && !districtId) issue("district", "unknownDistrict", { value: r.district, parent: r.region });

    const wardId = r.ward && districtId ? l.wards.get(`${districtId}|${norm(r.ward)}`) : undefined;
    if (r.ward && districtId && !wardId) issue("ward", "unknownWard", { value: r.ward, parent: r.district });

    const villageId = r.village && wardId ? l.villages.get(`${wardId}|${norm(r.village)}`) : undefined;
    if (r.village && !r.ward) issue("village", "villageNeedsWard");
    if (r.village && wardId && !villageId) issue("village", "unknownVillage", { value: r.village, parent: r.ward });

    const crops: string[] = [];
    for (const c of (r.crops ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
      const code = l.crops.get(norm(c));
      if (code) crops.push(code);
      else issue("crops", "unknownCrop", { value: c });
    }

    const lang = norm(r.language) || "sw";
    if (!["sw", "en", "swahili", "english", "kiswahili"].includes(lang)) issue("language", "language");

    if (issues.length) return { issues };
    return {
      issues,
      value: {
        full_name: fullName,
        phone: phone || null,
        gender: genderValue ?? null,
        birth_year: by,
        region_id: regionId ?? null,
        district_id: districtId ?? null,
        ward_id: wardId ?? null,
        village_id: villageId ?? null,
        crops: [...new Set(crops)],
        language: lang.startsWith("en") ? "en" : "sw",
      },
    };
  },

  async crossCheck(values, l) {
    const issues: ImportIssue[] = [];
    const seen = new Map<string, number>();
    for (const { row, value } of values) {
      if (!value.phone) continue;
      const p = normPhone(value.phone);
      if (l.existingPhones.has(p)) issues.push({ row, column: "phone", key: "duplicateExisting", params: { value: value.phone } });
      const first = seen.get(p);
      if (first) issues.push({ row, column: "phone", key: "duplicateInFile", params: { value: value.phone, other: first } });
      else seen.set(p, row);
    }
    return issues;
  },

  async insert(db, values) {
    const { data, error } = await db.from("farmers").insert(values).select("id");
    return { created: data?.length ?? 0, error: error?.message };
  },

  async templateSheets(db) {
    const [{ data: crops }, { data: geo }] = await Promise.all([
      db.from("crops").select("code, name_en, name_sw").eq("is_active", true).order("sort_order"),
      db.from("villages").select("name, ward:wards(name, district:districts(name, region:regions(name)))").order("name").limit(20000),
    ]);
    type GeoRow = { name: string; ward: { name: string; district: { name: string; region: { name: string } | null } | null } | null };
    const locations = ((geo ?? []) as unknown as GeoRow[])
      .map((v) => [v.ward?.district?.region?.name ?? "", v.ward?.district?.name ?? "", v.ward?.name ?? "", v.name])
      .sort((a, b) => a.join("|").localeCompare(b.join("|")));
    return [
      { name: "Crops", headers: ["code", "English", "Kiswahili"], rows: (crops ?? []).map((c) => [c.code, c.name_en, c.name_sw]) },
      { name: "Locations", headers: ["region", "district", "ward", "village"], rows: locations },
    ];
  },
};
