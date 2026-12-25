# Client change requests: plan

Plan for the build prompt "Hyalotech: client change requests" (Parts 0 to 9).
Reference files are in this folder: `Soil_Test_Report_Template_1.xlsx`,
`Hyalosustainers_Demo_Plot_Form.docx.pdf`, `logo.jpg`, `companystamp.jpg`.

Each part is finished, checked and committed before the next. Schema changes
start at migration `0025`. No existing record is deleted or overwritten.

---

## Conflicts and decisions

| # | Prompt says | What exists | Plan |
|---|---|---|---|
| C1 | No gradients, "including the current background glow"; keep the existing light and dark themes and colours | Glass style added 13 Dec (D-051): dark by default with radial glows, blur on cards, sidebar and dialogs | Remove the glows and the `.glass-glow` card. Keep both themes, the light/dark switch and the colours. Blur stays only on the top bar, as Part 0.3 asks. Cards become solid. D-051 is replaced by a new decision. |
| C2 | DM Sans, body 15 px, base 17 px | Inter, Tailwind default sizes | Switch to DM Sans and the type scale in 0.9. |
| C3 | "Plot" is separate from "Farm" (Farm / Plot, Plot size, several samples per plot) | `farm_plots` is the farm itself; there is no plot inside a farm | **New `plots` table**: named parts of a farm (name, area, crop, optional boundary). Every farm gets one plot, "Whole farm", made in the migration so existing records keep working. Samples, expenses, harvests and activities get an optional `plot_id`. |
| C4 | Five rating levels with four boundaries | `crop_requirements` has deficient / optimal min / optimal max and four application rates | New columns for four boundaries and five rates. Old rows are kept and marked "Needs review"; no automatic conversion. |
| C5 | All lab parameters, admin can add more | `soil_results` has fixed columns plus a `micronutrients` JSON | New `soil_parameters` table (name, unit, kind, order) and `soil_result_values` (one row per measured parameter). Existing columns are copied into it; the old columns stay, read-only. |
| C6 | Fertilizer Library with all nutrients and confirmation status | `fertilizer_products` holds composition as JSON, no status | Add bag size and status columns; import the 16 Library rows; mark "CONFIRM" and "assumed" rows. |
| C7 | Buyers, distributors, aggregators | No such roles | Three new roles: `buyer` (exporter or local), `aggregator`, `distributor`, with their own menu and RLS. |
| C8 | Agro-dealer products with unit cost | Already exists: `dealer_products` (price, in stock) linked to the dealer and used by orders | Mostly done. Add a Products tab on the dealer page and a stock status (in stock, low, out of stock). No second list. |
| C9 | "Modal" routes for New | Create dialogs are opened by state on each page | Add `@modal` intercepting routes as Part 0.1 says. |
| C10 | Survey authors are agronomists | Agronomist can already create surveys | Keep; check permissions. |

---

## Part 0: layout

Exists: sidebar, top bar, breadcrumbs, PageHeader, DataTable with search,
filters, sort, pagination, export, CrudPage, RecordFormDialog, command menu,
notifications, theme switch, 39 pages.

Change or add:

1. Shell: one server request for session, permissions and counts (new RPC
   `shell_summary`); `PermissionProvider`; offline and maintenance banners.
2. Sidebar from one config file, collapsible groups (one open at a time),
   three heights, warning count badges, account block in the footer.
3. Top bar: breadcrumb above the page title, hover explanation, header tools
   slot, compact Ctrl K, quick create, idle countdown, theme, bell, avatar.
4. `PageHeader` sends the title to the top bar; `RecordTitle`.
5. URL date filter (`?period=` or `?from=&to=`) with `rangeFromParams`, read on
   the server. Replaces the paired date fields on Soil samples and Soil reports.
6. DataTable: filter popover with chips, status pills, remembered columns,
   Excel and PDF export of current filters and visible columns, sticky header,
   row opens the record, phone columns.
7. `ModuleListPage` and `ModuleRecordPage` from one config per module;
   `@modal` routes and `RouteDialog`; edit sheet; unsaved input kept locally.
