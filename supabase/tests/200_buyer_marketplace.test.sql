-- Buyer marketplace (Part 6): listings capped by stock, verified marks, hidden phone,
-- matching across farmers, orders that record the sale, and buyers kept apart.
select tests.set('mf1', tests.create_user('farmer31@hyalo.test', 'farmer')::text);
select tests.set('mf2', tests.create_user('farmer32@hyalo.test', 'farmer')::text);
select tests.set('mb1', tests.create_user('buyer1@hyalo.test', 'buyer')::text);
select tests.set('mb2', tests.create_user('aggregator1@hyalo.test', 'aggregator')::text);
select tests.set('mag', tests.create_user('agro31@hyalo.test', 'agronomist')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id, phone)
  values ('Rehema Juma', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('mf1'), '+255700111222') returning id)
select tests.set('m1', id::text) from i;
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id, phone)
  values ('Juma Ally', 'male', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('mf2'), '+255700333444') returning id)
select tests.set('m2', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('m1'), 'maize', 2) returning id)
select tests.set('mp1', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('m2'), 'maize', 3) returning id)
select tests.set('mp2', id::text) from i;
with i as (insert into public.harvests (farmer_id, farm_id, harvested_on, quantity, unit, crop)
  values (tests.get('m1'), tests.get('mp1'), current_date - 10, 1000, 'kg', 'maize') returning id)
select tests.set('mh1', id::text) from i;
with i as (insert into public.harvests (farmer_id, farm_id, harvested_on, quantity, unit, crop)
  values (tests.get('m2'), tests.get('mp2'), current_date - 5, 800, 'kg', 'maize') returning id)
select tests.set('mh2', id::text) from i;

-- Farmer lists produce; ready-now cannot exceed unsold stock.
select tests.login(tests.get('mf1'));
select tests.throws($$insert into public.produce_listings (farmer_id, harvest_id, crop, quantity, unit, price_tzs, status, grade, moisture_pct)
  values (tests.get('m1'), tests.get('mh1'), 'maize', 1200, 'kg', 900, 'published', 'export', 13)$$, 'a ready-now listing cannot offer more than the unsold harvest');
with i as (insert into public.produce_listings (farmer_id, harvest_id, crop, quantity, unit, price_tzs, status, grade, moisture_pct, grade_verified_at)
  values (tests.get('m1'), tests.get('mh1'), 'maize', 1000, 'kg', 900, 'published', 'export', 13, now()) returning id)
select tests.set('ml1', id::text) from i;
select tests.ok((select grade_verified_at is null and listing_code like 'PL-%' and region_id is not null from public.produce_listings where id = tests.get('ml1')),
  'a farmer cannot mark the grade verified; code and location are filled in');
select tests.throws($$select public.verify_listing(tests.get('ml1'), true, true)$$, 'a farmer cannot verify a listing');
select tests.ok((select count(*) = 0 from public.produce_listings where farmer_id = tests.get('m2')), 'a farmer sees only their own listings');

select tests.login(tests.get('mf2'));
with i as (insert into public.produce_listings (farmer_id, harvest_id, crop, quantity, unit, price_negotiable, status, grade, moisture_pct)
  values (tests.get('m2'), tests.get('mh2'), 'maize', 800, 'kg', true, 'published', 'A', 15) returning id)
select tests.set('ml2', id::text) from i;
with i as (insert into public.produce_listings (farmer_id, crop, quantity, unit, price_tzs, status, availability, available_from)
  values (tests.get('m2'), 'maize', 5, 'mt', 850, 'draft', 'future', current_date + 90) returning id)
select tests.set('ml3', id::text) from i;

-- Agronomist verifies; a later change of grade drops the mark.
select tests.login(tests.get('mag'));
select public.verify_listing(tests.get('ml1'), true, true);
select tests.ok((select grade_verified_at is not null and moisture_verified_at is not null from public.produce_listings where id = tests.get('ml1')), 'the agronomist verifies grade and moisture');
select tests.login(tests.get('mf1'));
update public.produce_listings set description = 'Clean, dried' where id = tests.get('ml1');
select tests.ok((select grade_verified_at is not null from public.produce_listings where id = tests.get('ml1')), 'an unrelated edit keeps the verified mark');

-- Buyer sees published listings only, without the phone.
select tests.login(tests.get('mb1'));
insert into public.buyer_profiles (profile_id, business_name, buyer_type) values (tests.get('mb1'), 'Coast Grain Exporters', 'exporter');
select tests.ok((select count(*) = 2 from public.produce_listings_list), 'a buyer sees the two published listings, not the draft');
select tests.ok((select count(*) = 0 from public.farmers), 'a buyer cannot read farmer records');
select tests.throws($$insert into public.produce_listings (farmer_id, crop, quantity, unit, price_tzs) values (tests.get('m1'), 'maize', 10, 'kg', 1)$$, 'a buyer cannot create listings');
with i as (insert into public.produce_inquiries (listing_id, message, quantity_kg) values (tests.get('ml1'), 'Can you deliver to Dar?', 500) returning id)
select tests.set('mi1', id::text) from i;
select tests.ok((select farmer_phone is null from public.produce_inquiries_list where id = tests.get('mi1')), 'the phone is hidden before the farmer accepts');
select tests.throws($$select public.respond_inquiry(tests.get('mi1'), true)$$, 'a buyer cannot accept their own inquiry');

