import { NextResponse, type NextRequest } from "next/server";
import { apiError, getApiContext, maintenanceBlock } from "@/lib/api/context";
import {
  PULL_OVERLAP_MS,
  SYNC_PROTOCOL_VERSION,
  type PullActivity,
  type PullAssignment,
  type PullExpense,
  type PullHarvest,
  type PullLearning,
  type PullNews,
  type PullFarm,
  type PullFarmer,
  type PullLibraryEntry,
  type PullPayload,
  type PullRecommendation,
  type PullSample,
  type PullScan,
  type PullReference,
  type PullResponse,
  type PullSurvey,
} from "@/lib/sync/contract";

/** Rows per entity in one pull; more sets `truncated` and the app pulls again. */
const LIMIT = 5000;
const ID_LIMIT = 20000;

const FARMER_COLUMNS =
  "id, client_uuid, farmer_code, full_name, phone, gender, birth_year, region_id, district_id, ward_id, village_id, village_name, crops, language, photo_path, status, updated_at";
const FARM_COLUMNS = "id, client_uuid, farm_code, farmer_id, name, crop, size_ha, lat, lng, boundary, boundary_area_ha, ownership, updated_at";

/**
 * GET /api/v1/sync/pull?since=<ISO time from the last pull's next_since>
 * Everything the signed-in user's phone needs, changed since `since` (all of
 * it when absent). RLS decides which farmers and farms are included.
 */