8. `StatCard`, dashboard rebuilt on it; `loading.tsx` skeleton on every route;
   navigation progress bar; centred toasts in four colours.
9. A4 print styles with letterhead (logo, company details) and footer.
10. Field officer bottom navigation on phones; PWA manifest.

All 39 pages move onto these before Part 1. Page subtitles and intro text go.

---

## Part 1: soil and laboratory

- `soil_parameters` seeded with the 22 numeric and 4 descriptive parameters.
- Lab results dialog lists every active parameter; blank means "Not measured".
- Rating engine: Very low, Low, Moderate, High, Very high; "Not rated" without
  thresholds. Band chart per parameter with the value marked, text always shown.
- Crop requirements: one dialog with many rows, unit from the parameter,
  "Copy from another crop", row errors, duplicate and ascending-order checks.
- Samples: plot, several samples per plot, `soil_sample_points` (lat, lng,
  label) for composite samples; existing single points moved in; all points on
  the Farm map.
- Soil report following sheet 1 of the workbook, with Very High added; PDF and
  Excel.
- Recommendations following the Agronomic Report Guidance: snapshot, timeline,
  nutrient balance, shopping list linked to dealer products, scouting-only
  crop protection with no pesticide doses.
- Per-crop rules (`crop_programmes`, `programme_steps`): stage, days after
  planting, product, and how the rate is set (fixed, fill a nutrient gap, share
  of a gap, share of a requirement), with rounding. Sunflower is seeded from
  the workbook; other crops start empty.
- Bulk density is an input per report (default 1.3, as in the cell).

### Test case

The workbook's cached results match the prompt's figures, so they are the
expected values for an automated test: lime 500, manure 800, DAP 53, zinc
sulphate 3.7 and 0.8, urea 80, Hortiplus 150 and 15, borax 2.8 twice,
ammonium sulphate 17.8 (see problem 15; the saved value is 18.1); mineral totals N 81.9, P2O5 50.5, K2O 41.7 (these
totals include manure, as row 74 does); K2O and Zn Short.

### Problems in the workbook, for the agronomist

From the prompt:

1. Organic matter = organic carbon / 1.724 (B37). The usual conversion multiplies.
2. Sulphur status checks I81, an empty cell, so it always says "Met".
3. The note says bulk density 1.0, the cell holds 1.3.
4. N, P and K requirement formulas use unexplained constants (N: +13.7 and
   5 % of yield; P: (0.0225 - 0.0014) x 2000; K: (0.041 - 0.00027) x 2000), and P
   does not subtract soil phosphorus.

Also found:

5. DAP's K2O cell (G63) reads row 19 (D19, C19) instead of row 63. No effect
   today because DAP has no K2O, but wrong if the product changes.
6. Library lookups stop at row 18, so Moly Bor and Falcon Gold Bor (rows 19
   and 20) can never be chosen.
7. Shopping list bag sizes are typed in, not taken from the Library: ammonium
   sulphate is 25 kg in the list and 50 kg in the Library.
8. Row notes are on the wrong products: zinc sulphate says "Magnesium and
   sulphur", ammonium sulphate says "Zinc application 1 of 2".
9. Organic carbon kg/acre (C36, C37) divides by bulk density instead of using
   the ppm factor.
10. Nitrogen's interpretation bar starts at level 2 (D23 checks Q23 >= 2), so
    Very low never shows for N.
11. Levels (column Q) are typed by hand, not worked out from thresholds.
12. Zinc is split 85 % / 15 % and boron 50 / 50 with no source given.
13. Header labels "COUNTY" and "TWP" come from a US template; the app uses
    Country and Block.
14. Totals for the area multiply by 500 acres (J7): lime comes to 250 t
    (5,000 bags). The maths is right; check that 500 acres is intended.
15. Ammonium sulphate (D68) is saved as 18.1, but its formula gives 17.8 when
    recalculated: the formula subtracts sulphur from every row including the
    late zinc application (H71), and the saved value was computed before that
    row was counted. The app follows the formula (17.8). Confirm which is
    intended.

How the app stores values (decided while building):

