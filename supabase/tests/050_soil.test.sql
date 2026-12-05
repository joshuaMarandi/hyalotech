-- Soil samples, the lab workflow, results and recommendations.
select tests.set('sad', tests.create_user('admin6@hyalo.test', 'admin')::text);
select tests.set('sfo', tests.create_user('officer6@hyalo.test', 'field_officer', 'Morogoro')::text);
select tests.set('sfo2', tests.create_user('officer7@hyalo.test', 'field_officer', 'Arusha')::text);
select tests.set('slt', tests.create_user('lab6@hyalo.test', 'lab_technician')::text);
select tests.set('slt2', tests.create_user('lab7@hyalo.test', 'lab_technician')::text);
select tests.set('sag', tests.create_user('agro6@hyalo.test', 'agronomist')::text);
select tests.set('sfm', tests.create_user('farmer6@hyalo.test', 'farmer')::text);

-- Farmer with a login, assigned to officer sfo.
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Zawadi Mbena', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('sfm')) returning id)
select tests.set('sf1', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('sf1') from public.field_officers where profile_id = tests.get('sfo');
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('sf1'), 'maize', 2) returning id)
select tests.set('sp1', id::text) from i;

insert into public.labs (name) values ('Sokoine Soil Lab (test)'), ('Mlingano Lab (test)');
insert into public.lab_members (lab_id, profile_id)
values ((select id from public.labs where name = 'Sokoine Soil Lab (test)'), tests.get('slt')),
       ((select id from public.labs where name = 'Mlingano Lab (test)'), tests.get('slt2'));

------------------------------------------------------------------------------
-- Collection by the field officer
------------------------------------------------------------------------------
select tests.login(tests.get('sfo'));
with i as (insert into public.soil_samples (farm_id, depth_cm, lat, lng, status, lab_id)
  values (tests.get('sp1'), 20, -6.83, 37.0, 'approved', 1) returning id)
select tests.set('ss1', id::text) from i;
select tests.ok((select sample_code ~ '^HF-S-[0-9]{6}$' and status = 'collected' and lab_id is null
                   and farmer_id = tests.get('sf1') and collected_by = tests.get('sfo')
                 from public.soil_samples where id = tests.get('ss1')),
  'a new sample gets an HF-S code, starts as collected and takes its farmer from the farm');
select tests.ok((select count(*) = 1 from public.sample_status_history where sample_id = tests.get('ss1') and to_status = 'collected'),
  'the first status is recorded in the history');
select tests.throws($$select public.move_sample(tests.get('ss1'), 'dispatched', null, (select id from public.labs where name = 'Sokoine Soil Lab (test)'))$$,
  'a field officer cannot dispatch samples');

select tests.login(tests.get('sfo2'));
select tests.ok((select count(*) = 0 from public.soil_samples where id = tests.get('ss1')), 'another officer does not see the sample');
select tests.throws($$insert into public.soil_samples (farm_id) values (tests.get('sp1'))$$,
  'an officer cannot take samples on a farm outside their assignment');

------------------------------------------------------------------------------
-- Lab workflow
------------------------------------------------------------------------------
select tests.login(tests.get('slt'));
select tests.ok((select count(*) = 0 from public.soil_samples where id = tests.get('ss1')),
  'a lab technician does not see samples before they are dispatched to their lab');

select tests.login(tests.get('sag'));
select tests.throws($$select public.move_sample(tests.get('ss1'), 'dispatched')$$, 'dispatch needs a laboratory');
select tests.throws($$update public.soil_samples set status = 'approved' where id = tests.get('ss1')$$,
  'status cannot be set directly');
select public.move_sample(tests.get('ss1'), 'dispatched', 'Courier 12', (select id from public.labs where name = 'Sokoine Soil Lab (test)'));
select tests.throws($$select public.move_sample(tests.get('ss1'), 'approved')$$, 'steps cannot be skipped');

select tests.login(tests.get('slt2'));
select tests.ok((select count(*) = 0 from public.soil_samples where id = tests.get('ss1')), 'another lab does not see the sample');
select tests.throws($$select public.move_sample(tests.get('ss1'), 'received')$$, 'another lab cannot receive the sample');

select tests.login(tests.get('slt'));
select tests.ok((select count(*) = 1 from public.soil_samples where id = tests.get('ss1')), 'the lab sees a sample dispatched to it');
select tests.throws($$insert into public.soil_results (sample_id, ph) values (tests.get('ss1'), 6.1)$$,
  'results cannot be entered before the lab receives the sample');
