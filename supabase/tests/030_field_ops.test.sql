-- Surveys, assignments, responses and review.
select tests.set('ad',  tests.create_user('admin3@hyalo.test', 'admin')::text);
select tests.set('fo1', tests.create_user('officer3@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('fo2', tests.create_user('officer4@hyalo.test', 'field_officer', 'Kilimanjaro')::text);
select tests.set('ag',  tests.create_user('agro3@hyalo.test', 'agronomist')::text);
select tests.set('fm',  tests.create_user('farmer3@hyalo.test', 'farmer')::text);

with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Neema Kihwele', (select id from public.districts where name = 'Kilolo'), '{maize}') returning id)
select tests.set('f1', id::text) from i;
with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Baraka Massawe', (select id from public.districts where name = 'Hai'), '{coffee}') returning id)
select tests.set('f2', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id)
select id, tests.get('f1') from public.field_officers where profile_id = tests.get('fo1');
select tests.set('o1', (select id::text from public.field_officers where profile_id = tests.get('fo1')));
select tests.set('o2', (select id::text from public.field_officers where profile_id = tests.get('fo2')));

------------------------------------------------------------------------------
-- Builder and publishing
------------------------------------------------------------------------------
select tests.login(tests.get('ad'));
with i as (insert into public.surveys (title, status) values ('Baseline survey', 'published') returning id, status)
select tests.set('s1', id::text) from i;
select tests.ok((select status = 'draft' and current_version_id is null from public.surveys where id = tests.get('s1')),
  'a new survey is always a draft, whatever the client sends');
select tests.ok((select count(*) = 1 from public.survey_versions where survey_id = tests.get('s1') and version = 1 and published_at is null),
  'a new survey gets an empty draft version 1');
select tests.throws($$select public.publish_survey(tests.get('s1'))$$, 'an empty questionnaire cannot be published');
select tests.ok(public.survey_definition_errors('{"sections":[{"title":"A","questions":[{"id":"q1","type":"single_choice","label":"Crop","options":[{"value":"a","label":"A"}]}]}]}') = '{question_options}',
  'choice questions need at least two options');
select tests.ok(cardinality(public.survey_definition_errors('{"sections":[{"title":"A","questions":[{"id":"q1","type":"text","label":"X"},{"id":"q1","type":"text","label":"Y"}]}]}')) = 1,
  'duplicate question ids are reported');

update public.survey_versions set definition = '{"sections":[{"id":"s1","title":"Household","questions":[
  {"id":"q_size","type":"number","label":"Household size","required":true,"min":1,"max":40},
  {"id":"q_irrig","type":"yes_no","label":"Uses irrigation","required":true},
  {"id":"q_src","type":"single_choice","label":"Water source","options":[{"value":"river","label":"River"},{"value":"well","label":"Well"}],
   "show_if":{"question":"q_irrig","op":"equals","value":true}}]}]}'
 where survey_id = tests.get('s1');
select tests.throws($$update public.survey_versions set published_at = now() where survey_id = tests.get('s1')$$,
  'published_at can only be set by publish_survey');
select tests.throws($$update public.surveys set current_version_id = (select id from public.survey_versions where survey_id = tests.get('s1')) where id = tests.get('s1')$$,
  'current version can only change through publish_survey');
select tests.set('v1', (public.publish_survey(tests.get('s1'))).id::text);
select tests.ok((select status = 'published' and current_version_id = tests.get('v1') from public.surveys where id = tests.get('s1')),
  'publishing makes the version current');
select tests.ok(tests.affected($$update public.survey_versions set definition = '{"sections":[]}' where id = tests.get('v1')$$) = 0,
  'a published version is frozen (hidden from updates)');
select tests.logout();
select tests.throws($$update public.survey_versions set definition = '{"sections":[]}' where id = tests.get('v1')$$,
  'the guard also freezes it for direct database writes');
select tests.login(tests.get('ad'));
select tests.ok((select (public.survey_draft(tests.get('s1'))).version = 2), 'survey_draft creates version 2 from the current one');
select tests.ok((select (public.survey_draft(tests.get('s1'))).version = 2), 'survey_draft returns the same draft again');
select tests.ok((select not has_draft and question_count = 3 from public.surveys_list where id = tests.get('s1')),
  'an unchanged draft is not reported as pending changes');

-- Draft-only survey for visibility checks.
insert into public.surveys (title) values ('Unpublished idea');
select tests.logout();