select tests.login(tests.get('mf1'));
select tests.ok((select count(*) >= 1 from public.notifications where kind = 'produce_inquiry'), 'the farmer is told about the inquiry');
select public.respond_inquiry(tests.get('mi1'), true, 'Yes, from next week');
select tests.login(tests.get('mb1'));
select tests.ok((select farmer_phone = '+255700111222' from public.produce_inquiries_list where id = tests.get('mi1')), 'the phone shows once the inquiry is accepted');

-- Purchase request matched across two farmers, best first.
with i as (insert into public.purchase_requests (crop, quantity, unit, grade, max_moisture_pct, delivery_location, negotiable, delivery_to)
  values ('maize', 1.5, 'mt', 'export', 13.5, 'Dar es Salaam', true, current_date + 60) returning id)
select tests.set('mr1', id::text) from i;
select tests.ok((select request_code like 'PR-%' and buyer_type = 'exporter' from public.purchase_requests where id = tests.get('mr1')), 'the request takes a code and the buyer type');
select tests.ok((select listing_id = tests.get('ml1') and matched_kg = 1000 from public.request_matches_list where request_id = tests.get('mr1') and rank = 1),
  'the export-grade, verified, dry listing ranks first');
select tests.ok((select matched_kg = 500 from public.request_matches_list where request_id = tests.get('mr1') and listing_id = tests.get('ml2')),
  'a second farmer makes up the rest');
select tests.ok((select matched_kg = 1500 and match_count = 2 from public.purchase_requests_list where id = tests.get('mr1')), 'total matched equals the amount requested');
select tests.ok((select count(*) >= 1 from public.notifications where kind = 'request_match'), 'the buyer is told about the matches');

-- The other buyer sees none of it.
select tests.login(tests.get('mb2'));
select tests.ok((select count(*) = 0 from public.purchase_requests) and (select count(*) = 0 from public.request_matches)
  and (select count(*) = 0 from public.produce_inquiries_list), 'another buyer cannot read this buyer''s requests, matches or inquiries');
select tests.throws($$update public.purchase_requests set quantity = 1 where id = tests.get('mr1') returning 1/0$$, 'another buyer cannot change the request');

-- Orders: capped by availability, completed into a sale.
select tests.login(tests.get('mb1'));
select tests.throws($$insert into public.produce_orders (listing_id, quantity_kg, price_tzs_per_kg) values (tests.get('ml1'), 1100, 900)$$, 'an order cannot exceed what the listing has');
with i as (insert into public.produce_orders (listing_id, quantity_kg, price_tzs_per_kg, request_id) values (tests.get('ml1'), 400, 900, tests.get('mr1')) returning id)
select tests.set('mo1', id::text) from i;
select tests.ok((select public.listing_available_kg(tests.get('ml1')) = 600), 'a pending order holds its quantity');
select tests.throws($$select public.set_produce_order_status(tests.get('mo1'), 'confirmed')$$, 'a buyer cannot confirm their own order');
update public.produce_orders set status = 'completed' where id = tests.get('mo1');
select tests.ok((select status = 'pending' from public.produce_orders where id = tests.get('mo1')), 'the status cannot be changed directly');

select tests.login(tests.get('mf1'));
select public.set_produce_order_status(tests.get('mo1'), 'confirmed');
select public.set_produce_order_status(tests.get('mo1'), 'delivered');
select tests.throws($$select public.set_produce_order_status(tests.get('mo1'), 'completed')$$, 'the farmer does not complete the order; the buyer does');
select tests.login(tests.get('mb1'));
select public.set_produce_order_status(tests.get('mo1'), 'completed');
select tests.logout();
select tests.ok((select s.quantity_kg = 400 and s.amount_tzs = 360000 and s.buyer = 'Coast Grain Exporters'
                 from public.produce_orders o join public.harvest_sales s on s.id = o.sale_id where o.id = tests.get('mo1')),
  'completing the order records the sale');
select tests.ok((select public.harvest_remaining_kg(tests.get('mh1')) = 600), 'the sale takes the stock from the harvest');
select tests.ok((select public.listing_available_kg(tests.get('ml1')) = 600), 'the listing now offers what is left');

select tests.login(tests.get('mb1'));
select tests.ok((select (public.buyer_dashboard() ->> 'completed')::int = 1 and (public.buyer_dashboard() ->> 'procurement_tzs')::numeric = 360000
                 and (public.buyer_dashboard() ->> 'open_requests')::int = 1), 'the dashboard counts the buyer''s own orders and requests');
select tests.ok((select (public.buyer_dashboard() ->> 'completed_kg')::numeric > 0
                 and jsonb_array_length(public.buyer_dashboard() -> 'monthly') = 6
                 and jsonb_array_length(public.buyer_dashboard() -> 'my_by_crop') >= 1
                 and (public.buyer_dashboard() ->> 'aggregators') is not null),
  'the dashboard gives volumes by month and crop, and the aggregator count (0043)');
insert into public.saved_suppliers (farmer_id) values (tests.get('m2'));
select tests.ok((select saved from public.suppliers_list where farmer_id = tests.get('m2')), 'a buyer saves a supplier');
select tests.login(tests.get('mb2'));
select tests.ok((select count(*) = 0 from public.saved_suppliers) and (select (public.buyer_dashboard() ->> 'completed')::int = 0),
  'saved suppliers and procurement figures are per buyer');
select tests.logout();