- Results are kept per parameter in `soil_result_values`. Old results were
  moved in with unit conversions to ppm: nitrogen % x 10,000; potassium
  cmol/kg x 391; calcium x 200.4; magnesium x 121.5. The old results table is
  still filled from the new one, so older screens keep working.
- Old crop requirements (optimal min and max only) are kept and marked "needs
  review" until the agronomist enters the four level boundaries.
- Fertilizer programmes are edited under Crop requirements > Fertilizer
  programmes and saved in one step (requirements and steps together).
- Soil parameters are edited in Settings > Soil parameters; a parameter is
  switched off, never deleted, and its code cannot change.

Agronomic values not in the workbook stay empty and are marked "Awaiting
agronomist confirmation".

---

## Part 2: agro-dealers

Products tab on the dealer page (name, category, unit, unit cost TZS, stock
status). Orders already copy the price at ordering time; check and keep.

## Part 3: expenses

New tables `expense_categories` (8 main), `expense_subcategories` (seeded from
the prompt), `expense_items` (grows with custom entries). Expense gets plot,
quantity and unit, item, receipt attachments. Old categories:

| Old | New main category > subcategory | Review |
|---|---|---|
| Seed | Planting and crop establishment > Seed procurement | no |
| Fertilizer | Crop management > Fertilizer application | no |
| Pesticide | Crop management > Pesticide application | no |
| Labour | Labour and farm workforce > Casual labour | yes |
| Irrigation | Crop management > Irrigation | no |
| Transport | Post-harvest handling > Transportation to market | yes |
| Equipment | Farm infrastructure and equipment > Equipment maintenance | yes |
| Land rent | Farm administration > Land rent | no |
| Storage | Post-harvest handling > Storage | no |
| Other | none | yes |

"Review" rows are flagged "Needs review" in the list.

## Part 4: harvests and sales

Two pages. Harvests are batches with remaining stock in kg (weight per bag or
crate required). `sale_allocations` links a sale to one or more batches,
oldest first by default. Stock checks, edits and cancellations run in one
database function with row locks; a harvest with sales cannot be deleted.
Existing harvests in bags or crates without a weight are flagged.

## Part 5: profit and loss

One RPC that sums sales and expenses by farm, plot, crop and season for the
date range; received and owed shown apart; unsold stock separate; loan
interest as an expense, principal excluded; whole-farm expenses at farm level
only. PDF and Excel.

## Part 6: marketplace for buyers

Buyer portal with its own menu (only the pages specified), dashboard cards,
crop listings fed by unsold stock, inquiries (phone hidden until accepted),
purchase requests with ranked matching across several farmers, notifications,
My orders, Saved suppliers, Business profile, Settings. No online payments.

## Part 7: surveys

Table question type (author-defined typed columns, officer adds rows),
attachments on responses, survey reports in PDF and Excel.

## Part 8: activity log

Columns Date, Activity, Farmer, Farm, Plot size, Labour used; plot added to
the dialog; cost moves to Expenses.

## Part 9: demo plots

Tables for the plot, blocks, approvals, and each log in sections A to M.
ID `HDP-YYYY-0001`. Statuses Draft, Approved, Established, In progress,
Harvested, Closed; returned goes to Draft with comments. A database trigger
refuses activity rows before approval. Planned application dates from the
actual planting date plus DAP; visits every 14 days by default; photo rules;
costs from every section listed once in the plot's expenses; per-block yield,
change against control, cost per acre, revenue and gross margin; baseline
linked to Soil samples; PDF in the form's order with Swahili headings; money
kept out of farmer P&L.

---

## Android app

| Feature | What the app needs |
|---|---|
| Soil samples | Plot choice, several GPS points per sample |
| Expenses | Category, subcategory and item pickers, plot, quantity, receipt photo |
| Harvests and sales | Separate screens, batch picker, stock check before sending |
| Activities | Plot choice, labour used |
| Surveys | Table question, attachments |
| Demo plots | Registration, logs, visits with GPS, camera with time stamp, offline queue |
| Theme | DM Sans, no glows |

---

## Order of work

0 layout > 1 soil > 2 dealers > 3 expenses > 4 harvests and sales > 5 P&L >
6 buyers > 7 surveys > 8 activities > 9 demo plots > Android.
