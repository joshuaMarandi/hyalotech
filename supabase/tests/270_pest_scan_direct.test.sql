-- Pest scans answer directly: chat on the result and people to call.
select tests.set('dfo', tests.create_user('officer97@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('dag', tests.create_user('agro97@hyalo.test', 'agronomist', 'Iringa')::text);
select tests.set('dfm', tests.create_user('farmer97@hyalo.test', 'farmer')::text);
select tests.set('dfm2', tests.create_user('farmer98@hyalo.test', 'farmer')::text);
update public.profiles set phone = '+255700000097' where id in (tests.get('dfo'), tests.get('dag'));

select tests.login(tests.get('dfo'));
with i as (insert into public.farmers (full_name, district_id, crops, profile_id)
  values ('Rehema Mgeni', (select id from public.districts where name = 'Kilolo'), '{tomato}', tests.get('dfm')) returning id)
select tests.set('dfr', id::text) from i;
select tests.logout();

select tests.login(tests.get('dfm'));
with i as (insert into public.pest_scans (farmer_id, crop) values (tests.get('dfr'), 'tomato') returning id)
select tests.set('dsc', id::text) from i;
select tests.logout();
-- The server writes the AI answer.
update public.pest_scans set status = 'diagnosed', ai_status = 'ok', confidence = 0.55, visible_signs = 'Yellow leaves',
       candidates = '[{"code":"aphids","confidence":0.55}]' where id = tests.get('dsc');

select tests.login(tests.get('dfm'));
select tests.ok((select status = 'diagnosed' from public.pest_scans where id = tests.get('dsc')), 'a low-confidence answer is final, with no review step');
insert into public.pest_scan_messages (scan_id, role, content) values (tests.get('dsc'), 'user', 'How do I stop it?');
select tests.ok((select count(*) = 1 from public.pest_scan_messages where scan_id = tests.get('dsc')), 'the farmer can ask about their scan');
select tests.throws($$insert into public.pest_scan_messages (scan_id, role, content) values (tests.get('dsc'), 'assistant', 'Spray X')$$,
  'only the server writes answers');
select tests.ok((select (public.scan_help_contacts(tests.get('dsc')) -> 'people') @> '[{"kind":"field_officer"}]'::jsonb),
  'the officer who registered the farmer is offered to call');
select tests.ok((select (public.scan_help_contacts(tests.get('dsc')) -> 'people') @> '[{"kind":"agronomist"}]'::jsonb),
  'an agronomist of the region is offered to call');
select tests.logout();

select tests.login(tests.get('dfm2'));
select tests.ok((select count(*) = 0 from public.pest_scan_messages where scan_id = tests.get('dsc')), 'another farmer cannot read the chat');
select tests.throws($$select public.scan_help_contacts(tests.get('dsc'))$$, 'another farmer cannot look up the contacts');
select tests.logout();