------------------------------------------------------------------------------
-- Assignments
------------------------------------------------------------------------------
select tests.login(tests.get('fo1'));
select tests.ok((select count(*) = 1 from public.surveys), 'officer sees only published surveys');
select tests.ok((select count(*) = 1 from public.survey_versions), 'officer sees only published versions');
select tests.throws($$insert into public.survey_assignments (survey_id, officer_id) values (tests.get('s1'), tests.get('o1'))$$,
  'officer cannot create assignments');
select tests.logout();

select tests.login(tests.get('ad'));
with i as (insert into public.survey_assignments (survey_id, officer_id, due_on, target_count)
  values (tests.get('s1'), tests.get('o1'), current_date + 7, 2) returning id, region_id)
select tests.set('a1', id::text) from i;
select tests.ok((select region_id = (select id from public.regions where name = 'Iringa') from public.survey_assignments where id = tests.get('a1')),
  'assignment region defaults to the officer region');
with i as (insert into public.survey_assignments (kind, survey_id, officer_id, farmer_id)
  values ('visit', tests.get('s1'), tests.get('o1'), tests.get('f1')) returning id)
select tests.set('a2', id::text) from i;
with i as (insert into public.survey_assignments (survey_id, officer_id) values (tests.get('s1'), tests.get('o2')) returning id)
select tests.set('a3', id::text) from i;
select tests.throws($$insert into public.survey_assignments (survey_id, officer_id) values ((select id from public.surveys where title = 'Unpublished idea'), tests.get('o1'))$$,
  'draft surveys cannot be assigned');
select tests.throws($$insert into public.survey_assignments (kind, officer_id) values ('visit', tests.get('o1'))$$,
  'a visit needs a farmer');
select tests.logout();

select tests.login(tests.get('fo1'));
select tests.ok((select count(*) = 2 from public.survey_assignments), 'officer sees only their own assignments');
select tests.ok((select count(*) = 2 from public.survey_assignments_list where officer_name = 'Officer3'), 'assignment list view shows the officer');
select tests.throws($$select public.set_assignment_status(tests.get('a3'), 'completed')$$, 'officer cannot change another officer''s assignment');
select tests.throws($$select public.set_assignment_status(tests.get('a1'), 'cancelled')$$, 'officer cannot cancel');
select tests.ok((select (public.set_assignment_status(tests.get('a1'), 'in_progress')).status = 'in_progress'), 'officer starts own assignment');
select tests.ok(tests.affected($$update public.survey_assignments set due_on = current_date where id = tests.get('a1')$$) = 0,
  'officer cannot edit assignment details directly');

------------------------------------------------------------------------------
-- Responses
------------------------------------------------------------------------------
with i as (insert into public.survey_responses (client_uuid, version_id, assignment_id, farmer_id, answers)
  values (gen_random_uuid(), tests.get('v1'), tests.get('a1'), tests.get('f1'), '{"q_size":6,"q_irrig":true,"q_src":"river"}') returning id)
select tests.set('r1', id::text) from i;
select tests.ok((select survey_id = tests.get('s1') and region_id = (select id from public.regions where name = 'Iringa')
                   and validation_status = 'pending' and submitted_by = tests.get('fo1')
                 from public.survey_responses where id = tests.get('r1')),
  'response gets survey, region, submitter and pending status from the server');
select tests.ok((select status = 'in_progress' from public.survey_assignments where id = tests.get('a1')),
  'first of two target responses keeps the assignment in progress');
insert into public.survey_responses (client_uuid, version_id, assignment_id, answers)
values (gen_random_uuid(), tests.get('v1'), tests.get('a1'), '{"q_size":3,"q_irrig":false}');
select tests.ok((select status = 'completed' and completed_at is not null from public.survey_assignments where id = tests.get('a1')),
  'reaching the target completes the assignment');
insert into public.survey_responses (client_uuid, version_id, assignment_id, answers)
values (gen_random_uuid(), tests.get('v1'), tests.get('a2'), '{"q_size":4,"q_irrig":false}');
select tests.ok((select status = 'completed' from public.survey_assignments where id = tests.get('a2')),
  'a farmer visit is completed by its response');
select tests.ok((select farmer_id = tests.get('f1') from public.survey_responses where assignment_id = tests.get('a2')),
  'a visit response takes the farmer from the assignment');

