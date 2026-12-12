-- Live boundary walks.
select tests.set('lsa', tests.create_user('owner8@hyalo.test', 'super_admin')::text);
select tests.set('lag', tests.create_user('agro8@hyalo.test', 'agronomist')::text);
select tests.set('lfo', tests.create_user('officer9@hyalo.test', 'field_officer', 'Morogoro')::text);
select tests.set('lf2', tests.create_user('officer10@hyalo.test', 'field_officer', 'Morogoro')::text);

select tests.ok(public.live_walks_enabled() = false, 'live walks start switched off');

select tests.login(tests.get('lfo'));
select tests.ok(public.live_walk_push('00000000-0000-4000-8000-000000000001', '[[37.66,-6.82]]', -6.82, 37.66, 5) = false,
  'while off, a push is refused without error');
select tests.ok((select count(*) from public.live_walks) = 0, 'while off, nothing is stored');

select tests.login(tests.get('lfo'));
select tests.ok(tests.affected($$update public.app_settings set value = '{"enabled": true}' where key = 'system.live_walks'$$) = 0,
  'a field officer cannot switch live walks on');

select tests.login(tests.get('lsa'));
select tests.ok(tests.affected($$update public.app_settings set value = '{"enabled": true}' where key = 'system.live_walks'$$) = 1,
  'a super admin can switch live walks on');

select tests.login(tests.get('lfo'));
select tests.ok(public.live_walk_push('00000000-0000-4000-8000-000000000001', '[[37.66,-6.82],[37.6601,-6.82]]', -6.82, 37.6601, 4), 'an officer shares a walk');
select tests.ok(public.live_walk_push('00000000-0000-4000-8000-000000000001', '[[37.66,-6.82],[37.6601,-6.82],[37.6601,-6.8201]]', -6.8201, 37.6601, 4),
  'the same walk is updated');
select tests.ok((select jsonb_array_length(points) from public.live_walks) = 3, 'the officer sees their walk with the latest line');
select tests.throws($$insert into public.live_walks (id, points) values ('00000000-0000-4000-8000-000000000009', '[]')$$,
  'walks cannot be written directly');

select tests.login(tests.get('lag'));
select tests.ok((select count(*) from public.live_walks_list where officer_name = 'Officer9') = 1,
  'an agronomist (whole farm map) sees the walk and who is walking');
select tests.throws($$select public.live_walk_push('00000000-0000-4000-8000-000000000003', '[]')$$,
  'a role that cannot add or edit farms cannot share a walk');

select tests.login(tests.get('lf2'));
select tests.ok((select count(*) from public.live_walks) = 0, 'another field officer does not see the walk');
select public.live_walk_end('00000000-0000-4000-8000-000000000001');
select tests.login(tests.get('lfo'));
select tests.ok((select count(*) from public.live_walks) = 1, 'another officer cannot end it');

select tests.login(tests.get('lfo'));
select tests.ok(public.live_walk_push('00000000-0000-4000-8000-000000000002', '[]', null, null, null, 'paused'), 'a new walk by the same officer');
select tests.ok((select count(*) from public.live_walks) = 1 and (select status from public.live_walks) = 'paused',
  'starting a new walk replaces the old one');
select public.live_walk_end('00000000-0000-4000-8000-000000000002');
select tests.ok((select count(*) from public.live_walks) = 0, 'finishing the walk removes it');

select tests.login(tests.get('lfo'));
select public.live_walk_push('00000000-0000-4000-8000-000000000004', '[[37.66,-6.82]]');
select tests.login(tests.get('lsa'));
update public.app_settings set value = '{"enabled": false}' where key = 'system.live_walks';
select tests.login(tests.get('lag'));
select tests.ok((select count(*) from public.live_walks) = 0, 'switched off, watchers see no walks');
select tests.login(tests.get('lfo'));
select tests.ok(public.live_walk_push('00000000-0000-4000-8000-000000000004', '[]') = false, 'switched off, the push is refused');
select tests.ok((select count(*) from public.live_walks) = 0, 'switched off, the push removes the officer''s walk');
select tests.logout();
