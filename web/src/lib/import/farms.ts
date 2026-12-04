import type { TablesInsert } from "@/lib/database.types";
import { norm, type ImportDef, type ImportIssue } from "./types";

type Lookups = {
  farmers: Map<string, string>; // farmer_code -> id
  crops: Map<string, string>;
};

const OWNERSHIP = ["owned", "leased", "family", "communal", "other"] as const;

export const farmsImport: ImportDef<TablesInsert<"farm_plots">, Lookups> = {
  module: "farms",
  sheetName: "Farms",
  columns: [
    { key: "farmer_id", required: true, example: "HF-F-000001", hintKey: "farmerId" },
    { key: "farm_name", required: false, example: "Shamba la juu", hintKey: "farmName" },
    { key: "crop", required: true, example: "maize", hintKey: "crop" },
    { key: "size_ha", required: true, example: "1.5", hintKey: "sizeHa" },
    { key: "latitude", required: false, example: "-7.6801", hintKey: "latitude" },
    { key: "longitude", required: false, example: "36.0312", hintKey: "longitude" },
    { key: "ownership", required: false, example: "owned", hintKey: "ownership" },
  ],

  async load(db, records) {
    const codes = [...new Set(records.map((r) => (r.farmer_id ?? "").trim().toUpperCase()).filter(Boolean))];
    const farmers = new Map<string, string>();
    for (let i = 0; i < codes.length; i += 200) {
      const { data } = await db.from("farmers").select("id, farmer_code").in("farmer_code", codes.slice(i, i + 200)).is("deleted_at", null);
      data?.forEach((f) => farmers.set(f.farmer_code, f.id));
    }
    const { data: crops } = await db.from("crops").select("code, name_en, name_sw").eq("is_active", true);
    const cropMap = new Map<string, string>();
    crops?.forEach((c) => [c.code, c.name_en, c.name_sw].forEach((n) => cropMap.set(norm(n), c.code)));
    return { farmers, crops: cropMap };
  },

  validate(r, row, l) {
    const issues: ImportIssue[] = [];
    const issue = (column: string, key: string, params?: Record<string, string | number>) => issues.push({ row, column, key, params });

    const code = (r.farmer_id ?? "").trim().toUpperCase();
    const farmerId = l.farmers.get(code);
    if (!code) issue("farmer_id", "required");
    else if (!farmerId) issue("farmer_id", "unknownFarmer", { value: code });

    const crop = l.crops.get(norm(r.crop));
    if (!r.crop) issue("crop", "required");
    else if (!crop) issue("crop", "unknownCrop", { value: r.crop });

    const size = Number((r.size_ha ?? "").replace(",", "."));
    if (!r.size_ha) issue("size_ha", "required");
    else if (!Number.isFinite(size) || size <= 0 || size >= 100000) issue("size_ha", "sizeHa");

    const hasLat = Boolean(r.latitude);
    const hasLng = Boolean(r.longitude);
    const lat = Number(r.latitude);
    const lng = Number(r.longitude);
    if (hasLat !== hasLng) issue(hasLat ? "longitude" : "latitude", "gpsPair");
    if (hasLat && (!Number.isFinite(lat) || lat < -12.5 || lat > -0.5)) issue("latitude", "latitude");
    if (hasLng && (!Number.isFinite(lng) || lng < 29 || lng > 41)) issue("longitude", "longitude");

    const ownership = norm(r.ownership) || "owned";
    if (!(OWNERSHIP as readonly string[]).includes(ownership)) issue("ownership", "ownership");

    const name = (r.farm_name ?? "").trim();
    if (name.length > 120) issue("farm_name", "tooLong", { max: 120 });

    if (issues.length) return { issues };
    return {
      issues,
      value: {
        farmer_id: farmerId!,
        name: name || null,
        crop: crop!,
        size_ha: size,
        lat: hasLat ? lat : null,
        lng: hasLng ? lng : null,
        ownership,
      },
    };
  },

  async insert(db, values) {
    const { data, error } = await db.from("farm_plots").insert(values).select("id");
    return { created: data?.length ?? 0, error: error?.message };
  },
};