export async function GET(request: NextRequest) {
  const ctx = await getApiContext(request);
  if (!ctx) return apiError(401, "unauthorized", "Sign in required");
  const blocked = await maintenanceBlock(ctx);
  if (blocked) return blocked;
  const db = ctx.supabase;

  const sinceParam = request.nextUrl.searchParams.get("since");
  const sinceDate = sinceParam ? new Date(sinceParam) : null;
  if (sinceParam && Number.isNaN(sinceDate!.getTime())) return apiError(422, "validation", "since must be an ISO time");
  const serverTime = new Date();
  const since = sinceDate ? new Date(sinceDate.getTime() - PULL_OVERLAP_MS).toISOString() : null;
  let truncated = false;

  const { data: officer } = await db.from("field_officers").select("id").eq("profile_id", ctx.user.id).eq("is_active", true).maybeSingle();

  // Farmers newly assigned (or unassigned) since the last pull are included
  // even when the farmer row itself did not change.
  let reassigned: string[] = [];
  if (since && officer) {
    const { data } = await db
      .from("officer_assignments")
      .select("farmer_id")
      .eq("officer_id", officer.id)
      .or(`created_at.gt.${since},updated_at.gt.${since}`)
      .limit(LIMIT);
    reassigned = [...new Set((data ?? []).map((a) => a.farmer_id))];
  }
  const changedOr = (column: string) =>
    reassigned.length ? `updated_at.gt.${since},${column}.in.(${reassigned.join(",")})` : `updated_at.gt.${since}`;

  // Farmers and farms --------------------------------------------------------
  let farmersQ = db.from("farmers_list").select(FARMER_COLUMNS).is("deleted_at", null).order("updated_at").limit(LIMIT);
  if (since) farmersQ = farmersQ.or(changedOr("id"));
  let farmsQ = db.from("farm_plots").select(FARM_COLUMNS).is("deleted_at", null).order("updated_at").limit(LIMIT);
  if (since) farmsQ = farmsQ.or(changedOr("farmer_id"));

  const [farmers, farms, farmerIds, farmIds] = await Promise.all([
    farmersQ,
    farmsQ,
    db.from("farmers").select("id").is("deleted_at", null).limit(ID_LIMIT),
    db.from("farm_plots").select("id").is("deleted_at", null).limit(ID_LIMIT),
  ]);
  for (const r of [farmers, farms, farmerIds, farmIds]) if (r.error) return apiError(500, "server_error", r.error.message);
  if ((farmers.data?.length ?? 0) >= LIMIT || (farms.data?.length ?? 0) >= LIMIT) truncated = true;

  // Assignments: always the user's own, including cancelled ones so the phone drops them.
  let assignments: PullAssignment[] = [];
  if (officer) {
    let q = db
      .from("survey_assignments_list")
      .select("id, kind, survey_id, farmer_id, due_on, target_count, status, notes, response_count, updated_at")
      .eq("officer_id", officer.id)
      .order("updated_at")
      .limit(LIMIT);
    if (since) q = q.gt("updated_at", since);
    const { data, error } = await q;
    if (error) return apiError(500, "server_error", error.message);
    assignments = (data ?? []) as PullAssignment[];
  }

  // The user's own responses: review status and notes reach the phone.
  let responsesQ = db
    .from("survey_responses")
    .select("id, client_uuid, survey_id, version_id, assignment_id, farmer_id, validation_status, review_note, answers, attachments, submitted_at, updated_at")
    .eq("submitted_by", ctx.user.id)
    .is("deleted_at", null)
    .order("updated_at")
    .limit(LIMIT);
  if (since) responsesQ = responsesQ.gt("updated_at", since);
  const responses = await responsesQ;
  if (responses.error) return apiError(500, "server_error", responses.error.message);

  // Surveys: current versions of every open survey, plus older versions that
  // the user's responses awaiting correction were filled against. Small, so
  // always sent in full.
  const surveys: PullSurvey[] = [];
  const { data: surveyRows, error: surveyError } = await db
    .from("surveys")
    .select("id, title, title_sw, status, current_version_id")
    .in("status", ["published", "closed"])
    .is("deleted_at", null);
  if (surveyError) return apiError(500, "server_error", surveyError.message);
  const versionIds = new Set((surveyRows ?? []).map((s) => s.current_version_id).filter((v): v is string => Boolean(v)));
  const { data: correcting } = await db
    .from("survey_responses")
    .select("version_id")
    .eq("submitted_by", ctx.user.id)
    .eq("validation_status", "needs_correction")
    .is("deleted_at", null);
  for (const r of correcting ?? []) versionIds.add(r.version_id);
  if (versionIds.size) {
    const { data: versions, error } = await db
      .from("survey_versions")
      .select("id, survey_id, version, definition")
      .in("id", [...versionIds]);
    if (error) return apiError(500, "server_error", error.message);
    const byId = new Map((surveyRows ?? []).map((s) => [s.id, s]));
    for (const v of versions ?? []) {
      const s = byId.get(v.survey_id);
      if (!s) continue;
      surveys.push({
        survey_id: s.id,
        title: s.title,
        title_sw: s.title_sw,
        status: s.status as PullSurvey["status"],
        version_id: v.id,
        version: v.version,
        definition: v.definition,
      });
    }
  }

  // Reference data: in full on the first pull, or when any of it changed.
  let reference: PullReference | null = null;
  const refChanged = async () => {
    if (!since) return true;
    const checks = await Promise.all(
      (["crops", "regions", "districts", "wards", "villages", "app_settings"] as const).map((t) =>
        db.from(t).select("updated_at", { count: "exact", head: true }).gt("updated_at", since),
      ),
    );
    return checks.some((c) => (c.count ?? 0) > 0);
  };
  if (await refChanged()) {
    const { data: me } = await db.from("profiles").select("region_id").eq("id", ctx.user.id).single();
    const regionId = me?.region_id ?? null;
    const [crops, regions, districts, support] = await Promise.all([
      db.from("crops").select("code, name_en, name_sw, sort_order, is_active").order("sort_order"),
      db.from("regions").select("id, name").order("name"),
      db.from("districts").select("id, region_id, name").order("name"),
      db.from("app_settings").select("value").eq("key", "support.contacts").maybeSingle(),
    ]);
    // Wards and villages only for the user's region when one is set (smaller download).
    const districtIds = regionId ? (districts.data ?? []).filter((d) => d.region_id === regionId).map((d) => d.id) : null;
    let wardsQ = db.from("wards").select("id, district_id, name").order("name").limit(ID_LIMIT);
    if (districtIds) wardsQ = wardsQ.in("district_id", districtIds.length ? districtIds : [-1]);
    const wards = await wardsQ;
    const wardIds = (wards.data ?? []).map((w) => w.id);
    let villagesQ = db.from("villages").select("id, ward_id, name").order("name").limit(ID_LIMIT * 2);
    if (districtIds) villagesQ = villagesQ.in("ward_id", wardIds.length ? wardIds : [-1]);
    const villages = await villagesQ;
    const contacts = (support.data?.value ?? {}) as Partial<PullReference["support"]>;
    reference = {
      crops: (crops.data ?? []) as PullReference["crops"],
      regions: regions.data ?? [],
      districts: districts.data ?? [],
      wards: wards.data ?? [],
      villages: villages.data ?? [],
      support: { phone: contacts.phone ?? "", whatsapp: contacts.whatsapp ?? "", email: contacts.email ?? "" },
    };
  }

  // Soil samples the user may see; results only once approved ----------------
  let samplesQ = db
    .from("soil_samples")
    .select("id, client_uuid, sample_code, farm_id, farmer_id, sampled_on, depth_cm, status, updated_at, labs(name)")
    .is("deleted_at", null)
    .order("updated_at")
    .limit(LIMIT);
  if (since) samplesQ = samplesQ.gt("updated_at", since);
  const sampleRows = await samplesQ;
  if (sampleRows.error) return apiError(500, "server_error", sampleRows.error.message);
  if ((sampleRows.data?.length ?? 0) >= LIMIT) truncated = true;
  const approvedIds = (sampleRows.data ?? []).filter((r) => r.status === "approved").map((r) => r.id);
  const results = approvedIds.length
    ? await db
        .from("soil_results")
        .select("sample_id, ph, organic_matter_pct, nitrogen_pct, phosphorus_mgkg, potassium_cmolkg, calcium_cmolkg, magnesium_cmolkg, cec_cmolkg, ec_dsm, texture, analysed_on")
        .in("sample_id", approvedIds)
    : { data: [], error: null };
  if (results.error) return apiError(500, "server_error", results.error.message);
  const resultBySample = new Map((results.data ?? []).map((r) => [r.sample_id, r]));
  const samples: PullSample[] = (sampleRows.data ?? []).map((r) => {
    const res = resultBySample.get(r.id);
    const values: Partial<NonNullable<typeof res>> = { ...(res ?? {}) };
    delete values.sample_id;
    return {
      id: r.id,
      client_uuid: r.client_uuid,
      sample_code: r.sample_code,
      farm_id: r.farm_id,
      farmer_id: r.farmer_id,
      sampled_on: r.sampled_on,
      depth_cm: r.depth_cm,
      status: r.status,
      lab_name: r.labs?.name ?? null,
      updated_at: r.updated_at,
      result: res ? (Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === "number" || v === null ? v : String(v)])) as PullSample["result"]) : null,
    };
  });

  // Approved recommendations with their plan and calendar -------------------
  let recsQ = db
    .from("recommendations")
    .select("id, rec_code, farmer_id, farm_id, sample_id, crop, area_ha, planting_date, language, explanation, approved_at, updated_at")
    .eq("status", "approved")
    .is("deleted_at", null)
    .order("updated_at")
    .limit(LIMIT);
  if (since) recsQ = recsQ.gt("updated_at", since);
  const [recRows, recIds] = await Promise.all([
    recsQ,
    db.from("recommendations").select("id").eq("status", "approved").is("deleted_at", null).limit(ID_LIMIT),
  ]);
  if (recRows.error || recIds.error) return apiError(500, "server_error", (recRows.error ?? recIds.error)!.message);
  const changedRecIds = (recRows.data ?? []).map((r) => r.id);
  const [items, calendar] = changedRecIds.length
    ? await Promise.all([
        db
          .from("recommendation_items")
          .select("id, recommendation_id, product_name, stage, day_offset, rate_per_ha, unit, total_quantity, method")
          .in("recommendation_id", changedRecIds)
          .order("position"),
        db.from("application_calendar").select("id, recommendation_id, due_on, activity, done_at").in("recommendation_id", changedRecIds).order("due_on"),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (items.error || calendar.error) return apiError(500, "server_error", (items.error ?? calendar.error)!.message);
  const recommendations: PullRecommendation[] = (recRows.data ?? []).map((r) => ({
    ...r,
    area_ha: Number(r.area_ha),
    language: r.language as PullRecommendation["language"],
    items: (items.data ?? [])
      .filter((i) => i.recommendation_id === r.id)
      .map((row) => {
        const { recommendation_id, ...i } = row;
        void recommendation_id;
        return { ...i, rate_per_ha: Number(i.rate_per_ha), total_quantity: Number(i.total_quantity) };
      }),
    calendar: (calendar.data ?? []).filter((c) => c.recommendation_id === r.id).map((row) => {
      const { recommendation_id, ...c } = row;
      void recommendation_id;
      return c;
    }),
  }));

  // Pest scans: an officer gets the scans they took; a farmer gets their own.
  let scansQ = db
    .from("pest_scans_list")
    .select("id, client_uuid, scan_code, farmer_id, crop, status, ai_status, confidence, top_code, final_code, review_note, created_at, updated_at")
    .is("deleted_at", null)
    .order("updated_at")
    .limit(LIMIT);
  if (officer) scansQ = scansQ.eq("created_by", ctx.user.id);
  if (since) scansQ = scansQ.gt("updated_at", since);
  const scanRows = await scansQ;
  if (scanRows.error) return apiError(500, "server_error", scanRows.error.message);
  const scans = (scanRows.data ?? []).map((r) => ({ ...r, confidence: r.confidence === null ? null : Number(r.confidence) })) as PullScan[];

  // Pest library with its pesticides, when any of it changed.
  let library: PullLibraryEntry[] | null = null;
  const libraryChanged = async () => {
    if (!since) return true;
    const checks = await Promise.all(
      (["pest_library", "pesticides"] as const).map((t) => db.from(t).select("updated_at", { count: "exact", head: true }).gt("updated_at", since)),
    );
    return checks.some((c) => (c.count ?? 0) > 0);
  };
  if (await libraryChanged()) {
    const { data, error } = await db
      .from("pest_library")
      .select(
        "code, kind, name_en, name_sw, crops, symptoms_en, symptoms_sw, prevention_en, prevention_sw, control_en, control_sw, pesticide_targets(pesticides(name, active_ingredient, rate, phi_days, is_active))",
      )
      .eq("is_active", true)
      .order("name_en");
    if (error) return apiError(500, "server_error", error.message);
    library = (data ?? []).map(({ pesticide_targets, ...l }) => ({
      ...l,
      pesticides: pesticide_targets.flatMap((t) =>
        t.pesticides && t.pesticides.is_active
          ? [{ name: t.pesticides.name, active_ingredient: t.pesticides.active_ingredient, rate: t.pesticides.rate, phi_days: t.pesticides.phi_days }]
          : [],
      ),
    }));
  }

  // Farm records: activities, expenses and harvests of the last 400 days.
  const recordsFrom = new Date(serverTime.getTime() - 400 * 86_400_000).toISOString().slice(0, 10);
  let activitiesQ = db
    .from("farm_activities")
    .select("id, client_uuid, farm_id, farmer_id, activity_type, done_on, crop, product, quantity, unit, area_ha, labour_days, notes, calendar_entry_id, updated_at")
    .is("deleted_at", null)
    .gte("done_on", recordsFrom)
    .order("updated_at")
    .limit(LIMIT);
  let expensesQ = db
    .from("farm_expenses")
    .select("id, client_uuid, farmer_id, farm_id, category, amount_tzs, spent_on, crop, season, description, updated_at")
    .is("deleted_at", null)
    .gte("spent_on", recordsFrom)
    .order("updated_at")
    .limit(LIMIT);
  let harvestsQ = db
    .from("harvests")
    .select("id, client_uuid, farmer_id, farm_id, harvested_on, quantity, unit, crop, season, grade, updated_at")
    .is("deleted_at", null)
    .gte("harvested_on", recordsFrom)
    .order("updated_at")
    .limit(LIMIT);
  if (since) {
    activitiesQ = activitiesQ.gt("updated_at", since);
    expensesQ = expensesQ.gt("updated_at", since);
    harvestsQ = harvestsQ.gt("updated_at", since);
  }
  // News for this role (RLS filters audience and expiry) and published learning resources.
  const learningChanged = async () => {
    if (!since) return true;
    const { count } = await db.from("learning_resources").select("updated_at", { count: "exact", head: true }).gt("updated_at", since);
    return (count ?? 0) > 0;
  };
  const [activityRows, expenseRows, harvestRows, newsRows, learningRows] = await Promise.all([
    activitiesQ,
    expensesQ,
    harvestsQ,
    db
      .from("news_posts")
      .select("id, title_en, title_sw, body_en, body_sw, pinned, published_at")
      .eq("published", true)
      .is("deleted_at", null)
      .order("pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(50),
    learningChanged().then((changed) =>
      changed
        ? db
            .from("learning_resources")
            .select("id, kind, category, title_en, title_sw, summary_en, summary_sw, body_en, body_sw, video_url, crops, published_at")
            .eq("published", true)
            .is("deleted_at", null)
            .order("published_at", { ascending: false })
            .limit(500)
        : null,
    ),
  ]);
  for (const r of [activityRows, expenseRows, harvestRows, newsRows]) if (r.error) return apiError(500, "server_error", r.error.message);
  if (learningRows?.error) return apiError(500, "server_error", learningRows.error.message);
  for (const rows of [activityRows.data, expenseRows.data, harvestRows.data]) if ((rows?.length ?? 0) >= LIMIT) truncated = true;
  const num = (v: number | string | null) => (v === null ? null : Number(v));

  // A truncated pull continues from the earliest last row among the full lists.
  const cutoffs = [farmers.data, farms.data, sampleRows.data, activityRows.data, expenseRows.data, harvestRows.data]
    .filter((rows) => (rows?.length ?? 0) >= LIMIT)
    .map((rows) => rows!.at(-1)!.updated_at as string)
    .sort();
  const body: PullPayload = {
    protocol: SYNC_PROTOCOL_VERSION,
    server_time: serverTime.toISOString(),
    next_since: truncated && cutoffs.length ? cutoffs[0] : serverTime.toISOString(),
    full: !since,
    truncated,
    farmers: (farmers.data ?? []) as PullFarmer[],
    farms: (farms.data ?? []).map((f) => ({ ...f, size_ha: Number(f.size_ha), lat: f.lat === null ? null : Number(f.lat), lng: f.lng === null ? null : Number(f.lng) })) as PullFarm[],
    farmer_ids: (farmerIds.data ?? []).map((r) => r.id),
    farm_ids: (farmIds.data ?? []).map((r) => r.id),
    assignments,
    surveys,
    responses: (responses.data ?? []) as PullResponse[],
    reference,
    samples,
    recommendations,
    recommendation_ids: (recIds.data ?? []).map((r) => r.id),
    scans,
    library,
    activities: (activityRows.data ?? []).map((a) => ({
      ...a,
      quantity: num(a.quantity),
      area_ha: num(a.area_ha),
      labour_days: num(a.labour_days),
    })) as PullActivity[],
    expenses: (expenseRows.data ?? []).map((e) => ({ ...e, amount_tzs: Number(e.amount_tzs) })) as PullExpense[],
    harvests: (harvestRows.data ?? []).map((h) => ({ ...h, quantity: Number(h.quantity) })) as PullHarvest[],
    news: (newsRows.data ?? []) as PullNews[],
    learning: learningRows ? ((learningRows.data ?? []) as PullLearning[]) : null,
  };
  return NextResponse.json(body);
}
