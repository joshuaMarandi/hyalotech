-- Satellite imagery setting: seeded defaults, readable by everyone signed in, changed only with settings.edit.
select tests.set('ifm', tests.create_user('farmer99@hyalo.test', 'farmer')::text);
select tests.login(tests.get('ifm'));
select tests.ok((select value = '{"max_cloud": 20, "recent_days": 30}'::jsonb from public.app_settings where key = 'imagery.search'),
  'the cloud limit (20%) and recent window (30 days) are seeded and readable');
update public.app_settings set value = '{"max_cloud": 90, "recent_days": 30}' where key = 'imagery.search';
select tests.ok((select (value ->> 'max_cloud')::int = 20 from public.app_settings where key = 'imagery.search'),
  'a farmer cannot change the imagery setting');
select tests.logout();
