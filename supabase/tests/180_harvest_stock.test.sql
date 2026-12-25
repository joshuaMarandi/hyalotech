-- Harvest batches, stock and sales across batches (Part 4).
select tests.set('hfm', tests.create_user('farmer19@hyalo.test', 'farmer')::text);
select tests.set('hfm2', tests.create_user('farmer20@hyalo.test', 'farmer')::text);
select tests.set('had', tests.create_user('admin20@hyalo.test', 'admin')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Rehema Omari', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('hfm')) returning id)
select tests.set('hf1', id::text) from i;
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Ali Hamisi', 'male', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('hfm2')) returning id)
select tests.set('hf2', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('hf1'), 'maize', 2) returning id)
select tests.set('hp1', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('hf2'), 'maize', 1) returning id)
select tests.set('hp2', id::text) from i;

select tests.login(tests.get('hfm'));
with i as (insert into public.harvests (farmer_id, farm_id, harvested_on, quantity, unit, grade)
  values (tests.get('hf1'), tests.get('hp1'), '2026-06-01', 1000, 'kg', 'A') returning id, quantity_kg)
select tests.set('hb1', id::text), tests.ok(quantity_kg = 1000, 'a harvest in kg keeps its kg') from i;
with i as (insert into public.harvests (farmer_id, farm_id, harvested_on, quantity, unit, weight_per_unit_kg)
  values (tests.get('hf1'), tests.get('hp1'), '2026-07-01', 10, 'bags', 90) returning id, quantity_kg)
select tests.set('hb2', id::text), tests.ok(quantity_kg = 900, 'bags are turned into kg with the weight per bag') from i;
with i as (insert into public.harvests (farmer_id, farm_id, harvested_on, quantity, unit)
  values (tests.get('hf1'), tests.get('hp1'), '2026-07-02', 5, 'crates') returning id)
select tests.set('hb3', id::text) from i;
select tests.ok((select needs_weight from public.harvests_list where id = tests.get('hb3')::uuid), 'crates without a weight are flagged');

-- Done-means: harvest 1,000 kg, sell 400 kg, 600 kg remain; 700 kg more is refused.
select tests.set('hs1', public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-06-10', 'quantity', 400, 'unit', 'kg', 'unit_price_tzs', 800, 'buyer', 'Mama Lishe'),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb1'), 'quantity_kg', 400)))::text);
select tests.ok((select remaining_kg = 600 and sold_kg = 400 and sold_amount_tzs = 320000 from public.harvests_list where id = tests.get('hb1')::uuid),
  'after selling 400 kg of 1,000 kg, 600 kg remain');
select tests.throws($$select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-06-11', 'quantity', 700, 'unit', 'kg', 'unit_price_tzs', 800),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb1'), 'quantity_kg', 700)))$$,
  'selling 700 kg more from that batch is refused');
select tests.ok((select count(*) = 1 from public.harvest_sales where deleted_at is null), 'the refused sale left nothing behind');

-- One sale across two batches.
select tests.set('hs2', public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-07-05', 'quantity', 10, 'unit', 'bags', 'weight_per_unit_kg', 100,
                     'unit_price_tzs', 70000, 'payment_status', 'partial', 'amount_paid_tzs', 300000, 'sale_point', 'market', 'sale_type', 'wholesale'),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb1'), 'quantity_kg', 600),
                    jsonb_build_object('harvest_id', tests.get('hb2'), 'quantity_kg', 400)))::text);
select tests.ok((select remaining_kg = 0 from public.harvests_list where id = tests.get('hb1')::uuid)
  and (select remaining_kg = 500 from public.harvests_list where id = tests.get('hb2')::uuid), 'a sale can draw from two batches');
select tests.ok((select amount_tzs = 700000 and amount_owed_tzs = 400000 and batch_count = 2 from public.harvest_sales_list where id = tests.get('hs2')::uuid),
  'a partly paid sale shows what is still owed');
select tests.throws($$select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-07-05', 'quantity', 100, 'unit', 'kg', 'unit_price_tzs', 700),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb2'), 'quantity_kg', 50)))$$,
  'batches must add up to the sale');
