-- Demo plots mapped on the map: area from the boundary, product/control from the block type.
select tests.set('mfo', tests.create_user('officer95@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.login(tests.get('mfo'));
with i as (insert into public.demo_plots (name, crop, site_owner, lat, lng, boundary, altitude_m, altitude_source, consent_type)
  values ('Mapped demo', 'maize', 'farmer', -7.8, 35.9,
          '{"type":"Polygon","coordinates":[[[35.9,-7.8],[35.9009,-7.8],[35.9009,-7.8009],[35.9,-7.8009],[35.9,-7.8]]]}', 1650, 'gps', 'written')
  returning id, area_m2)
select tests.set('mp', id::text) from i;
select tests.ok((select area_m2 between 9000 and 11000 from public.demo_plots where id = tests.get('mp')),
  'the plot area is worked out from the boundary (about 1 ha)');
insert into public.demo_plot_blocks (plot_id, code, name, kind, block_type, area_m2) values
  (tests.get('mp'), 'B1', 'Hyalofert', 'control', 'hyalofert_treatment', 100),
  (tests.get('mp'), 'B2', 'Usual practice', 'product', 'farmer_practice', 100),
  (tests.get('mp'), 'B3', 'Competitor', 'control', 'competitor_treatment', 100);
select tests.ok((select string_agg(code || ':' || kind, ',' order by code) = 'B1:product,B2:control,B3:product'
                   from public.demo_plot_blocks where plot_id = tests.get('mp')),
  'product or control follows the block type');
update public.demo_plot_blocks set boundary = '{"type":"Polygon","coordinates":[[[35.9,-7.8],[35.9003,-7.8],[35.9003,-7.8003],[35.9,-7.8003],[35.9,-7.8]]]}'
 where plot_id = tests.get('mp') and code = 'B1';
select tests.ok((select area_m2 between 1000 and 1250 from public.demo_plot_blocks where plot_id = tests.get('mp') and code = 'B1'),
  'a block drawn on the map gets its area from the boundary');
select tests.ok((select (public.demo_plot_checklist(tests.get('mp')) ->> 'registration')::boolean), 'a mapped boundary completes the registration item');
select tests.logout();
