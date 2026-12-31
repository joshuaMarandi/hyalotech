// GENERATED from web/src/lib/sync/contract.ts by scripts/sync-shared.mjs. Do not edit here.
/**
 * Sync contract between the Android app and /api/v1/sync.
 *
 * No imports on purpose: copied verbatim to mobile/src/lib/sync-contract.ts
 * by scripts/sync-shared.mjs; the rule check fails if the copies differ.
 *
 * Push: the app sends its outbox in order. Records created offline carry a
 * client_uuid; the server keeps it as an idempotency key, so a repeated push
 * returns the existing record ("duplicate") instead of creating a second one.
 * A record may point at a parent created in the same or an earlier push by
 * the parent's client_uuid (farmer_client_uuid, farm_client_uuid).
 *
 * Edits are last-write-wins. When the server copy changed after the version
 * the phone edited (base_updated_at), the edit is still applied and the item
 * comes back as "conflict" so the app can tell the user; it is logged in
 * sync_events. Items the server refuses come back as "rejected" with a code
 * and stay in the app's conflict list until fixed or discarded.
 */

export const SYNC_PROTOCOL_VERSION = 1;
export const MAX_PUSH_ITEMS = 200;
/** Pulls overlap by this much so rows committed late are never missed. */
export const PULL_OVERLAP_MS = 5 * 60_000;

export type Ref = { id?: string; client_uuid?: string };

export type FarmerPayload = {
  full_name: string;
  phone?: string | null;
  gender?: "female" | "male" | null;
  birth_year?: number | null;
  region_id?: number | null;
  district_id?: number | null;
  ward_id?: number | null;
  village_id?: number | null;
  /** The place picked from the Tanzania Locations API (deepest url, or a ward url plus a typed street); the server fills the ids. */
  location?: { url: string; street_name?: string | null } | null;
  crops?: string[];
  language?: "sw" | "en";
  /** true when the phone has a photo to upload after this item */
  has_photo?: boolean;
};

export type FarmPayload = {
  farmer?: Ref;
  name?: string | null;
  crop?: string | null;
  size_ha: number;
  lat?: number | null;
  lng?: number | null;
  gps_accuracy_m?: number | null;
  boundary?: { type: "Polygon"; coordinates: number[][][] } | null;
  ownership?: "owned" | "leased" | "family" | "communal" | "other";
  ownership_notes?: string | null;
};

export type FarmPhotoPayload = {
  farm: Ref;
  caption?: string | null;
  lat?: number | null;
  lng?: number | null;
  taken_at?: string | null;
};

/** A supporting document or photo; the file is uploaded to survey-attachments at `path`. */
export type ResponseAttachment = {
  /** <response client_uuid>/<file name> */
  path: string;
  name: string;
  mime?: string | null;
  size?: number | null;
  caption?: string | null;
};

export type ResponsePayload = {
  version_id: string;
  assignment_id?: string | null;
  farmer?: Ref | null;
  farm?: Ref | null;
  answers: Record<string, unknown>;
  lat?: number | null;
  lng?: number | null;
  gps_accuracy_m?: number | null;
  started_at?: string | null;
  submitted_at?: string | null;
  attachments?: ResponseAttachment[];
};

export type SoilSamplePayload = {
  farm: Ref;
  /** YYYY-MM-DD */
  sampled_on: string;
  depth_cm?: number | null;
  lat?: number | null;
  lng?: number | null;
  notes?: string | null;
  has_photo?: boolean;
};

export type PestScanPayload = {
  farmer: Ref;
  farm?: Ref | null;
  crop?: string | null;
  lat?: number | null;
  lng?: number | null;
  notes?: string | null;
  /** Scans need a photo; the app uploads it after the push, then asks for a diagnosis */
  has_photo: boolean;
};

export type ActivityPayload = {
  farm: Ref;
  activity_type: "land_preparation" | "planting" | "weeding" | "fertilizer" | "foliar" | "spraying" | "irrigation" | "harvesting" | "other";
  /** YYYY-MM-DD */
  done_on: string;
  crop?: string | null;
  recommendation_id?: string | null;
  /** Logging against a plan task marks the task done */
  calendar_entry_id?: string | null;
  product?: string | null;
  quantity?: number | null;
  unit?: "kg" | "g" | "l" | "ml" | "bags" | "other" | null;
  area_ha?: number | null;
  labour_days?: number | null;
  notes?: string | null;
};

export type ExpensePayload = {
  /** The farmer is taken from the farm when there is one */
  farmer?: Ref | null;
  farm?: Ref | null;
  category: "seed" | "fertilizer" | "pesticide" | "labour" | "irrigation" | "transport" | "equipment" | "land" | "storage" | "other";
  amount_tzs: number;
  /** YYYY-MM-DD */
  spent_on: string;
  crop?: string | null;
  season?: string | null;
  description?: string | null;
  notes?: string | null;
};

