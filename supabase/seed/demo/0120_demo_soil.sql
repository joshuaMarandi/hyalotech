-- DEMO DATA ONLY. Do not load into production.
-- Two laboratories, example Hyalofert products (clearly marked "(example)"
-- until the client supplies real product data), and soil samples on 70 demo
-- farms spread over every lab workflow stage, with plausible results for
-- the ones the lab has analysed. Deterministic and re-runnable: farms that
-- already have a sample are skipped.

insert into public.labs (name, region_id, phone, address) values
  ('Morogoro Soil Testing Laboratory (demo)', (select id from public.regions where name = 'Morogoro'), '+255 23 260 0000', 'Morogoro Municipal'),
  ('Northern Zone Agri Lab (demo)',           (select id from public.regions where name = 'Arusha'),   '+255 27 250 0000', 'Arusha City')
on conflict (name) do nothing;

insert into public.fertilizer_products (name, brand, kind, stage, composition, unit, pack_size, foliar_rate_per_ha, is_preferred, notes) values
  ('Hyalofert Planting (example)', 'Hyalofert', 'fertilizer', 'planting',     '{"n": 10, "p2o5": 26, "k2o": 10, "s": 5, "zn": 0.5}', 'kg', 50, null, true,
   'Example composition only; replace with the real product sheet'),
  ('Hyalofert Top (example)',      'Hyalofert', 'fertilizer', 'top_dressing', '{"n": 27, "s": 4, "ca": 4}',                         'kg', 50, null, true,
   'Example composition only; replace with the real product sheet'),
  ('Hyalofert Foliar Zn-B-Mg (example)', 'Hyalofert', 'foliar', 'foliar',     '{"zn": 5, "b": 2, "mg": 3}',                          'l',  1,  2,    true,
   'Example composition only; 2 l in 200 l of water per hectare')
on conflict (name) do nothing;

select setseed(0.4012);

do $$
declare
  f record;
  s public.soil_samples;
  n integer := 0;
  v_target integer;
  v_lab smallint;
  v_acid boolean;
  stages text[] := array['dispatched', 'received', 'in_analysis', 'results', 'verified', 'approved'];
begin
  perform set_config('hyalotech.sample_move', 'on', true);
  for f in
    select fp.id, fp.region_id, fp.lat, fp.lng, fp.created_at, r.name as region
    from public.farm_plots fp
    join public.regions r on r.id = fp.region_id
    where fp.deleted_at is null and fp.lat is not null
      and not exists (select 1 from public.soil_samples x where x.farm_id = fp.id)
    order by fp.farm_code
    limit 70
  loop
    n := n + 1;
    -- 0 = still collected; 1..6 = how far along the workflow the sample is.
    -- Most demo samples are approved so reports and recommendations have data.
    v_target := case when n % 10 = 0 then 0 when n % 10 in (1, 2) then (n % 6) + 1 else 6 end;
    v_lab := (select id from public.labs
              where name = case when f.region in ('Arusha', 'Manyara', 'Kilimanjaro') then 'Northern Zone Agri Lab (demo)'
                                else 'Morogoro Soil Testing Laboratory (demo)' end);
    -- Highland and rice-valley soils in the demo lean acid.
    v_acid := f.region in ('Iringa', 'Mbeya', 'Kilimanjaro') or random() < 0.3;

    insert into public.soil_samples (farm_id, sampled_on, depth_cm, lat, lng, gps_accuracy_m, notes)
    values (f.id, current_date - (5 + (n * 7) % 110), case when n % 4 = 0 then 30 else 20 end,
            round((f.lat + (random() - 0.5) * 0.0006)::numeric, 6), round((f.lng + (random() - 0.5) * 0.0006)::numeric, 6),
            round((3 + random() * 6)::numeric, 1),
            case when n % 5 = 0 then 'Composite of 10 cores across the plot' end)
    returning * into s;

    if v_target >= 1 then
      update public.soil_samples set status = 'dispatched', lab_id = v_lab, status_changed_at = now() where id = s.id;
    end if;
    if v_target >= 2 then
      update public.soil_samples set status = 'received', status_changed_at = now() where id = s.id;
    end if;
    if v_target >= 3 then
      update public.soil_samples set status = 'in_analysis', status_changed_at = now() where id = s.id;
    end if;
    if v_target >= 4 then
      insert into public.soil_results (sample_id, ph, organic_matter_pct, nitrogen_pct, phosphorus_mgkg, potassium_cmolkg,
                                       calcium_cmolkg, magnesium_cmolkg, cec_cmolkg, ec_dsm, micronutrients, texture,
                                       analysed_on, lab_reference)
      values (s.id,
              round((case when v_acid then 4.6 + random() * 1.2 else 5.6 + random() * 1.6 end)::numeric, 1),
              round((0.8 + random() * 3.2)::numeric, 2),
              round((0.06 + random() * 0.26)::numeric, 3),
              round((3 + random() * 30)::numeric, 1),
              round((0.12 + random() * 0.9)::numeric, 2),
              round((1.5 + random() * 8)::numeric, 1),
              round((0.3 + random() * 2.5)::numeric, 1),
              round((6 + random() * 18)::numeric, 1),
              round((0.05 + random() * 0.6)::numeric, 2),
              jsonb_build_object('s', round((4 + random() * 14)::numeric, 1), 'zn', round((0.3 + random() * 2.5)::numeric, 2),
                                 'b', round((0.15 + random() * 0.8)::numeric, 2)),
              (array['sandy_loam', 'loam', 'sandy_clay_loam', 'clay_loam', 'clay'])[1 + floor(random() * 5)::int],
              current_date - ((n * 7) % 100),
              'LAB-' || to_char(current_date, 'YY') || '-' || lpad(n::text, 4, '0'));
    end if;
    if v_target >= 5 then
      update public.soil_samples set status = 'verified', status_changed_at = now() where id = s.id;
    end if;
    if v_target >= 6 then
      update public.soil_samples set status = 'approved', status_changed_at = now() where id = s.id;
    end if;
  end loop;
  perform set_config('hyalotech.sample_move', 'off', true);
end
$$;