select tests.throws($$select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-07-05', 'quantity', 1, 'unit', 'crates', 'unit_price_tzs', 700),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb3'), 'quantity_kg', 20)))$$,
  'a batch without a weight cannot be sold from');
select tests.throws($$select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-07-05', 'quantity', 10, 'unit', 'kg', 'unit_price_tzs', 700, 'payment_status', 'partial', 'amount_paid_tzs', 9000),
  '[]'::jsonb)$$, 'a partial payment above the total is refused');

-- Oldest first, and what is left.
select tests.ok((select array_agg(id order by harvested_on) = array[tests.get('hb1')::uuid, tests.get('hb2')::uuid]
  from public.harvest_batches_available(tests.get('hf1')::uuid)), 'available batches come oldest first');
select tests.ok((select remaining_kg = 600 from public.harvest_batches_available(tests.get('hf1')::uuid, null, tests.get('hs2')::uuid) where id = tests.get('hb1')::uuid),
  'when editing a sale its own quantity counts as available');

-- Editing a sale gives back and takes again.
select public.save_harvest_sale(
  jsonb_build_object('id', tests.get('hs1'), 'farmer_id', tests.get('hf1'), 'sold_on', '2026-06-10', 'quantity', 300, 'unit', 'kg', 'unit_price_tzs', 800),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb1'), 'quantity_kg', 300)));
select tests.ok((select remaining_kg = 100 from public.harvests_list where id = tests.get('hb1')::uuid), 'lowering a sale restores stock');

-- Cancelling a sale restores stock; restoring it takes it again.
select public.cancel_harvest_sale(tests.get('hs2')::uuid);
select tests.ok((select remaining_kg = 700 from public.harvests_list where id = tests.get('hb1')::uuid)
  and (select remaining_kg = 900 from public.harvests_list where id = tests.get('hb2')::uuid), 'cancelling a sale restores stock');
select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf1'), 'sold_on', '2026-07-06', 'quantity', 700, 'unit', 'kg', 'unit_price_tzs', 800),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb1'), 'quantity_kg', 700)));
select tests.login(tests.get('had'));
select tests.throws($$update public.harvest_sales set deleted_at = null where id = tests.get('hs2')::uuid$$,
  'a cancelled sale cannot come back when its stock was sold since');
select tests.login(tests.get('hfm'));

-- Harvest edits.
select tests.throws($$select public.delete_harvest(tests.get('hb1')::uuid)$$, 'a harvest with sales cannot be deleted');
select tests.throws($$update public.harvests set quantity = 500 where id = tests.get('hb1')::uuid$$, 'a harvest cannot drop below what was sold');
select public.delete_harvest(tests.get('hb3')::uuid);
select tests.ok((select count(*) = 0 from public.harvests where id = tests.get('hb3')::uuid), 'a harvest without sales can be deleted');

-- Older screens: a sale with only harvest_id still draws from stock.
insert into public.harvest_sales (farmer_id, harvest_id, sold_on, quantity, unit, unit_price_tzs) values (tests.get('hf1'), tests.get('hb2'), '2026-07-08', 2, 'bags', 60000);
select tests.ok((select remaining_kg = 720 from public.harvests_list where id = tests.get('hb2')::uuid), 'a sale saved the old way takes the harvest weight and stock');
select tests.throws($$insert into public.harvest_sales (farmer_id, harvest_id, sold_on, quantity, unit, unit_price_tzs) values (tests.get('hf1'), tests.get('hb2'), '2026-07-08', 9, 'bags', 60000)$$,
  'a sale saved the old way cannot oversell either');

select tests.login(tests.get('hfm2'));
select tests.ok((select count(*) = 0 from public.sale_allocations), 'another farmer sees no allocations');
select tests.throws($$select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('hf2'), 'sold_on', '2026-07-05', 'quantity', 10, 'unit', 'kg', 'unit_price_tzs', 700),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('hb2'), 'quantity_kg', 10)))$$,
  'a farmer cannot sell from another farmer''s harvest');
select tests.throws($$select public.cancel_harvest_sale(tests.get('hs1')::uuid)$$, 'a farmer cannot cancel another farmer''s sale');
select tests.logout();