export type HarvestPayload = {
  farm: Ref;
  /** YYYY-MM-DD */
  harvested_on: string;
  quantity: number;
  unit: "kg" | "bags" | "tonnes" | "crates" | "bunches" | "pieces" | "litres";
  crop?: string | null;
  season?: string | null;
  grade?: string | null;
  notes?: string | null;
};

type Base = {
  /** Unique per outbox entry; echoed back in the result */
  item_id: string;
  client_ts: string;
};

export type PushItem =
  | (Base & { table: "farmers"; op: "insert"; client_uuid: string; payload: FarmerPayload })
  | (Base & { table: "farmers"; op: "update"; target: Ref; base_updated_at?: string | null; payload: Partial<FarmerPayload> })
  | (Base & { table: "farm_plots"; op: "insert"; client_uuid: string; payload: FarmPayload })
  | (Base & { table: "farm_plots"; op: "update"; target: Ref; base_updated_at?: string | null; payload: Partial<FarmPayload> })
  | (Base & { table: "farm_photos"; op: "insert"; client_uuid: string; payload: FarmPhotoPayload })
  | (Base & { table: "survey_responses"; op: "insert"; client_uuid: string; payload: ResponsePayload })
  | (Base & { table: "survey_responses"; op: "update"; target: Ref; base_updated_at?: string | null; payload: Pick<ResponsePayload, "answers"> & Partial<ResponsePayload> })
  | (Base & { table: "survey_assignments"; op: "status"; target: { id: string }; status: "in_progress" | "completed" })
  | (Base & { table: "soil_samples"; op: "insert"; client_uuid: string; payload: SoilSamplePayload })
  | (Base & { table: "pest_scans"; op: "insert"; client_uuid: string; payload: PestScanPayload })
  | (Base & { table: "application_calendar"; op: "done"; target: { id: string }; done: boolean; done_at?: string | null })
  | (Base & { table: "farm_activities"; op: "insert"; client_uuid: string; payload: ActivityPayload })
  | (Base & { table: "farm_expenses"; op: "insert"; client_uuid: string; payload: ExpensePayload })
  | (Base & { table: "harvests"; op: "insert"; client_uuid: string; payload: HarvestPayload });

export type PushTable = PushItem["table"];

export type PushRequest = { protocol: number; device_id: string; items: PushItem[] };

export type RejectCode =
  | "validation" // payload or answers invalid; see fields
  | "forbidden" // RLS or permission refused
  | "not_found" // target or parent not visible / does not exist
  | "parent_pending" // parent created offline has not synced yet
  | "locked" // e.g. response already validated, survey closed
  | "server_error";

export type PushResult = {
  item_id: string;
  status: "applied" | "duplicate" | "conflict" | "rejected";
  /** Server id of the record (inserts, updates) */
  server_id?: string;
  /** Human-readable code assigned by the server (HF-F-000123, HF-P-000210) */
  code?: string;
  /** Storage path to upload the item's photo to, when it has one */
  upload?: { bucket: string; path: string };
  reject?: { code: RejectCode; message: string; fields?: Record<string, string> };
  /** For "conflict": when the server copy was last changed */
  server_updated_at?: string;
};

export type PushResponse = { protocol: number; server_time: string; results: PushResult[] };

// Pull ---------------------------------------------------------------------

export type PullFarmer = {
  id: string;
  client_uuid: string | null;
  farmer_code: string;
  full_name: string;
  phone: string | null;
  gender: string | null;
  birth_year: number | null;
  region_id: number | null;
  district_id: number | null;
  ward_id: number | null;
  village_id: number | null;
  village_name: string | null;
  crops: string[];
  language: string;
  photo_path: string | null;
  status: string;
  updated_at: string;
};

export type PullFarm = {
  id: string;
  client_uuid: string | null;
  farm_code: string;
  farmer_id: string;
  name: string | null;
  crop: string | null;
  size_ha: number;
  lat: number | null;
  lng: number | null;
  boundary: { type: "Polygon"; coordinates: number[][][] } | null;
  boundary_area_ha: number | null;
  ownership: string;
  updated_at: string;
};

export type PullAssignment = {
  id: string;
  kind: "survey" | "visit";
  survey_id: string | null;
  farmer_id: string | null;
  due_on: string | null;
  target_count: number | null;
  status: "pending" | "in_progress" | "completed" | "cancelled";
  notes: string | null;
  response_count: number;
  updated_at: string;
};

export type PullSurvey = {
  survey_id: string;
  title: string;
  title_sw: string | null;
  status: "published" | "closed";
  version_id: string;
  version: number;
  definition: unknown;
};

export type PullResponse = {
  id: string;
  client_uuid: string;
  survey_id: string;
  version_id: string;
  assignment_id: string | null;
  farmer_id: string | null;
  validation_status: "pending" | "valid" | "needs_correction";
  review_note: string | null;
  answers: Record<string, unknown>;
  /** Missing from servers before Part 7 */
  attachments?: ResponseAttachment[];
  submitted_at: string;
  updated_at: string;
};

