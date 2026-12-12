-- Price references, dealers, products, orders and financial provider linkage.
select tests.set('mfm', tests.create_user('farmer41@hyalo.test', 'farmer')::text);
select tests.set('mfm2', tests.create_user('farmer42@hyalo.test', 'farmer')::text);
select tests.set('mdl', tests.create_user('dealer41@hyalo.test', 'agro_dealer')::text);
select tests.set('mdl2', tests.create_user('dealer42@hyalo.test', 'agro_dealer')::text);
select tests.set('mad', tests.create_user('admin41@hyalo.test', 'admin')::text);
select tests.set('mfs', tests.create_user('bank41@hyalo.test', 'financial_provider')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Asha Juma', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('mfm')) returning id, farmer_code)
select tests.set('mf1', id::text), tests.set('mf1code', farmer_code) from i;

------------------------------------------------------------------------------
select tests.login(tests.get('mad'));
insert into public.price_references (kind, name, pack_size, pack_unit, price_tzs, effective_from)
values ('fertilizer', 'Urea', 50, 'kg', 75000, current_date - 30);
with i as (insert into public.agro_dealers (business_name, owner_profile_id, lat, lng, phone)
  values ('Kilosa Agro Shop', tests.get('mdl'), -6.83, 36.98, '+255712000001') returning id, dealer_code)
select tests.set('md1', id::text), tests.ok(dealer_code like 'HF-D-%', 'an admin adds a dealer; it gets an ID') from i;
with i as (insert into public.agro_dealers (business_name, owner_profile_id, lat, lng) values ('Far Shop', tests.get('mdl2'), -3.4, 36.7) returning id)
select tests.set('md2', id::text) from i;
select tests.throws($$insert into public.agro_dealers (business_name, owner_profile_id) values ('Bad', tests.get('mfm'))$$,
  'a dealer owner must have the Agro-dealer role');
with i as (insert into public.financial_providers (name, kind, owner_profile_id, services) values ('Kilimo Bank', 'bank', tests.get('mfs'), '{loan}') returning id)
select tests.set('mp1', id::text) from i;

select tests.login(tests.get('mdl'));
with i as (insert into public.dealer_products (dealer_id, name, category, pack_size, pack_unit, price_tzs)
  values (tests.get('md1'), 'Urea 50 kg', 'fertilizer', 50, 'kg', 78000) returning id)
select tests.set('mpr1', id::text) from i;
with i as (insert into public.dealer_products (dealer_id, name, category, price_tzs, in_stock)
  values (tests.get('md1'), 'Knapsack sprayer', 'equipment', 65000, false) returning id)
select tests.set('mpr2', id::text) from i;
select tests.ok((select count(*) = 1 from public.agro_dealers), 'a dealer sees only their own shop');
select tests.throws($$update public.agro_dealers set status = 'suspended' where id = tests.get('md1')$$,
  'a dealer cannot change their own shop status');
select tests.throws($$insert into public.dealer_products (dealer_id, name, category, price_tzs) values (tests.get('md2'), 'Seed', 'seed', 1000)$$,
  'a dealer cannot add products to another shop');

select tests.login(tests.get('mfm'));
select tests.ok((select count(*) = 1 from public.price_references_list where is_current), 'a farmer sees current price references');
select tests.ok((select count(*) = 2 from public.dealer_products), 'a farmer browses the catalogue');
select tests.ok((select dealer_code from public.dealers_near(-6.8, 37.0) limit 1) = (select dealer_code from public.agro_dealers where id = tests.get('md1')),
  'the nearest dealer comes first');
select tests.throws($$select public.place_order(tests.get('mf1'), tests.get('md1'), jsonb_build_array(jsonb_build_object('product_id', tests.get('mpr2'), 'quantity', 1)))$$,
  'an out-of-stock product cannot be ordered');
select tests.set('mo1', public.place_order(tests.get('mf1'), tests.get('md1'),
  jsonb_build_array(jsonb_build_object('product_id', tests.get('mpr1'), 'quantity', 2)), 'mobile_money')::text);
select tests.ok((select order_code like 'HF-O-%' and status = 'placed' and total_tzs = 156000 from public.orders where id = tests.get('mo1')),
  'a farmer places an order priced from the catalogue');
update public.orders set status = 'accepted' where id = tests.get('mo1');
select tests.ok((select status = 'placed' from public.orders where id = tests.get('mo1')), 'a farmer cannot move the order on');

select tests.login(tests.get('mfm2'));
select tests.ok((select count(*) = 0 from public.orders_list), 'another farmer does not see the order');
select tests.throws($$select public.place_order(tests.get('mf1'), tests.get('md1'), jsonb_build_array(jsonb_build_object('product_id', tests.get('mpr1'), 'quantity', 1)))$$,
  'another farmer cannot order for this farmer');

select tests.login(tests.get('mdl2'));
select tests.ok((select count(*) = 0 from public.orders_list), 'another dealer does not see the order');

select tests.login(tests.get('mdl'));
select tests.ok((select farmer_name = 'Asha Juma' from public.orders_list where id = tests.get('mo1')), 'the dealer sees who ordered');
select tests.throws($$update public.orders set status = 'completed' where id = tests.get('mo1')$$, 'an order cannot skip steps');
update public.orders set status = 'accepted' where id = tests.get('mo1');
update public.orders set status = 'prepared', payment_status = 'paid' where id = tests.get('mo1');
update public.orders set status = 'completed', total_tzs = 1 where id = tests.get('mo1');
select tests.ok((select status = 'completed' and payment_status = 'paid' and completed_at is not null and total_tzs = 156000 from public.orders where id = tests.get('mo1')),
  'the dealer accepts, prepares and completes the order, and records payment; the total cannot be changed');

select tests.login(tests.get('mfm'));
select tests.set('mo2', public.place_order(tests.get('mf1'), tests.get('md1'), jsonb_build_array(jsonb_build_object('product_id', tests.get('mpr1'), 'quantity', 1)))::text);
select public.cancel_order(tests.get('mo2'));
select tests.ok((select status = 'cancelled' from public.orders where id = tests.get('mo2')), 'a farmer cancels an order not yet prepared');

------------------------------------------------------------------------------
-- Financial provider linkage
select tests.login(tests.get('mfs'));
select tests.ok((select count(*) = 0 from public.farmers), 'an institution cannot read farmers before consent');
select tests.set('ml1', public.request_linkage(tests.get('mp1'), current_setting('tests.mf1code'), 'loan', 'Season input loan')::text);
select tests.ok((select farmer_name is null and farmer_code = current_setting('tests.mf1code') from public.linkage_requests_list where id = tests.get('ml1')),
  'a pending request shows only the farmer ID to the institution');
select tests.throws($$select public.decide_linkage(tests.get('ml1'), 'consented')$$, 'the institution cannot consent for the farmer');

select tests.login(tests.get('mfm'));
select tests.ok((select count(*) = 1 from public.linkage_requests_list where can_answer), 'the farmer sees the request and can answer it');
select public.decide_linkage(tests.get('ml1'), 'consented');

select tests.login(tests.get('mfs'));
select tests.ok((select count(*) = 1 from public.farmers) and (select farmer_name = 'Asha Juma' from public.linkage_requests_list where id = tests.get('ml1')),
  'after consent the institution can read the farmer');

select tests.login(tests.get('mfm'));
select public.decide_linkage(tests.get('ml1'), 'revoked');
select tests.login(tests.get('mfs'));
select tests.ok((select count(*) = 0 from public.farmers), 'revoking the link removes the access');
select tests.logout();
