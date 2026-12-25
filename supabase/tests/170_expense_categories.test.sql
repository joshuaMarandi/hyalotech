-- Expense categories, items, plots and receipts (Part 3).
select tests.set('xfm', tests.create_user('farmer17@hyalo.test', 'farmer')::text);
select tests.set('xfm2', tests.create_user('farmer18@hyalo.test', 'farmer')::text);
select tests.set('xad', tests.create_user('admin17@hyalo.test', 'admin')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Neema Ally', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('xfm')) returning id)
select tests.set('xf1', id::text) from i;
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Juma Said', 'male', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('xfm2')) returning id)
select tests.set('xf2', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('xf1'), 'maize', 2) returning id)
select tests.set('xp1', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('xf2'), 'maize', 1) returning id)
select tests.set('xp2', id::text) from i;
select tests.set('xwhole2', (select id::text from public.plots where farm_id = tests.get('xp2')::uuid and is_whole_farm));
select tests.set('xseed', (select id::text from public.expense_subcategories where name_en = 'Seed procurement'));
select tests.set('xlime', (select id::text from public.expense_subcategories where name_en = 'Liming'));

select tests.ok((select count(*) = 8 from public.expense_categories), 'eight main categories are seeded');
select tests.ok((select count(*) >= 100 from public.expense_subcategories)
  and (select bool_and(name_sw <> '') from public.expense_subcategories), 'subcategories are seeded in both languages');

select tests.login(tests.get('xfm'));
-- An older client sends only the old category.
with i as (insert into public.farm_expenses (farmer_id, farm_id, spent_on, category, amount_tzs)
  values (tests.get('xf1'), tests.get('xp1'), '2026-03-01', 'seed', 120000) returning *)
select tests.ok(category_code = 'planting' and subcategory_id = tests.get('xseed')::uuid and not needs_review,
  'an old seed expense maps to Planting > Seed procurement') from i;
with i as (insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs)
  values (tests.get('xf1'), '2026-03-02', 'labour', 30000) returning *)
select tests.ok(category_code = 'labour' and needs_review, 'an old labour expense is flagged for review') from i;
with i as (insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs)
  values (tests.get('xf1'), '2026-03-02', 'other', 5000) returning *)
select tests.ok(category_code is null and needs_review, 'an old "other" expense has no main category and needs review') from i;

-- The new structure fills the old category for older clients.
select tests.set('xitem', public.ensure_expense_item(tests.get('xlime')::uuid, '  Agricultural   lime ')::text);
select tests.ok(public.ensure_expense_item(tests.get('xlime')::uuid, 'agricultural lime') = tests.get('xitem')::uuid,
  'the same item typed again is reused');
with i as (insert into public.farm_expenses (farmer_id, farm_id, spent_on, subcategory_id, item_id, quantity, quantity_unit, amount_tzs)
  values (tests.get('xf1'), tests.get('xp1'), '2026-03-05', tests.get('xlime'), tests.get('xitem'), 10, 'bags', 150000) returning *)
select tests.set('xe1', id::text),
       tests.ok(category_code = 'land_preparation' and category = 'fertilizer', 'a new expense gets its main category and an old category') from i;
select tests.throws($$insert into public.farm_expenses (farmer_id, spent_on, category_code, subcategory_id, amount_tzs)
  values (tests.get('xf1'), '2026-03-05', 'harvesting', tests.get('xlime'), 1000)$$, 'a subcategory from another main category is refused');
select tests.throws($$insert into public.farm_expenses (farmer_id, spent_on, subcategory_id, item_id, amount_tzs)
  values (tests.get('xf1'), '2026-03-05', tests.get('xseed'), tests.get('xitem'), 1000)$$, 'an item from another subcategory is refused');
select tests.throws($$insert into public.farm_expenses (farmer_id, farm_id, plot_id, spent_on, category, amount_tzs)
  values (tests.get('xf1'), tests.get('xp1'), tests.get('xwhole2'), '2026-03-05', 'seed', 1000)$$, 'a plot from another farm is refused');
select tests.throws($$insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs, quantity)
  values (tests.get('xf1'), '2026-03-05', 'seed', 1000, 3)$$, 'a quantity needs a unit');
select tests.ok((select subcategory_name_en = 'Liming' and item_name = 'Agricultural lime' and receipt_count = 0
  from public.farm_expenses_list where id = tests.get('xe1')::uuid), 'the list shows names and the receipt count');

insert into public.farm_expense_receipts (expense_id, storage_path, file_name, mime_type)
values (tests.get('xe1'), tests.get('xe1') || '/r1.pdf', 'receipt.pdf', 'application/pdf');
select tests.ok((select receipt_count = 1 from public.farm_expenses_list where id = tests.get('xe1')::uuid), 'a receipt is attached');

select tests.login(tests.get('xfm2'));
select tests.ok((select count(*) = 0 from public.farm_expense_receipts), 'another farmer cannot see the receipt');
select tests.throws($$insert into public.farm_expense_receipts (expense_id, storage_path, file_name, mime_type)
  values (tests.get('xe1'), tests.get('xe1') || '/r2.pdf', 'x.pdf', 'application/pdf')$$, 'another farmer cannot attach a receipt');
select tests.throws($$insert into public.expense_subcategories (category_code, name_en, name_sw) values ('labour', 'Cooks', 'Wapishi')$$,
  'a farmer cannot add subcategories');

select tests.login(tests.get('xad'));
insert into public.expense_subcategories (category_code, name_en, name_sw) values ('labour', 'Cooks', 'Wapishi');
select tests.ok((select count(*) = 1 from public.expense_subcategories where name_en = 'Cooks'), 'an admin adds a subcategory');
select tests.logout();