export type PullSample = {
  id: string;
  client_uuid: string | null;
  sample_code: string;
  farm_id: string;
  farmer_id: string;
  sampled_on: string;
  depth_cm: number | null;
  status: string;
  lab_name: string | null;
  updated_at: string;
  /** Present once the results are approved */
  result: Record<string, number | string | null> | null;
};

export type PullRecommendation = {
  id: string;
  rec_code: string;
  farmer_id: string;
  farm_id: string;
  sample_id: string;
  crop: string;
  area_ha: number;
  planting_date: string;
  language: "en" | "sw";
  explanation: string;
  approved_at: string | null;
  updated_at: string;
  items: { id: string; product_name: string; stage: string; day_offset: number; rate_per_ha: number; unit: string; total_quantity: number; method: string | null }[];
  calendar: { id: string; due_on: string; activity: string; done_at: string | null }[];
};

export type PullScan = {
  id: string;
  client_uuid: string;
  scan_code: string;
  farmer_id: string;
  crop: string | null;
  status: string;
  ai_status: string;
  confidence: number | null;
  top_code: string | null;
  final_code: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
};

export type PullActivity = {
  id: string;
  client_uuid: string | null;
  farm_id: string;
  farmer_id: string;
  activity_type: string;
  done_on: string;
  crop: string | null;
  product: string | null;
  quantity: number | null;
  unit: string | null;
  area_ha: number | null;
  labour_days: number | null;
  notes: string | null;
  calendar_entry_id: string | null;
  updated_at: string;
};

export type PullExpense = {
  id: string;
  client_uuid: string | null;
  farmer_id: string;
  farm_id: string | null;
  category: string;
  amount_tzs: number;
  spent_on: string;
  crop: string | null;
  season: string | null;
  description: string | null;
  updated_at: string;
};

export type PullHarvest = {
  id: string;
  client_uuid: string | null;
  farmer_id: string;
  farm_id: string;
  harvested_on: string;
  quantity: number;
  unit: string;
  crop: string | null;
  season: string | null;
  grade: string | null;
  updated_at: string;
};

export type PullNews = {
  id: string;
  title_en: string;
  title_sw: string | null;
  body_en: string;
  body_sw: string | null;
  pinned: boolean;
  published_at: string | null;
};

export type PullLearning = {
  id: string;
  kind: string;
  category: string;
  title_en: string;
  title_sw: string | null;
  summary_en: string | null;
  summary_sw: string | null;
  body_en: string | null;
  body_sw: string | null;
  video_url: string | null;
  crops: string[];
  published_at: string | null;
};

export type PullLibraryEntry = {
  code: string;
  kind: string;
  name_en: string;
  name_sw: string;
  crops: string[];
  symptoms_en: string;
  symptoms_sw: string;
  prevention_en: string;
  prevention_sw: string;
  control_en: string;
  control_sw: string;
  /** Active registered pesticides that control it */
  pesticides: { name: string; active_ingredient: string; rate: string | null; phi_days: number | null }[];
};

export type PullReference = {
  crops: { code: string; name_en: string; name_sw: string; sort_order: number; is_active: boolean }[];
  regions: { id: number; name: string }[];
  districts: { id: number; region_id: number; name: string }[];
  wards: { id: number; district_id: number; name: string }[];
  villages: { id: number; ward_id: number; name: string }[];
  support: { phone: string; whatsapp: string; email: string };
};

export type PullPayload = {
  protocol: number;
  server_time: string;
  /** Pass back as ?since= next time */
  next_since: string;
  full: boolean;
  /** More rows exist than one pull returns; the app should pull again */
  truncated: boolean;
  farmers: PullFarmer[];
  farms: PullFarm[];
  /** Every farmer and farm id the user may see now; others are removed on the phone */
  farmer_ids: string[];
  farm_ids: string[];
  assignments: PullAssignment[];
  surveys: PullSurvey[];
  responses: PullResponse[];
  reference: PullReference | null;
  samples: PullSample[];
  /** Approved recommendations changed since the last pull */
  recommendations: PullRecommendation[];
  /** Every approved recommendation id the user may see now; others are removed on the phone */
  recommendation_ids: string[];
  scans: PullScan[];
  /** Pest library in full when it changed, otherwise null */
  library: PullLibraryEntry[] | null;
  /**
   * Farm records of the last 400 days changed since the last pull. A full
   * pull sends them all, so the phone drops synced copies not in it.
   */
  activities: PullActivity[];
  expenses: PullExpense[];
  harvests: PullHarvest[];
  /** Current news for the user's role, in full (the phone replaces its copy) */
  news: PullNews[];
  /** Published learning resources in full when any changed, otherwise null */
  learning: PullLearning[] | null;
};

/** Outbox order: parents before children, then responses, then status changes. */
export const PUSH_TABLE_ORDER: PushTable[] = [
  "farmers",
  "farm_plots",
  "farm_photos",
  "soil_samples",
  "pest_scans",
  "farm_activities",
  "farm_expenses",
  "harvests",
  "survey_responses",
  "survey_assignments",
  "application_calendar",
];
