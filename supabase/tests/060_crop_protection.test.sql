-- Pest scans, review and the reference library.
select tests.set('pad', tests.create_user('admin7@hyalo.test', 'admin')::text);
select tests.set('pfo', tests.create_user('officer8@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('pfo2', tests.create_user('officer9@hyalo.test', 'field_officer', 'Mwanza')::text);
select tests.set('pag', tests.create_user('agro8@hyalo.test', 'agronomist')::text);
select tests.set('pfm', tests.create_user('farmer8@hyalo.test', 'farmer')::text);
select tests.set('pfm2', tests.create_user('farmer9@hyalo.test', 'farmer')::text);

with i as (insert into public.farmers (full_name, district_id, crops, profile_id)
  values ('Upendo Kihwele', (select id from public.districts where name = 'Kilolo'), '{tomato}', tests.get('pfm')) returning id)
select tests.set('pf1', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('pf1') from public.field_officers where profile_id = tests.get('pfo');
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('pf1'), 'tomato', 0.5) returning id)
select tests.set('pp1', id::text) from i;
with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Juma Mollel', (select id from public.districts where name = 'Hai'), '{coffee}') returning id)
select tests.set('pf2', id::text) from i;

------------------------------------------------------------------------------
-- Library
------------------------------------------------------------------------------
select tests.ok((select count(*) >= 20 from public.pest_library), 'the pest library is seeded');
select tests.login(tests.get('pfm'));
select tests.ok((select count(*) >= 20 from public.pest_library), 'farmers can read the library');
select tests.throws($$insert into public.pest_library (code, kind, name_en, name_sw) values ('x_pest', 'pest', 'X pest', 'Mdudu X')$$,
  'farmers cannot add to the library');
select tests.login(tests.get('pag'));
insert into public.pest_library (code, kind, name_en, name_sw) values ('test_mite', 'pest', 'Red spider mite', 'Utitiri mwekundu');
select tests.throws($$insert into public.pest_library (code, kind, name_en, name_sw) values ('Bad Code', 'pest', 'X', 'Y')$$,
  'library codes are lowercase slugs');

------------------------------------------------------------------------------
-- Scans
------------------------------------------------------------------------------
select tests.login(tests.get('pfm'));
with i as (insert into public.pest_scans (farmer_id, farm_id, crop, status, confidence, candidates)
  values (tests.get('pf1'), tests.get('pp1'), 'tomato', 'confirmed', 0.99, '[{"code":"aphids","confidence":0.99}]') returning id)
select tests.set('sc1', id::text) from i;
select tests.ok((select scan_code ~ '^HF-P-[0-9]{6}$' and status = 'pending' and confidence is null and candidates = '[]'::jsonb
                   and region_id = (select id from public.regions where name = 'Iringa')
                 from public.pest_scans where id = tests.get('sc1')),
  'a farmer scan starts pending and the farmer cannot set a diagnosis');
select tests.throws($$insert into public.pest_scans (farmer_id) values (tests.get('pf2'))$$,
  'a farmer cannot scan for another farmer');
select tests.throws($$update public.pest_scans set status = 'confirmed' where id = tests.get('sc1')$$,
  'a farmer cannot change the diagnosis');
update public.pest_scans set notes = 'Leaves curling' where id = tests.get('sc1');

select tests.login(tests.get('pfm2'));
select tests.ok((select count(*) = 0 from public.pest_scans where id = tests.get('sc1')), 'other farmers do not see the scan');

select tests.login(tests.get('pfo'));
select tests.ok((select count(*) = 1 from public.pest_scans where id = tests.get('sc1')), 'the assigned officer sees the scan');
select tests.throws($$insert into public.pest_scans (farmer_id, farm_id) values (tests.get('pf2'), tests.get('pp1'))$$,
  'a scan cannot point at another farmer''s farm');
select tests.login(tests.get('pfo2'));
select tests.ok((select count(*) = 0 from public.pest_scans_list where id = tests.get('sc1')), 'an unrelated officer does not see the scan');

-- The server records the AI result (service role, no signed-in user).
select tests.logout();
update public.pest_scans
   set candidates = '[{"code":"aphids","confidence":0.48},{"code":"whiteflies","confidence":0.31}]',
       top_library_id = (select id from public.pest_library where code = 'aphids'),
       confidence = 0.48, ai_status = 'ok', status = 'needs_review'
 where id = tests.get('sc1');

select tests.login(tests.get('pfo'));
select tests.throws($$select public.review_pest_scan(tests.get('sc1'), (select id from public.pest_library where code = 'whiteflies'))$$,
  'a field officer cannot review a scan');

select tests.login(tests.get('pag'));
select public.review_pest_scan(tests.get('sc1'), (select id from public.pest_library where code = 'whiteflies'), 'White adults under the leaves');
select tests.ok((select status = 'corrected' and final_code = 'whiteflies' and reviewed_by_name is not null
                 from public.pest_scans_list where id = tests.get('sc1')),
  'a different answer from the agronomist marks the scan corrected');

select tests.login(tests.get('pfm'));
select tests.ok((select final_name_sw = 'Inzi weupe' from public.pest_scans_list where id = tests.get('sc1')),
  'the farmer sees the reviewed diagnosis in Swahili');

------------------------------------------------------------------------------
-- AI call log
------------------------------------------------------------------------------
select tests.logout();
insert into public.ai_calls (kind, provider, model, outcome, latency_ms, subject_table, subject_id, user_id)
values ('diagnosis', 'anthropic', 'test-model', 'ok', 900, 'pest_scans', tests.get('sc1'), tests.get('pfm'));
select tests.login(tests.get('pfm'));
select tests.ok((select count(*) = 0 from public.ai_calls), 'farmers cannot read the AI call log');
select tests.throws($$insert into public.ai_calls (kind, provider, outcome) values ('diagnosis', 'x', 'ok')$$,
  'users cannot write the AI call log');
select tests.login(tests.get('pad'));
select tests.ok((select count(*) >= 1 from public.ai_calls), 'admins can read the AI call log');

select tests.ok(jsonb_array_length(public.dashboard_summary() -> 'soil' -> 'by_status') = 7, 'the dashboard lists every sample stage');
select tests.ok((public.dashboard_summary() -> 'scans' ->> 'needs_review') is not null, 'the dashboard counts scans to review');
