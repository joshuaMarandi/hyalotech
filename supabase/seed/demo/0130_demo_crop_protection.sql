-- DEMO DATA ONLY. Do not load into production.
-- Example pesticide entries by active ingredient so the screens and scan
-- advice have data. Rates, pre-harvest intervals and registration numbers are
-- NOT taken from the register: the client must replace them with products
-- registered by the Tanzania Plant Health and Pesticides Authority (TPHPA)
-- before any advice reaches farmers.

insert into public.pesticides (name, active_ingredient, formulation, rate, phi_days, rei_hours, who_class, notes) values
  ('Emamectin benzoate 5% WG (example)', 'Emamectin benzoate', 'WG', 'Per label', 14, 12, 'II', 'Example entry; confirm against the TPHPA register'),
  ('Chlorantraniliprole 200 SC (example)', 'Chlorantraniliprole', 'SC', 'Per label', 14, 4, 'U', 'Example entry; confirm against the TPHPA register'),
  ('Mancozeb 80% WP (example)', 'Mancozeb', 'WP', 'Per label', 7, 24, 'U', 'Example entry; confirm against the TPHPA register'),
  ('Azoxystrobin 250 SC (example)', 'Azoxystrobin', 'SC', 'Per label', 7, 4, 'U', 'Example entry; confirm against the TPHPA register'),
  ('Imidacloprid 200 SL (example)', 'Imidacloprid', 'SL', 'Per label', 21, 12, 'II', 'Example entry; confirm against the TPHPA register'),
  ('Neem oil 1500 ppm (example)', 'Azadirachtin', 'EC', 'Per label', 0, 4, 'U', 'Example entry; confirm against the TPHPA register')
on conflict (name) do nothing;

insert into public.pesticide_targets (pesticide_id, library_id)
select p.id, l.id
from (values
  ('Emamectin benzoate 5% WG (example)', 'fall_armyworm'),
  ('Emamectin benzoate 5% WG (example)', 'tuta_absoluta'),
  ('Chlorantraniliprole 200 SC (example)', 'fall_armyworm'),
  ('Chlorantraniliprole 200 SC (example)', 'maize_stalk_borer'),
  ('Chlorantraniliprole 200 SC (example)', 'tuta_absoluta'),
  ('Mancozeb 80% WP (example)', 'tomato_late_blight'),
  ('Mancozeb 80% WP (example)', 'early_blight'),
  ('Mancozeb 80% WP (example)', 'bean_anthracnose'),
  ('Azoxystrobin 250 SC (example)', 'grey_leaf_spot'),
  ('Azoxystrobin 250 SC (example)', 'rice_blast'),
  ('Azoxystrobin 250 SC (example)', 'coffee_berry_disease'),
  ('Imidacloprid 200 SL (example)', 'aphids'),
  ('Imidacloprid 200 SL (example)', 'whiteflies'),
  ('Imidacloprid 200 SL (example)', 'bean_fly'),
  ('Neem oil 1500 ppm (example)', 'aphids'),
  ('Neem oil 1500 ppm (example)', 'whiteflies')
) t(pesticide, code)
join public.pesticides p on p.name = t.pesticide
join public.pest_library l on l.code = t.code
on conflict do nothing;
