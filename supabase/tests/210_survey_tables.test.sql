-- Part 7: agronomists author and assign surveys; table questions; attachments on responses.
select tests.set('ag7', tests.create_user('agro7@hyalo.test', 'agronomist')::text);
select tests.set('fo7', tests.create_user('officer7@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('fo8', tests.create_user('officer8@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('o7', (select id::text from public.field_officers where profile_id = tests.get('fo7')));
with i as (insert into public.farmers (full_name, district_id, crops)
  values ('Rehema Mgeni', (select id from public.districts where name = 'Kilolo'), '{maize}') returning id)
select tests.set('f7', id::text) from i;
insert into public.officer_assignments (officer_id, farmer_id) values (tests.get('o7'), tests.get('f7'));

-- Publish-time checks for table questions.
select tests.ok(public.survey_definition_errors('{"sections":[{"title":"A","questions":[{"id":"t1","type":"table","label":"Plots","columns":[]}]}]}') = '{table_columns}',
  'a table question needs at least one column');
select tests.ok(public.survey_definition_errors('{"sections":[{"title":"A","questions":[{"id":"t1","type":"table","label":"Plots","columns":[{"id":"c1","type":"text","label":""}]}]}]}') = '{column_label}',
  'every table column needs a name');
select tests.ok(public.survey_definition_errors('{"sections":[{"title":"A","questions":[{"id":"t1","type":"table","label":"Plots","columns":[{"id":"c1","type":"single_choice","label":"Crop","options":[{"value":"m","label":"Maize"}]}]}]}]}') = '{question_options}',
  'a choice column needs two options');

-- The agronomist creates, publishes and assigns.
select tests.login(tests.get('ag7'));
with i as (insert into public.surveys (title) values ('Plot inventory') returning id)
select tests.set('s7', id::text) from i;
update public.survey_versions set definition = '{"sections":[{"id":"s1","title":"Plots","questions":[
  {"id":"q_plots","type":"table","label":"Plots on the farm","required":true,"min":1,"max":5,"columns":[
    {"id":"name","type":"text","label":"Plot name","required":true},
    {"id":"acres","type":"number","label":"Size in acres","required":true},
    {"id":"crop","type":"single_choice","label":"Crop","options":[{"value":"maize","label":"Maize"},{"value":"beans","label":"Beans"}]},
    {"id":"irrigated","type":"yes_no","label":"Irrigated"}]}]}]}'
 where survey_id = tests.get('s7');
select tests.set('v7', (public.publish_survey(tests.get('s7'))).id::text);
select tests.ok((select status = 'published' from public.surveys where id = tests.get('s7')), 'an agronomist can publish a questionnaire with a table question');
with i as (insert into public.survey_assignments (survey_id, officer_id, farmer_id, kind)
  values (tests.get('s7'), tests.get('o7'), tests.get('f7'), 'survey') returning id)
select tests.set('a7', id::text) from i;
select tests.ok((select count(*) = 1 from public.survey_assignments where id = tests.get('a7')), 'an agronomist can assign it to a field officer');
select tests.logout();

-- The officer submits rows and attachments.
select tests.login(tests.get('fo7'));
select tests.set('cu7', gen_random_uuid()::text);
with i as (insert into public.survey_responses (client_uuid, version_id, assignment_id, farmer_id, answers, attachments)
  values (tests.get('cu7'), tests.get('v7'), tests.get('a7'), tests.get('f7'),
          '{"q_plots":[{"name":"Lower","acres":1.5,"crop":"maize","irrigated":true},{"name":"Upper","acres":0.75,"crop":"beans"}]}',
          jsonb_build_array(jsonb_build_object('path', tests.get('cu7') || '/consent.jpg', 'name', 'consent.jpg', 'mime', 'image/jpeg')))
  returning id)
select tests.set('r7', id::text) from i;
select tests.ok((select jsonb_array_length(answers -> 'q_plots') = 2 and attachment_count = 1 from public.survey_responses_list where id = tests.get('r7')),
  'table rows and the attachment are stored with the response');
select tests.throws($$update public.survey_responses set attachments = '[{"path":"someone-else/x.pdf","name":"x.pdf"}]' where id = tests.get('r7')$$,
  'an attachment outside the response folder is refused');
select tests.throws($$update public.survey_responses set attachments = jsonb_build_array(jsonb_build_object('path', tests.get('cu7') || '/../x.pdf', 'name', 'x.pdf')) where id = tests.get('r7')$$,
  'a path that climbs out of the folder is refused');
select public.set_response_attachments(tests.get('r7'),
  jsonb_build_array(jsonb_build_object('path', tests.get('cu7') || '/consent.jpg', 'name', 'consent.jpg'),
                    jsonb_build_object('path', tests.get('cu7') || '/letter.pdf', 'name', 'letter.pdf', 'mime', 'application/pdf')));
select tests.ok((select attachment_count = 2 from public.survey_responses_list where id = tests.get('r7')), 'the submitter adds a document through set_response_attachments');
select tests.ok(public.can_write_response_files(tests.get('cu7')), 'the submitter may upload files to the response folder');
select tests.logout();

select tests.login(tests.get('fo8'));
select tests.throws($$select public.set_response_attachments(tests.get('r7'), '[]')$$, 'another officer cannot change the attachments');
select tests.ok(not public.can_write_response_files(tests.get('cu7')), 'another officer cannot upload to the response folder');
select tests.logout();

-- Once validated the response, attachments included, is locked.
select tests.login(tests.get('ag7'));
select public.review_response(tests.get('r7'), 'valid', null);
select tests.throws($$select public.set_response_attachments(tests.get('r7'), '[]')$$, 'attachments of a validated response cannot change');
select tests.ok(not public.can_write_response_files(tests.get('cu7')), 'no uploads to a validated response');
select tests.logout();
