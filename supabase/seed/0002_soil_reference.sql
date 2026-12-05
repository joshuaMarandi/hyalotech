-- Seed: starting crop requirements and generic fertilizer and lime products
-- for the soil calculator (web/src/lib/soil/engine.ts).
--
-- The thresholds and rates are general East African starting values, NOT
-- confirmed agronomy. The Hyalosustainers agronomist must review and edit them
-- under Soil > Crop requirements before recommendations go to farmers
-- (docs/decisions.md D-034). Rows are only inserted when missing, so edits
-- made in the app are never overwritten.
--
-- Units: pH; organic matter and total N in %; available P in mg/kg (Olsen or
-- Bray, as reported by the lab); K, Ca, Mg in cmol(+)/kg; S, Zn, B in mg/kg;
-- EC in dS/m. Apply rates are kg nutrient per hectare (lime: kg CaCO3/ha).

create temporary table soil_crop_rates (
  crop text, ph_min numeric, ph_max numeric, n numeric, p2o5 numeric, k2o numeric
) on commit drop;

insert into soil_crop_rates values
  ('maize',        5.5, 7.0, 120,  60,  40),
  ('rice',         5.0, 6.5, 100,  40,  40),
  ('beans',        5.8, 7.0,  20,  40,  30),
  ('tomato',       6.0, 7.0, 150,  80, 120),
  ('onion',        6.0, 7.0, 120,  60,  90),
  ('sunflower',    6.0, 7.5,  60,  40,  40),
  ('cassava',      5.0, 6.5,  60,  30,  90),
  ('sorghum',      5.5, 7.5,  80,  40,  30),
  ('groundnut',    5.8, 7.0,  20,  40,  30),
  ('irish_potato', 5.0, 6.5, 120,  90, 120),
  ('sweet_potato', 5.5, 6.5,  50,  40,  90),
  ('sesame',       5.5, 7.5,  50,  30,  30),
  ('cotton',       5.8, 7.5,  80,  40,  40),
  ('coffee',       5.2, 6.5, 150,  40, 120),
  ('cashew',       5.0, 6.5,  80,  30,  60),
  ('banana',       5.5, 7.0, 200,  60, 300),
  ('avocado',      5.5, 7.0, 100,  40,  80),
  ('cabbage',      6.0, 7.5, 150,  80, 100);

-- Deficient gets the full rate, low three quarters, optimal half (maintenance);
-- high soils get a quarter of the N rate and no P or K.
insert into public.crop_requirements
  (crop, parameter, unit, deficient_below, optimal_min, optimal_max, apply_nutrient,
   apply_deficient, apply_low, apply_optimal, apply_high, notes)
select c.crop, x.parameter, x.unit, x.deficient_below, x.optimal_min, x.optimal_max, x.apply_nutrient,
       x.apply_deficient, x.apply_low, x.apply_optimal, x.apply_high, 'Starting value, to be confirmed by the agronomist'
from soil_crop_rates c
join public.crops k on k.code = c.crop
cross join lateral (values
  ('ph',             'pH',      c.ph_min - 0.5, c.ph_min, c.ph_max, 'lime', 2000::numeric, 1000::numeric, 0::numeric, 0::numeric),
  ('organic_matter', '%',       1.0,  2.0,  5.0,  null,  0, 0, 0, 0),
  ('nitrogen',       '%',       0.1,  0.2,  0.5,  'n',    c.n, round(c.n * 0.75), round(c.n * 0.5), round(c.n * 0.25)),
  ('phosphorus',     'mg/kg',   7,    15,   30,   'p2o5', c.p2o5, round(c.p2o5 * 0.75), round(c.p2o5 * 0.5), 0),
  ('potassium',      'cmol/kg', 0.2,  0.4,  1.2,  'k2o',  c.k2o, round(c.k2o * 0.75), round(c.k2o * 0.5), 0),
  ('calcium',        'cmol/kg', 2,    4,    10,   null,  0, 0, 0, 0),
  ('magnesium',      'cmol/kg', 0.5,  1,    3,    'mg',   20, 10, 0, 0),
  ('sulphur',        'mg/kg',   5,    10,   20,   null,  0, 0, 0, 0),
  ('zinc',           'mg/kg',   0.5,  1,    3,    'zn',   5, 3, 0, 0),
  ('boron',          'mg/kg',   0.2,  0.5,  1,    'b',    1, 0.5, 0, 0),
  ('ec',             'dS/m',    null, 0,    2,    null,  0, 0, 0, 0)
) as x(parameter, unit, deficient_below, optimal_min, optimal_max, apply_nutrient,
       apply_deficient, apply_low, apply_optimal, apply_high)
on conflict (crop, parameter) do nothing;

-- Generic products sold across Tanzania. Brand products (Hyalofert) are added
-- by the client in the app; see the demo seed for examples.
insert into public.fertilizer_products (name, kind, stage, composition, unit, pack_size, notes) values
  ('Agricultural lime',         'lime',       'pre_planting', '{"caco3": 80, "ca": 32}',            'kg', 50, 'Broadcast and work into the soil 3 to 4 weeks before planting'),
  ('Dolomitic lime',            'lime',       'pre_planting', '{"caco3": 90, "ca": 21, "mg": 12}',  'kg', 50, 'Use where magnesium is also low'),
  ('DAP (18-46-0)',             'fertilizer', 'planting',     '{"n": 18, "p2o5": 46}',              'kg', 50, null),
  ('TSP (0-46-0)',              'fertilizer', 'planting',     '{"p2o5": 46, "ca": 13}',             'kg', 50, null),
  ('NPK 17-17-17',              'fertilizer', 'planting',     '{"n": 17, "p2o5": 17, "k2o": 17}',   'kg', 50, null),
  ('MOP (0-0-60)',              'fertilizer', 'planting',     '{"k2o": 60}',                        'kg', 50, null),
  ('Urea (46-0-0)',             'fertilizer', 'top_dressing', '{"n": 46}',                          'kg', 50, 'Cover with soil after application to limit losses'),
  ('CAN (26-0-0)',              'fertilizer', 'top_dressing', '{"n": 26, "ca": 8}',                 'kg', 50, null),
  ('Sulphate of ammonia (21-0-0 +24S)', 'fertilizer', 'top_dressing', '{"n": 21, "s": 24}',         'kg', 50, 'Acidifying; avoid on very acid soils')
on conflict (name) do nothing;