select public.move_sample(tests.get('ss1'), 'received');
select public.move_sample(tests.get('ss1'), 'in_analysis');
insert into public.soil_results (sample_id, ph, organic_matter_pct, nitrogen_pct, phosphorus_mgkg, potassium_cmolkg, texture, analysed_on)
values (tests.get('ss1'), 5.2, 1.8, 0.09, 8.5, 0.21, 'sandy_clay_loam', current_date);
select tests.ok((select status = 'results_uploaded' from public.soil_samples where id = tests.get('ss1')),
  'saving results moves the sample to results uploaded');
select tests.throws($$select public.move_sample(tests.get('ss1'), 'verified')$$, 'a lab technician cannot verify results');

select tests.login(tests.get('sfm'));
select tests.ok((select count(*) = 0 from public.soil_results where sample_id = tests.get('ss1')),
  'the farmer does not see results before approval');

select tests.login(tests.get('sag'));
select tests.throws($$select public.move_sample(tests.get('ss1'), 'in_analysis')$$, 'sending results back needs a reason');
select public.move_sample(tests.get('ss1'), 'verified');
select tests.throws($$update public.soil_results set ph = 6.5 where sample_id = tests.get('ss1')$$,
  'verified results are locked');
select public.move_sample(tests.get('ss1'), 'approved');
select tests.ok((select count(*) = 7 from public.sample_status_history where sample_id = tests.get('ss1')),
  'every step is in the status history');

select tests.login(tests.get('sfm'));
select tests.ok((select count(*) = 1 from public.soil_results where sample_id = tests.get('ss1')),
  'the farmer sees approved results');

------------------------------------------------------------------------------
-- Crop requirements and products
------------------------------------------------------------------------------
select tests.throws($$insert into public.crop_requirements (crop, parameter, unit, optimal_min, optimal_max) values ('maize', 'zinc', 'mg/kg', 1, 3)$$,
  'a farmer cannot change crop requirements');
select tests.login(tests.get('sag'));
select tests.throws($$insert into public.crop_requirements (crop, parameter, unit, deficient_below, optimal_min, optimal_max) values ('maize', 'zinc', 'mg/kg', 2, 1, 3)$$,
  'deficient threshold must not exceed the optimal minimum');
insert into public.crop_requirements (crop, parameter, unit, deficient_below, optimal_min, optimal_max)
values ('maize', 'zinc', 'mg/kg', 0.5, 1, 3)
on conflict (crop, parameter) do update set optimal_min = excluded.optimal_min;

------------------------------------------------------------------------------
-- Recommendations
------------------------------------------------------------------------------
with i as (insert into public.recommendations (farm_id, sample_id, crop, area_ha, planting_date, engine, explanation, status)
  values (tests.get('sp1'), tests.get('ss1'), 'maize', 2, current_date + 14, '{"version":1}', '', 'approved') returning id)
select tests.set('sr1', id::text) from i;
select tests.ok((select rec_code ~ '^HF-R-[0-9]{6}$' and status = 'in_review' and farmer_id = tests.get('sf1')
                 from public.recommendations where id = tests.get('sr1')),
  'a new recommendation gets an HF-R code and waits for review');
insert into public.recommendation_items (recommendation_id, product_name, stage, rate_per_ha, total_quantity)
values (tests.get('sr1'), 'DAP', 'planting', 125, 250);
insert into public.application_calendar (recommendation_id, due_on, activity)
values (tests.get('sr1'), current_date + 14, 'Apply DAP at planting');

select tests.login(tests.get('sfm'));
select tests.ok((select count(*) = 0 from public.recommendations where id = tests.get('sr1')),
  'the farmer does not see a recommendation in review');

select tests.login(tests.get('sag'));
select tests.throws($$select public.decide_recommendation(tests.get('sr1'), 'approved')$$,
  'a recommendation needs an explanation before approval');
select tests.throws($$select public.decide_recommendation(tests.get('sr1'), 'rejected')$$, 'rejection needs a reason');
update public.recommendations set explanation = 'Udongo una tindikali. Weka chokaa kabla ya kupanda.' where id = tests.get('sr1');
select public.decide_recommendation(tests.get('sr1'), 'approved', 'Looks right');
select tests.ok((select status = 'approved' and approved_by = tests.get('sag') from public.recommendations where id = tests.get('sr1')),
  'approval records who approved');
select tests.throws($$update public.recommendations set explanation = 'changed' where id = tests.get('sr1')$$,
  'an approved recommendation cannot be edited');
select tests.throws($$update public.recommendation_items set rate_per_ha = 1 where recommendation_id = tests.get('sr1')$$,
  'items of an approved recommendation are locked');

