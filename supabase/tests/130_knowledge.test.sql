-- Trainings, learning centre, support tickets, news and reports.
select tests.set('kfm', tests.create_user('farmer51@hyalo.test', 'farmer')::text);
select tests.set('kfm2', tests.create_user('farmer52@hyalo.test', 'farmer')::text);
select tests.set('kag', tests.create_user('agro51@hyalo.test', 'agronomist')::text);
select tests.set('kad', tests.create_user('admin51@hyalo.test', 'admin')::text);
select tests.set('kdl', tests.create_user('dealer51@hyalo.test', 'agro_dealer')::text);
select tests.set('kmv', tests.create_user('viewer51@hyalo.test', 'management_viewer')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Bahati Omari', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('kfm')) returning id)
select tests.set('kf1', id::text) from i;
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Pili Hassan', 'female', (select id from public.districts where name = 'Kilosa'), '{beans}', tests.get('kfm2')) returning id)
select tests.set('kf2', id::text) from i;

------------------------------------------------------------------------------
select tests.login(tests.get('kad'));
with i as (insert into public.trainings (title, topic, venue, district_id, starts_at)
  values ('Soil testing day', 'soil_fertility', 'Kilosa ward office', (select id from public.districts where name = 'Kilosa'), now() - interval '2 days') returning id)
select tests.set('kt1', id::text) from i;
insert into public.training_attendance (training_id, farmer_id, attended) values (tests.get('kt1'), tests.get('kf1'), true), (tests.get('kt1'), tests.get('kf2'), false);
select tests.ok((select region_id is not null and registered_count = 2 and attended_count = 1 from public.trainings_list where id = tests.get('kt1')),
  'a training takes the region from the district and counts attendance');
insert into public.news_posts (title_en, body_en, published, audience) values ('Input prices fall', 'Urea is cheaper this month.', true, '{farmer}');
insert into public.news_posts (title_en, body_en, published, audience) values ('Dealer meeting', 'All dealers meet on Friday.', true, '{agro_dealer}');
insert into public.news_posts (title_en, body_en, published) values ('Draft post', 'Not ready.', false);

select tests.login(tests.get('kag'));
insert into public.learning_resources (kind, category, title_en, body_en, published) values ('article', 'soil_fertility', 'How to take a soil sample', 'Dig 20 cm...', true);
insert into public.learning_resources (kind, category, title_en, body_en) values ('article', 'crop_protection', 'Draft article', '...');
select tests.ok((select published_at is not null from public.learning_resources where title_en = 'How to take a soil sample'),
  'publishing stamps the publish time');

select tests.login(tests.get('kfm'));
select tests.ok((select count(*) = 1 from public.trainings), 'a farmer sees trainings');
select tests.ok((select count(*) = 1 from public.training_attendance), 'a farmer sees only their own attendance');
select tests.ok((select count(*) = 1 from public.learning_resources), 'a farmer sees only published learning resources');
select tests.ok((select count(*) = 1 and min(title_en) = 'Input prices fall' from public.news_posts), 'a farmer sees published news meant for farmers');
select tests.throws($$insert into public.trainings (title, topic, venue, starts_at) values ('Mine', 'other', 'Home', now())$$,
  'a farmer cannot add trainings');

with i as (insert into public.support_tickets (subject, body, category) values ('Cannot see my report', 'The soil report does not open.', 'soil') returning id, ticket_code, farmer_id)
select tests.set('ktk', id::text), tests.ok(ticket_code like 'HF-T-%' and farmer_id = tests.get('kf1'), 'a farmer raises a ticket linked to their record') from i;
select tests.throws($$update public.support_tickets set status = 'resolved' where id = tests.get('ktk')$$,
  'the person who raised it cannot resolve it');

select tests.login(tests.get('kfm2'));
select tests.ok((select count(*) = 0 from public.support_tickets), 'another farmer does not see the ticket');

select tests.login(tests.get('kdl'));
select tests.ok((select count(*) = 1 and min(title_en) = 'Dealer meeting' from public.news_posts), 'a dealer sees news meant for dealers');

select tests.login(tests.get('kag'));
insert into public.ticket_messages (ticket_id, body) values (tests.get('ktk'), 'We are looking into it.');
select tests.ok((select status = 'in_progress' from public.support_tickets where id = tests.get('ktk')), 'a staff reply moves the ticket to in progress');
update public.support_tickets set status = 'resolved' where id = tests.get('ktk');
select tests.ok((select resolved_at is not null from public.support_tickets where id = tests.get('ktk')), 'staff resolve the ticket');

select tests.login(tests.get('kfm'));
select tests.ok((select count(*) = 1 from public.ticket_messages where ticket_id = tests.get('ktk')), 'the farmer sees the reply');
select tests.throws($$insert into public.ticket_messages (ticket_id, body) values (tests.get('ktk'), 'Thanks')$$,
  'nobody but staff can write on a resolved ticket');

------------------------------------------------------------------------------
select tests.login(tests.get('kmv'));
select tests.ok((select (public.dashboard_stats() ->> 'trained_farmers')::int = 1 and (public.dashboard_stats() ->> 'farmers')::int >= 2),
  'the dashboard counts what the viewer can see');
select tests.throws($$insert into public.saved_reports (name, dataset) values ('Mine', 'farmers')$$,
  'a viewer without create rights cannot save reports');

select tests.login(tests.get('kag'));
insert into public.saved_reports (name, dataset, filters, shared) values ('Maize farms', 'farms', '{"crop": "maize"}', true);
insert into public.saved_reports (name, dataset) values ('Private', 'farmers');
select tests.login(tests.get('kad'));
select tests.ok((select count(*) = 1 from public.saved_reports), 'others see only shared reports');
select tests.login(tests.get('kfm'));
select tests.ok((select (public.dashboard_stats() ->> 'farmers')::int = 1), 'a farmer''s dashboard counts only themselves');
select tests.logout();
