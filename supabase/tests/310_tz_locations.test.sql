-- Places from the Tanzania Locations API are linked to the app's own rows by url.
select tests.ok((select (public.link_tz_location('[{"level":"region","url":"/regions/morogoro","name":"Morogoro","post_code":"67"}]') ->> 'region_id')::int
                 = (select id from public.regions where name = 'Morogoro')),
  'a seeded region is linked by name the first time, so old records keep it');
select tests.ok((select api_url = '/regions/morogoro' and post_code = '67' from public.regions where name = 'Morogoro'), 'the region keeps its url and post code');

create temp table loc_ids as select (public.link_tz_location('[
  {"level":"region","url":"/regions/morogoro","name":"Morogoro"},
  {"level":"district","url":"/regions/morogoro/districts/kilosa","name":"Kilosa","post_code":"674"},
  {"level":"ward","url":"/regions/morogoro/districts/kilosa/wards/magomeni","name":"Magomeni","post_code":"67401"},
  {"level":"street","url":"/regions/morogoro/districts/kilosa/wards/magomeni/streets/kichangani","name":"Kichangani"}]') ->> 'village_id')::int as id;
select tests.ok((select v.api_url like '%/streets/kichangani' and w.api_url like '%/wards/magomeni' and d.name = 'Kilosa'
                 from public.villages v join public.wards w on w.id = v.ward_id join public.districts d on d.id = w.district_id
                 where v.id = (select id from loc_ids)), 'a full place adds the missing ward and street under the right district');
select tests.ok((select (public.link_tz_location('[
  {"level":"region","url":"/regions/morogoro","name":"Morogoro"},
  {"level":"district","url":"/regions/morogoro/districts/kilosa","name":"Kilosa"},
  {"level":"ward","url":"/regions/morogoro/districts/kilosa/wards/magomeni","name":"Magomeni"},
  {"level":"street","url":"/regions/morogoro/districts/kilosa/wards/magomeni/streets/kichangani","name":"Kichangani"}]') ->> 'village_id')::int = (select id from loc_ids)),
  'picking the same place again gives the same row');
select tests.ok((select (public.link_tz_location('[
  {"level":"region","url":"/regions/morogoro","name":"Morogoro"},
  {"level":"district","url":"/regions/morogoro/districts/kilosa","name":"Kilosa"},
  {"level":"ward","url":"/regions/morogoro/districts/kilosa/wards/magomeni","name":"Magomeni"},
  {"level":"street","name":"Mtaa wa Shule"}]') ->> 'village_id') is not null), 'a street typed by hand is kept under its ward');
select tests.throws($$select public.link_tz_location('[{"level":"district","url":"/regions/x/districts/y","name":"Y"}]')$$, 'a place must start at its region');
select tests.throws($$select public.link_tz_location('[{"level":"region","url":"/somewhere/else","name":"X"}]')$$, 'only API urls are accepted');

select tests.set('locu', tests.create_user('farmer66@hyalo.test', 'farmer')::text);
select tests.login(tests.get('locu'));
select tests.throws($$select public.link_tz_location('[{"level":"region","url":"/regions/morogoro","name":"Morogoro"}]')$$,
  'people cannot add places themselves; only the server does, after checking the API');
select tests.logout();