select tests.login(tests.get('sfm'));
select tests.ok((select count(*) = 1 from public.recommendations where id = tests.get('sr1')), 'the farmer sees the approved recommendation');
select tests.ok((select count(*) = 1 from public.recommendation_items where recommendation_id = tests.get('sr1')), 'and its items');
select tests.ok((select count(*) = 0 from public.recommendation_reviews where recommendation_id = tests.get('sr1')),
  'but not the review trail');
select tests.ok(tests.affected($$update public.application_calendar set done_at = now() where recommendation_id = tests.get('sr1')$$) = 0,
  'the farmer cannot change calendar entries');
select tests.throws($$select public.decide_recommendation(tests.get('sr1'), 'rejected', 'no')$$, 'a farmer cannot decide');

select tests.login(tests.get('sfo2'));
select tests.ok((select count(*) = 0 from public.recommendations_list where id = tests.get('sr1')),
  'an unrelated officer sees no recommendation');

select tests.logout();
select tests.ok((select count(*) >= 2 from public.audit_logs where record_id = tests.get('ss1')::text and action = 'APPROVE'),
  'verification and approval are audited');
with i as (insert into public.soil_samples (farm_id) values (tests.get('sp1')) returning id)
select tests.set('ss2', id::text) from i;
select tests.throws($$insert into public.recommendations (farm_id, sample_id, crop, area_ha, planting_date, engine)
  values (tests.get('sp1'), tests.get('ss2'), 'maize', 1, current_date, '{}')$$,
  'recommendations need approved soil results');

select tests.ok((select count(distinct crop) = 18 and count(*) = 18 * 11 from public.crop_requirements where notes like 'Starting value%'),
  'every crop has starting requirements for all 11 parameters');
select tests.ok((select count(*) >= 9 from public.fertilizer_products where kind in ('fertilizer', 'lime') and brand is null),
  'generic fertilizer and lime products are seeded');

-- One-call creation used by the generate endpoint.
select tests.login(tests.get('sag'));
select tests.set('sr2', public.create_recommendation(jsonb_build_object(
  'farm_id', tests.get('sp1'), 'sample_id', tests.get('ss1'), 'crop', 'maize', 'area_ha', 2,
  'planting_date', current_date + 10, 'language', 'en', 'engine', '{"version":1}', 'explanation', 'x',
  'items', jsonb_build_array(
    jsonb_build_object('product_name', 'DAP', 'stage', 'planting', 'day_offset', 0, 'rate_per_ha', 130, 'unit', 'kg',
                       'total_quantity', 260, 'method', 'band_at_planting', 'due_on', current_date + 10, 'activity', 'Apply DAP'),
    jsonb_build_object('product_name', 'Urea', 'stage', 'top_dressing', 'day_offset', 28, 'rate_per_ha', 100, 'unit', 'kg',
                       'total_quantity', 200, 'method', 'side_dress', 'due_on', current_date + 38, 'activity', 'Apply urea'))))::text);
select tests.ok((select count(*) = 2 from public.application_calendar c join public.recommendation_items i on i.id = c.item_id
                 where c.recommendation_id = tests.get('sr2')),
  'create_recommendation saves items with their calendar entries');
select tests.ok((select count(*) = 1 from public.recommendation_reviews where recommendation_id = tests.get('sr2') and action = 'generated'),
  'and records who generated it');
select tests.login(tests.get('sfo'));
select tests.throws($$select public.create_recommendation(jsonb_build_object('farm_id', tests.get('sp1'), 'sample_id', tests.get('ss1'),
  'crop', 'maize', 'area_ha', 1, 'planting_date', current_date, 'engine', '{}'))$$, 'a field officer cannot create recommendations');

-- Calendar ticks from the phone.
select tests.login(tests.get('sfm'));
select tests.ok((select (public.set_calendar_done(c.id, true)).done_at is not null
                 from public.application_calendar c where c.recommendation_id = tests.get('sr1') limit 1),
  'the farmer can tick off a task of an approved plan');
select tests.ok((select count(*) = 1 from public.application_calendar where recommendation_id = tests.get('sr1') and done_at is not null),
  'the tick is saved');
select tests.throws($$select public.set_calendar_done((select id from public.application_calendar where recommendation_id = tests.get('sr2') limit 1), true)$$,
  'tasks of a plan still in review cannot be ticked');
select tests.ok((select (public.set_calendar_done(c.id, false)).done_at is null
                 from public.application_calendar c where c.recommendation_id = tests.get('sr1') limit 1),
  'a tick can be undone');
