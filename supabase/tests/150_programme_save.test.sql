-- Saving a fertilizer programme in one call.
select tests.set('gag', tests.create_user('agro15@hyalo.test', 'agronomist')::text);
select tests.set('gfo', tests.create_user('officer15@hyalo.test', 'field_officer', 'Morogoro')::text);
select tests.set('gurea', (select id::text from public.fertilizer_products where name = 'Urea (46-0-0)'));

select tests.login(tests.get('gag'));
select tests.set('gp', public.save_crop_programme(
  '{"crop": "sunflower", "name": "Test programme", "yield_goal_t_acre": 1.2}'::jsonb,
  '[{"nutrient": "n", "per_t_yield": 50, "constant": 10, "soil_parameter": "total_nitrogen", "soil_factor": 1}]'::jsonb,
  jsonb_build_array(
    jsonb_build_object('stage', 'top_dressing', 'method', 'fill_gap', 'nutrient', 'n', 'product_id', tests.get('gurea')),
    jsonb_build_object('stage', 'harvest', 'method', 'none'))
)::text);
select tests.ok((select count(*) = 2 and min(position) = 1 and max(position) = 2 from public.programme_steps where programme_id = tests.get('gp')::uuid),
  'steps are saved in order with positions 1..n');
select tests.ok((select soil_volume_m3_acre = 735 from public.crop_programmes where id = tests.get('gp')::uuid),
  'soil volume defaults to 735');

select public.save_crop_programme(
  jsonb_build_object('id', tests.get('gp'), 'crop', 'sunflower', 'name', 'Test programme', 'yield_goal_t_acre', 1.5),
  '[]'::jsonb,
  jsonb_build_array(jsonb_build_object('stage', 'harvest', 'method', 'none')));
select tests.ok((select count(*) = 1 from public.programme_steps where programme_id = tests.get('gp')::uuid)
  and (select count(*) = 0 from public.programme_requirements where programme_id = tests.get('gp')::uuid),
  'saving again replaces requirements and steps');

select tests.throws($$select public.save_crop_programme(
  jsonb_build_object('id', tests.get('gp'), 'crop', 'sunflower', 'name', 'Test programme', 'yield_goal_t_acre', 1.5),
  '[]'::jsonb, '[{"stage": "planting", "method": "fill_gap"}]'::jsonb)$$,
  'a gap step without nutrient and product is refused');
select tests.ok((select count(*) = 1 from public.programme_steps where programme_id = tests.get('gp')::uuid),
  'a refused save changes nothing');

select tests.login(tests.get('gfo'));
select tests.throws($$select public.save_crop_programme(
  '{"crop": "sunflower", "name": "Officer programme", "yield_goal_t_acre": 1}'::jsonb, '[]'::jsonb, '[]'::jsonb)$$,
  'a field officer cannot create a programme');
select tests.logout();
