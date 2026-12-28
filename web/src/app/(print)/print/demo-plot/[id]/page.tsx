import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Letterhead, PrintFooter } from "@/components/shared/letterhead";
import { PrintButton } from "@/components/reports/print-button";
import { requirePermission } from "@/lib/auth";
import type { DemoPlotRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Demo plot report" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type R = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid-page space-y-2">
      <h2 className="border-b pb-1 text-sm font-semibold text-primary">{title}</h2>
      {children}
    </section>
  );
}

function Fields({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-xs">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-words whitespace-pre-line">{v === null || v === undefined || v === "" ? "-" : v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Grid({ headers, rows, numeric = [], empty }: { headers: string[]; rows: React.ReactNode[][]; numeric?: number[]; empty: string }) {
  if (!rows.length) return <p className="text-xs text-muted-foreground">{empty}</p>;
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b bg-muted/50">
          {headers.map((h, i) => (
            <th key={h} className={`px-2 py-1.5 font-medium ${numeric.includes(i) ? "text-right" : "text-left"}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b align-top">
            {r.map((c, j) => (
              <td key={j} className={`px-2 py-1 ${numeric.includes(j) ? "text-right tabular-nums" : ""}`}>
                {c === null || c === undefined || c === "" ? "-" : c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The complete demo plot report, in the order of the Demonstration Plot Form (A to M and the checklist). */
export default async function Page({ params }: PageProps<"/print/demo-plot/[id]">) {
  await requirePermission("demo_plots", "view");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = (await getTranslations()) as unknown as (key: string, values?: Record<string, string | number>) => string;
  const locale = await getLocale();
  const format = await getFormatter();
  const db = (await createClient()) as unknown as SupabaseClient;

  const { data: plot } = await db.from("demo_plots_list").select("*").eq("id", id).maybeSingle();
  if (!plot) notFound();
  const p = plot as DemoPlotRow;
  const q = (table: string, order: string) => db.from(table).select("*").eq("plot_id", id).order(order);
  const [blocks, logs, apps, visits, costs, harvests, fieldDays, results, reviews, photos, checklist, soil] = await Promise.all([
    q("demo_plot_blocks", "sort"),
    q("demo_plot_logs", "done_on"),
    q("demo_plot_applications_list", "dap"),
    q("demo_plot_visits", "visit_no"),
    q("demo_plot_costs", "on_date"),
    q("demo_plot_harvests", "harvested_on"),
    q("demo_plot_field_days", "held_on"),
    q("demo_plot_block_results", "sort"),
    db.from("demo_plot_reviews").select("*").eq("plot_id", id).order("at"),
    db.from("demo_plot_photos").select("kind, lat").eq("plot_id", id),
    db.rpc("demo_plot_checklist", { p_plot: id }),
    p.soil_sample_id
      ? db.from("soil_result_values").select("value_num, value_text, soil_parameters(code, name_en, name_sw, unit, display_order)").eq("sample_id", p.soil_sample_id)
      : Promise.resolve({ data: [] }),
  ]);
  const rows = (r: { data: unknown }) => (r.data ?? []) as R[];
  const f = (k: string) => t(`demo.fields.${k}`);
  const o = (g: string, v: unknown) => (v ? t(`demo.options.${g}.${s(v)}`) : "");
  const day = (d: unknown) => (d ? format.dateTime(new Date(`${s(d).slice(0, 10)}T00:00:00`), { dateStyle: "medium" }) : "");
  const num = (v: unknown, digits = 1) => (v === null || v === undefined || v === "" ? "" : format.number(Number(v), { maximumFractionDigits: digits }));
  const money = (v: unknown) => (v === null || v === undefined || v === "" ? "" : format.number(Number(v), { style: "currency", currency: "TZS", maximumFractionDigits: 0 }));
  const blockList = rows(blocks);
  const blockCode = (bid: unknown) => s(blockList.find((b) => b.id === bid)?.code);
  const multi = (vals: string[] | null, g: string, other?: string | null) => [...(vals ?? []).filter((x) => x !== "other").map((x) => o(g, x)), other].filter(Boolean).join(", ");
  const none = t("demo.print.none");
  const regReview = rows(reviews).filter((r) => r.stage === "registration" && r.action !== "submitted").at(-1);
  const resReview = rows(reviews).filter((r) => r.stage === "results" && r.action !== "submitted").at(-1);
  const sitePhotos = rows(photos).filter((x) => x.kind === "site" && x.lat !== null).length;
  const cl = (checklist.data ?? {}) as Record<string, boolean>;
  const H = (k: string) => t(`demo.print.headings.${k}`);
  const totalCost = rows(costs).reduce((a, c) => a + Number(c.amount_tzs ?? 0), 0);
  type Soil = { value_num: number | null; value_text: string | null; soil_parameters: { code: string; name_en: string; name_sw: string; unit: string; display_order: number } | null };
  const soilRows = (rows(soil) as unknown as Soil[]).filter((v) => v.soil_parameters).sort((a, b) => a.soil_parameters!.display_order - b.soil_parameters!.display_order);

  return (
    <div className="mx-auto max-w-5xl p-8 print:max-w-none print:p-0">
      <div className="mb-6 flex justify-end print:hidden">
        <PrintButton />
      </div>
      <Letterhead
        title={`${t("demo.print.title")}: ${p.plot_code}`}
        meta={
          <p>
            {p.name} · {o("status", p.status)}
          </p>
        }
      />
      <div className="space-y-6">
        <Section title={H("A")}>
          <Fields
            items={[
              [f("code"), p.plot_code],
              [f("name"), p.name],
              [f("season"), p.season],
              [f("objective"), p.objective],
              [f("crop"), [(locale === "sw" ? p.crop_name_sw : p.crop_name_en) ?? p.crop, p.variety].filter(Boolean).join(" · ")],
              [f("products"), multi(p.products, "products", p.products_other)],
              [f("siteOwner"), o("siteOwner", p.site_owner)],
              [f("host"), p.site_owner === "institution" ? p.institution_name : p.host_farmer_name],
              [f("farmName"), p.farm_name],
              [f("location"), [p.village, p.ward, p.district_name, p.region_name].filter(Boolean).join(", ")],
              ["GPS", p.lat !== null ? `${p.lat}, ${p.lng}${p.gps_accuracy_m !== null ? ` (±${num(p.gps_accuracy_m, 0)} m)` : ""}` : ""],
              [
                f("altitude"),
                p.altitude_m !== null
                  ? `${p.altitude_m} m${p.altitude_source ? ` (${t(p.altitude_source === "gps" ? "map.mapping.fromGps" : "map.mapping.fromModel")})` : ""}`
                  : "",
              ],
              [f("area"), p.area_m2 ? `${num(p.area_m2, 2)} m² · ${num(p.area_acres, 2)} ${t("demo.acres")} · ${num(p.area_ha, 4)} ha` : ""],
              [f("boundary"), p.boundary ? t("demo.print.boundaryMapped", { n: Math.max(0, ((p.boundary as { coordinates?: number[][][] }).coordinates?.[0]?.length ?? 1) - 1) }) : p.boundary_ref],
              [f("directions"), p.directions],
              [f("consent"), [o("consent", p.consent_type), p.consent_photo ? t("demo.print.photoKept") : ""].filter(Boolean).join(" · ")],
              [f("water"), o("water", p.water_source)],
              [f("previousCrop"), p.previous_crop],
              [f("soilType"), p.soil_type === "other" ? p.soil_type_other : o("soilType", p.soil_type)],
              [f("officer"), p.officer_name],
              [f("plannedPlanting"), day(p.planned_planting_on)],
              [f("plannedHarvest"), day(p.planned_harvest_on)],
              [t("demo.print.sitePhotos"), sitePhotos],
            ]}
          />
        </Section>

        <Section title={H("A1")}>
          <Fields
            items={[
              [f("audience"), multi(p.target_audience, "audience")],
              [f("visitors"), p.expected_visitors],
              [f("roadDistance"), p.road_distance_m ? `${p.road_distance_m} m` : ""],
              [f("signboard"), p.signboard === null ? "" : p.signboard ? t("common.yes") : t("common.no")],
              [f("plannedFieldDay"), day(p.planned_field_day_on)],
              [f("partners"), multi(p.partners, "partners", p.partner_other)],
              [f("linkedTrial"), p.linked_trial],
            ]}
          />
        </Section>

        <Section title={H("A2")}>
          <Grid
            empty={none}
            headers={[f("blockCode"), f("blockName"), f("blockType"), f("practice"), f("rate"), f("areaM2"), t("demo.acres")]}
            numeric={[5, 6]}
            rows={blockList.map((b) => [
              s(b.code),
              s(b.name),
              b.block_type ? t(`demo.blockTypes.${s(b.block_type)}.label`) : o("blockKind", b.kind),
              s(b.practice),
              b.rate ? `${num(b.rate, 3)} ${s(b.rate_unit)}` : "",
              num(b.area_m2, 2),
              num(Number(b.area_m2 ?? 0) / 4046.8564224, 2),
            ])}
          />
        </Section>

        <Section title={H("B")}>
          <Fields
            items={[
              [t("demo.review.status"), regReview?.review_status ? t(`demo.review.statuses.${s(regReview.review_status)}`) : ""],
              [t("demo.print.decision"), regReview ? t(`demo.review.actions.${s(regReview.action)}`) : ""],
              [t("demo.print.date"), regReview ? day(regReview.at) : ""],
              [t("demo.review.comments"), s(regReview?.comments)],
            ]}
          />
        </Section>

        <Section title={H("C")}>
          <Fields
            items={[
              [f("soilSample"), p.soil_sample_code],
              [f("weeds"), p.baseline_weeds],
              [f("slope"), p.baseline_slope],
              [f("drainage"), p.baseline_drainage],
              [f("baselineNotes"), p.baseline_notes],
            ]}
          />
          {soilRows.length ? (
            <Grid
              empty={none}
              headers={[t("demo.print.parameter"), t("demo.print.value"), t("demo.print.unit")]}
              numeric={[1]}
              rows={soilRows.map((v) => [locale === "sw" ? v.soil_parameters!.name_sw : v.soil_parameters!.name_en, v.value_text ?? num(v.value_num, 3), v.soil_parameters!.unit])}
            />
          ) : null}
        </Section>

        {(["land_preparation", "crop_care"] as const).map((kind) => (
          <Section key={kind} title={H(kind === "land_preparation" ? "D" : "G")}>
            <Grid
              empty={none}
              headers={[f("date"), f("activity"), f("method"), f("blocks"), f("workers"), f("days"), f("costTzs")]}
              numeric={[4, 5, 6]}
              rows={rows(logs)
                .filter((l) => l.kind === kind)
                .map((l) => [
                  day(l.done_on),
                  l.activity === "other" && l.activity_other ? s(l.activity_other) : o(kind === "land_preparation" ? "landActivity" : "careActivity", l.activity),
                  s(l.method),
                  ((l.block_ids as string[]) ?? []).map(blockCode).join(", ") || t("demo.allBlocks"),
                  s(l.workers),
                  s(l.days),
                  money(l.cost_tzs),
                ])}
            />
            {kind === "land_preparation" ? (
              <div className="pt-4">
                <h2 className="mb-2 border-b pb-1 text-sm font-semibold text-primary">{H("E")}</h2>
                <Fields
                  items={[
                    [f("plantedOn"), day(p.planted_on)],
                    [f("plantingMethod"), o("plantingMethod", p.planting_method)],
                    [f("seedSource"), p.seed_source],
                    [f("seedRate"), p.seed_rate ? `${num(p.seed_rate, 3)} ${s(p.seed_rate_unit)}` : ""],
                    [f("spacing"), p.row_spacing_cm || p.plant_spacing_cm ? `${num(p.row_spacing_cm)} × ${num(p.plant_spacing_cm)} cm` : ""],
                    [f("seedTreatment"), [o("seedTreatment", p.seed_treatment), p.seed_treatment_product].filter(Boolean).join(" · ")],
                    [f("germinationCheck"), day(p.germination_check_on)],
                    [f("germination"), blockList.map((b) => `${s(b.code)}: ${b.germination_pct === null ? "-" : `${num(b.germination_pct)}%`}`).join(" · ")],
                  ]}
                />
              </div>
            ) : null}
            {kind === "land_preparation" ? (
              <div className="pt-4">
                <h2 className="mb-2 border-b pb-1 text-sm font-semibold text-primary">{H("F")}</h2>
                <Grid
                  empty={none}
                  headers={[f("block"), f("product"), f("rate"), f("dap"), f("plannedOn"), f("doneOn"), f("applicationStatus"), f("weather"), f("costTzs")]}
                  numeric={[3, 8]}
                  rows={rows(apps).map((a) => [
                    s(a.block_code),
                    s(a.product),
                    a.rate ? `${num(a.rate, 3)} ${s(a.rate_unit)}` : "",
                    s(a.dap),
                    day(a.planned_on),
                    day(a.done_on),
                    [o("applicationStatus", a.status), s(a.reason)].filter(Boolean).join(": "),
                    o("weather", a.weather),
                    money(a.cost_tzs),
                  ])}
                />
              </div>
            ) : null}
          </Section>
        ))}

        <Section title={H("H")}>
          <Grid
            empty={none}
            headers={[f("visitNo"), f("visitedAt"), f("growthStage"), f("vigour"), f("plantHeight"), f("pestDisease"), "GPS", f("problems"), f("actionAgreed")]}
            numeric={[0, 3, 4]}
            rows={rows(visits).map((v) => [
              s(v.visit_no),
              format.dateTime(new Date(s(v.visited_at)), { dateStyle: "medium", timeStyle: "short" }),
              o("growthStage", v.growth_stage),
              s(v.vigour),
              num(v.plant_height_cm),
              `${num(v.pest_pct)}% / ${num(v.disease_pct)}%`,
              `${s(v.lat)}, ${s(v.lng)}`,
              s(v.problems),
              s(v.action_agreed),
            ])}
          />
        </Section>

        <Section title={H("I")}>
          <Grid
            empty={none}
            headers={[f("date"), f("source"), f("expenseCategory"), f("description"), f("receiptRef"), f("amountTzs")]}
            numeric={[5]}
            rows={[
              ...rows(costs).map((c) => [day(c.on_date), t(`demo.costSource.${s(c.source)}`), o("expenseCategory", c.category), s(c.description), s(c.receipt_ref), money(c.amount_tzs)]),
              ...(rows(costs).length ? [[<strong key="t">{t("demo.totalCost")}</strong>, "", "", "", "", <strong key="v">{money(totalCost)}</strong>]] : []),
            ]}
          />
          <p className="text-xs text-muted-foreground">{t("demo.hints.separateMoney")}</p>
        </Section>

        <Section title={H("J")}>
          <Grid
            empty={none}
            headers={[f("block"), f("harvestedOn"), f("harvestArea"), f("freshKg"), f("marketableKg"), f("moisture"), f("grade"), f("pricePerKg")]}
            numeric={[2, 3, 4, 5, 7]}
            rows={rows(harvests).map((h) => [blockCode(h.block_id), day(h.harvested_on), num(h.area_m2, 2), num(h.fresh_kg, 2), num(h.marketable_kg, 2), num(h.moisture_pct), s(h.grade), money(h.price_tzs_per_kg)])}
          />
          <Fields
            items={[
              [f("harvestFarmerComments"), p.harvest_farmer_comments],
              [f("harvestOfficerComments"), p.harvest_officer_comments],
            ]}
          />
        </Section>

        <Section title={H("K")}>
          <Grid
            empty={none}
            headers={[f("heldOn"), f("partners"), f("men"), f("women"), f("youth"), t("demo.print.total"), f("topics"), f("orders"), f("feedback")]}
            numeric={[2, 3, 4, 5]}
            rows={rows(fieldDays).map((d) => [
              day(d.held_on),
              multi(d.partners as string[], "partners", d.partner_other as string | null),
              s(d.men),
              s(d.women),
              s(d.youth),
              s(d.total),
              s(d.topics),
              [s(d.order_buyer), s(d.order_product), s(d.order_qty), s(d.order_ref)].filter(Boolean).join(" · "),
              s(d.feedback),
            ])}
          />
        </Section>

        <Section title={H("L")}>
          <Grid
            empty={none}
            headers={[f("block"), f("yieldKg"), f("yieldAcre"), f("yieldHa"), f("yieldChange"), f("totalCost"), f("costAcre"), f("revenue"), f("grossMargin")]}
            numeric={[1, 2, 3, 4, 5, 6, 7, 8]}
            rows={rows(results).map((r) => [
              `${s(r.code)} (${o("blockKind", r.kind)})`,
              num(r.yield_kg),
              num(r.yield_kg_per_acre),
              num(r.yield_kg_per_ha),
              r.yield_change_pct === null ? "" : `${Number(r.yield_change_pct) > 0 ? "+" : ""}${num(r.yield_change_pct)}%`,
              money(r.cost_tzs),
              money(r.cost_per_acre_tzs),
              money(r.revenue_tzs),
              money(r.gross_margin_tzs),
            ])}
          />
          <Fields
            items={[
              [f("farmerFeedback"), p.farmer_feedback],
              [f("conclusion"), p.conclusion],
              [f("recommendation"), p.recommendation],
            ]}
          />
        </Section>

        <Section title={H("M")}>
          <Fields
            items={[
              [t("demo.print.decision"), resReview ? t(`demo.review.actions.${s(resReview.action)}`) : ""],
              [t("demo.print.date"), resReview ? day(resReview.at) : ""],
              [t("demo.review.comments"), s(resReview?.comments)],
              [t("demo.print.closedOn"), day(p.closed_at)],
            ]}
          />
        </Section>

        <Section title={H("checklist")}>
          <ul className="grid grid-cols-2 gap-1 text-xs">
            {["registration", "consent_photos", "approved_first", "blocks", "baseline", "land_planting", "care_monitoring", "expenses", "harvest", "field_day", "final_review"].map((k) => (
              <li key={k}>
                [{cl[k] ? "x" : " "}] {t(`demo.checklist.${k}`)}
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <PrintFooter />
    </div>
  );
}