select tests.throws($$insert into public.survey_responses (client_uuid, version_id, farmer_id) values (gen_random_uuid(), tests.get('v1'), tests.get('f2'))$$,
  'officer cannot respond about a farmer outside their assignments');
select tests.throws($$insert into public.survey_responses (client_uuid, version_id, assignment_id) values (gen_random_uuid(), tests.get('v1'), tests.get('a3'))$$,
  'officer cannot use another officer''s assignment');
select tests.throws($$insert into public.survey_responses (client_uuid, version_id) values (gen_random_uuid(), (select id from public.survey_versions where survey_id = tests.get('s1') and published_at is null))$$,
  'responses cannot use a draft version');
select tests.throws($$insert into public.survey_responses (client_uuid, version_id, answers) values ((select client_uuid from public.survey_responses where id = tests.get('r1')), tests.get('v1'), '{}')$$,
  'client_uuid is an idempotency key');
select tests.throws($$update public.survey_responses set validation_status = 'valid' where id = tests.get('r1')$$,
  'officer cannot validate their own response');
select tests.throws($$select public.review_response(tests.get('r1'), 'valid')$$, 'officer has no review permission');
select tests.ok(tests.affected($$update public.survey_responses set answers = answers || '{"q_size":7}' where id = tests.get('r1')$$) = 1,
  'officer can correct a pending response');
select tests.throws($$update public.survey_responses set deleted_at = now() where id = tests.get('r1')$$,
  'officer cannot archive responses');
select tests.logout();

select tests.login(tests.get('fo2'));
select tests.ok((select count(*) = 0 from public.survey_responses), 'another officer sees none of these responses');
select tests.ok((select count(*) = 0 from public.surveys_list where response_count > 0), 'counts in list views follow RLS');
select tests.logout();

select tests.login(tests.get('fm'));
select tests.ok((select count(*) = 0 from public.surveys), 'farmers do not see surveys');
select tests.ok((select count(*) = 0 from public.survey_responses), 'farmers do not see responses');
select tests.logout();

------------------------------------------------------------------------------
-- Review
------------------------------------------------------------------------------
select tests.login(tests.get('ag'));
select tests.ok((select count(*) = 3 from public.survey_responses_list), 'agronomist sees all responses');
select tests.throws($$select public.review_response(tests.get('r1'), 'needs_correction')$$, 'needs correction requires a note');
select tests.ok((select (public.review_response(tests.get('r1'), 'needs_correction', 'Household size looks wrong')).validation_status = 'needs_correction'),
  'agronomist sends a response back');
select tests.logout();

select tests.login(tests.get('fo1'));
update public.survey_responses set answers = answers || '{"q_size":5}' where id = tests.get('r1');
select tests.ok((select validation_status = 'pending' from public.survey_responses where id = tests.get('r1')),
  'a corrected response goes back to pending');
select tests.logout();

select tests.login(tests.get('ad'));
select tests.ok((select (public.review_response(tests.get('r1'), 'valid')).reviewed_by = tests.get('ad')), 'admin validates a response');
select tests.ok((select count(*) = 1 from public.audit_logs where table_name = 'survey_responses' and record_id = tests.get('r1')::text and action = 'APPROVE'),
  'validation is recorded as an approval in the audit log');
select tests.logout();

select tests.login(tests.get('fo1'));
select tests.throws($$update public.survey_responses set answers = '{}' where id = tests.get('r1')$$, 'a validated response cannot be edited');

------------------------------------------------------------------------------
-- Sync log and media
------------------------------------------------------------------------------
insert into public.sync_events (device_id, table_name, client_uuid, operation, result)
values ('test-device', 'survey_responses', gen_random_uuid(), 'insert', 'applied');
select tests.throws($$insert into public.sync_events (profile_id, device_id, table_name, operation, result) values (tests.get('ad'), 'x', 'farmers', 'insert', 'applied')$$,
  'sync events are written only for oneself');
select tests.ok(public.can_access_response_media((select client_uuid from public.survey_responses where assignment_id = tests.get('a2')), true),
  'submitter may upload media for an unvalidated response');
select tests.ok(not public.can_access_response_media((select client_uuid from public.survey_responses where id = tests.get('r1')), true),
  'media of a validated response is frozen');
select tests.logout();

select tests.login(tests.get('fo2'));
select tests.ok(not public.can_access_response_media((select client_uuid from public.survey_responses where assignment_id = tests.get('a2')), false),
  'another officer cannot read the media');
select tests.logout();
