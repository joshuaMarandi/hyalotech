-- Soil test configuration references: SUA seed, labs list, edits by settings editors only.
select tests.ok((select count(*) = 7 from public.labs where name in
  ('Crop Nuts', 'University of Dar es Salaam', 'IITA', 'TVLA', 'TIRDO', 'SUA', 'UYOLE')), 'the seven laboratories are seeded');
select tests.ok((select count(*) >= 15 from public.soil_reference_ranges where source = 'SUA'), 'the SUA references are seeded');
select tests.ok((select count(*) = 3 from public.soil_reference_ranges where parameter_code = 'calcium' and variant_kind = 'texture'),
  'calcium has one range per soil texture');
select tests.ok((select count(*) = 1 from public.soil_reference_ranges where parameter_code = 'available_phosphorus' and is_default),
  'phosphorus has exactly one default method');
select tests.ok((select bool_and(category is not null) from public.soil_parameters), 'every soil parameter has a category');

select tests.set('sref_ad', tests.create_user('refadmin@hyalo.test', 'super_admin')::text);
select tests.set('sref_fo', tests.create_user('reffo@hyalo.test', 'field_officer', 'Iringa')::text);

select tests.login(tests.get('sref_fo'));
select tests.ok((select count(*) > 0 from public.soil_reference_ranges), 'any signed-in user can read the references');
select tests.throws($$select public.save_soil_reference('{"name_en":"X","unit":"%"}', '[{"range_text":"<1","upper":1},{"range_text":">1"}]')$$,
  'a field officer cannot change the references');
select tests.logout();

select tests.login(tests.get('sref_ad'));
select public.save_soil_reference(
  '{"parameter_code":"organic_matter","name_en":"Test OM","unit":"%","variant_kind":"method","is_default":false,"test_method":"Loss on ignition"}',
  '[{"level":"low","range_text":"<2","upper":2},{"level":"moderate","range_text":"2-4","upper":4},{"level":"high","range_text":">4","upper":99}]');
select tests.ok((select count(*) = 3 from public.soil_reference_bands where reference_id = (select id from public.soil_reference_ranges where name_en = 'Test OM')),
  'an admin can add a reference with its levels');
select tests.ok((select upper is null from public.soil_reference_bands where reference_id = (select id from public.soil_reference_ranges where name_en = 'Test OM') and position = 3),
  'the last level has no upper limit');
select tests.throws($$select public.save_soil_reference('{"name_en":"X"}', '[{"range_text":"all"}]')$$, 'a reference needs at least two levels');
select tests.logout();
