-- Part 3: expenses as Main category > Subcategory > Expense item, with plot,
-- quantity and unit, and receipts.
--
-- The eight main categories and their subcategories are reference data an
-- admin can edit in Settings. Expense items grow as users type new ones.
-- The old flat category stays on every row: older Android versions still
-- send it (it is mapped forward here), and they read it back (it is filled
-- from the new structure for rows saved the new way).

create table public.expense_categories (
  code        text primary key check (code ~ '^[a-z_]{2,40}$'),
  name_en     text not null check (length(trim(name_en)) between 2 and 80),
  name_sw     text not null check (length(trim(name_sw)) between 2 and 80),
  position    integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.expense_subcategories (
  id            uuid primary key default gen_random_uuid(),
  category_code text not null references public.expense_categories (code),
  name_en       text not null check (length(trim(name_en)) between 2 and 80),
  name_sw       text not null check (length(trim(name_sw)) between 2 and 80),
  position      integer not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index expense_subcategories_name_idx on public.expense_subcategories (category_code, lower(name_en));

create table public.expense_items (
  id             uuid primary key default gen_random_uuid(),
  subcategory_id uuid not null references public.expense_subcategories (id),
  name           text not null check (length(trim(name)) between 2 and 120),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  created_by     uuid references auth.users (id) default auth.uid()
);
create unique index expense_items_name_idx on public.expense_items (subcategory_id, lower(name));

create trigger expense_categories_set_updated_at before update on public.expense_categories
  for each row execute function public.set_updated_at();
create trigger expense_subcategories_set_updated_at before update on public.expense_subcategories
  for each row execute function public.set_updated_at();

alter table public.expense_categories enable row level security;
alter table public.expense_subcategories enable row level security;
alter table public.expense_items enable row level security;
create policy expense_categories_select on public.expense_categories for select to authenticated using (true);
create policy expense_categories_write on public.expense_categories for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));
create policy expense_subcategories_select on public.expense_subcategories for select to authenticated using (true);
create policy expense_subcategories_write on public.expense_subcategories for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));
-- Items are added through ensure_expense_item; admins can tidy them up.
create policy expense_items_select on public.expense_items for select to authenticated using (true);
create policy expense_items_update on public.expense_items for update to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));
grant select, insert, update on public.expense_categories, public.expense_subcategories to authenticated;
grant select, update on public.expense_items to authenticated;

do $$
declare t text;
begin
  foreach t in array array['expense_categories', 'expense_subcategories', 'expense_items'] loop
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                      for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;

insert into public.expense_categories (code, name_en, name_sw, position) values
  ('land_preparation', 'Land preparation', 'Utayarishaji wa shamba', 1),
  ('planting', 'Planting and crop establishment', 'Upandaji na uanzishaji wa zao', 2),
  ('crop_management', 'Crop management', 'Usimamizi wa zao', 3),
  ('harvesting', 'Harvesting', 'Uvunaji', 4),
  ('post_harvest', 'Post-harvest handling and processing', 'Utunzaji na usindikaji baada ya mavuno', 5),
  ('infrastructure', 'Farm infrastructure and equipment', 'Miundombinu na vifaa vya shamba', 6),
  ('labour', 'Labour and farm workforce', 'Nguvukazi ya shamba', 7),
  ('administration', 'Farm administration and general expenses', 'Utawala wa shamba na gharama za jumla', 8);

insert into public.expense_subcategories (category_code, name_en, name_sw, position) values
  ('land_preparation', 'Land clearing', 'Kusafisha ardhi', 1),
  ('land_preparation', 'Field cleaning', 'Kusafisha shamba', 2),
  ('land_preparation', 'Bush slashing', 'Kufyeka vichaka', 3),
  ('land_preparation', 'Controlled burning', 'Uchomaji uliodhibitiwa', 4),
  ('land_preparation', 'Primary tillage', 'Kulima kwa mara ya kwanza', 5),
  ('land_preparation', 'Secondary tillage', 'Kulima kwa mara ya pili', 6),
  ('land_preparation', 'Harrowing', 'Kuvuruga udongo kwa haro', 7),
  ('land_preparation', 'Deep tillage', 'Kulima kwa kina', 8),
  ('land_preparation', 'Ripping', 'Kupasua udongo kwa ripa', 9),
  ('land_preparation', 'Ridging', 'Kutengeneza matuta', 10),
  ('land_preparation', 'Furrowing', 'Kutengeneza mifereji', 11),
  ('land_preparation', 'Levelling', 'Kusawazisha ardhi', 12),
  ('land_preparation', 'Drainage preparation', 'Kuandaa mifereji ya maji', 13),
  ('land_preparation', 'Liming', 'Kuweka chokaa', 14),
  ('land_preparation', 'Gypsum application', 'Kuweka jasi', 15),
  ('land_preparation', 'Soil sampling and soil testing', 'Kuchukua sampuli na kupima udongo', 16),
  ('planting', 'Seed procurement', 'Ununuzi wa mbegu', 1),
  ('planting', 'Seed treatment', 'Kutibu mbegu', 2),
  ('planting', 'Nursery establishment', 'Kuanzisha kitalu', 3),
  ('planting', 'Sowing', 'Kusia mbegu', 4),
  ('planting', 'Broadcasting', 'Kumwaga mbegu kwa mtawanyo', 5),
  ('planting', 'Dibbling', 'Kupanda kwa shimo', 6),
  ('planting', 'Drilling', 'Kupanda kwa mstari', 7),
  ('planting', 'Transplanting', 'Kupandikiza miche', 8),
  ('planting', 'Planting materials', 'Vifaa vya kupandia', 9),
  ('planting', 'Basal fertilization', 'Mbolea ya kupandia', 10),
  ('planting', 'Manure application', 'Kuweka samadi', 11),
  ('planting', 'Compost application', 'Kuweka mboji', 12),
  ('planting', 'Biofertilizer application', 'Kuweka mbolea hai', 13),
  ('planting', 'Gap filling and replanting', 'Kuziba mapengo na kupanda upya', 14),
  ('crop_management', 'Irrigation', 'Umwagiliaji', 1),
  ('crop_management', 'Water management', 'Usimamizi wa maji', 2),
  ('crop_management', 'Weed management', 'Udhibiti wa magugu', 3),
  ('crop_management', 'Fertilizer application', 'Kuweka mbolea', 4),
  ('crop_management', 'Top dressing', 'Mbolea ya kukuzia', 5),
  ('crop_management', 'Foliar nutrition', 'Mbolea ya majani', 6),
  ('crop_management', 'Micronutrient application', 'Kuweka virutubisho vidogo', 7),
  ('crop_management', 'Organic fertilizer application', 'Kuweka mbolea ya asili', 8),
  ('crop_management', 'Biofertilizer application', 'Kuweka mbolea hai', 9),
  ('crop_management', 'Pest management', 'Udhibiti wa wadudu', 10),
  ('crop_management', 'Disease management', 'Udhibiti wa magonjwa', 11),
  ('crop_management', 'Pesticide application', 'Kunyunyizia viuatilifu', 12),
  ('crop_management', 'Fungicide application', 'Kunyunyizia viuakuvu', 13),
  ('crop_management', 'Pruning', 'Kupogoa', 14),
  ('crop_management', 'Desuckering', 'Kuondoa machipukizi', 15),
  ('crop_management', 'Staking', 'Kuweka vigingi', 16),
  ('crop_management', 'Trellising', 'Kuweka chanja', 17),
  ('crop_management', 'Earthing up', 'Kupandishia udongo', 18),
  ('crop_management', 'Thinning', 'Kupunguza miche', 19),
  ('crop_management', 'Mulching', 'Kuweka matandazo', 20),
  ('crop_management', 'Pollination management', 'Usimamizi wa uchavushaji', 21),
  ('crop_management', 'Crop monitoring', 'Ufuatiliaji wa zao', 22),
  ('harvesting', 'Manual harvesting', 'Kuvuna kwa mkono', 1),
  ('harvesting', 'Mechanical harvesting', 'Kuvuna kwa mashine', 2),
  ('harvesting', 'Picking', 'Kuchuma', 3),
  ('harvesting', 'Cutting', 'Kukata', 4),
  ('harvesting', 'Harvesting labour', 'Vibarua wa mavuno', 5),
  ('harvesting', 'Crop collection', 'Kukusanya mazao', 6),
  ('harvesting', 'Field transportation', 'Usafirishaji shambani', 7),
  ('harvesting', 'Harvesting equipment', 'Vifaa vya kuvunia', 8),
  ('post_harvest', 'Cleaning', 'Kusafisha', 1),
  ('post_harvest', 'Washing', 'Kuosha', 2),
  ('post_harvest', 'Sorting', 'Kuchambua', 3),
  ('post_harvest', 'Drying', 'Kukausha', 4),
  ('post_harvest', 'Threshing', 'Kupura', 5),
  ('post_harvest', 'Shelling', 'Kupukuchua', 6),
  ('post_harvest', 'Milling', 'Kusaga', 7),
  ('post_harvest', 'Grading', 'Kupanga madaraja', 8),
  ('post_harvest', 'Packaging', 'Ufungashaji', 9),
  ('post_harvest', 'Storage', 'Uhifadhi', 10),
  ('post_harvest', 'Preservation', 'Kuzuia uharibifu wa mazao', 11),
  ('post_harvest', 'Quality testing', 'Kupima ubora', 12),
  ('post_harvest', 'Transportation to market', 'Usafirishaji kwenda sokoni', 13),
  ('infrastructure', 'Machinery purchase', 'Ununuzi wa mashine', 1),
  ('infrastructure', 'Equipment maintenance', 'Matengenezo ya vifaa', 2),
  ('infrastructure', 'Spare parts', 'Vipuri', 3),
  ('infrastructure', 'Irrigation infrastructure', 'Miundombinu ya umwagiliaji', 4),
  ('infrastructure', 'Water pumps', 'Pampu za maji', 5),
  ('infrastructure', 'Pipes', 'Mabomba', 6),
  ('infrastructure', 'Farm structures', 'Majengo ya shamba', 7),
  ('infrastructure', 'Greenhouse materials', 'Vifaa vya kitalu nyumba', 8),
  ('infrastructure', 'Fencing', 'Uzio', 9),
  ('infrastructure', 'Tools', 'Zana', 10),
  ('infrastructure', 'Fuel and electricity', 'Mafuta na umeme', 11),
  ('labour', 'Permanent workers', 'Wafanyakazi wa kudumu', 1),
  ('labour', 'Casual labour', 'Vibarua', 2),
  ('labour', 'Farm supervisors', 'Wasimamizi wa shamba', 3),
  ('labour', 'Agronomists', 'Wataalamu wa kilimo', 4),
  ('labour', 'Technical workers', 'Mafundi', 5),
  ('labour', 'Contract labour', 'Wafanyakazi wa mkataba', 6),
  ('labour', 'Worker welfare', 'Ustawi wa wafanyakazi', 7),
  ('administration', 'Land rent', 'Kodi ya ardhi', 1),
  ('administration', 'Permits and licenses', 'Vibali na leseni', 2),
  ('administration', 'Crop insurance', 'Bima ya mazao', 3),
  ('administration', 'Farm insurance', 'Bima ya shamba', 4),
  ('administration', 'Communication', 'Mawasiliano', 5),
  ('administration', 'Internet', 'Intaneti', 6),
  ('administration', 'Bank charges', 'Makato ya benki', 7),
  ('administration', 'Loan interest', 'Riba ya mkopo', 8),
  ('administration', 'Consultancy', 'Ushauri wa kitaalamu', 9),
  ('administration', 'Accounting', 'Uhasibu', 10),
  ('administration', 'Security', 'Ulinzi', 11);


-- Finds or adds an expense item under a subcategory and returns its id.
create or replace function public.ensure_expense_item(p_subcategory uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id uuid;
begin
  if not (public.has_permission('expenses', 'create') or public.has_permission('expenses', 'edit')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'The item name must be 2 to 120 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.expense_subcategories where id = p_subcategory and is_active) then
    raise exception 'Subcategory not found' using errcode = 'P0002';
  end if;
  insert into public.expense_items (subcategory_id, name) values (p_subcategory, v_name)
  on conflict (subcategory_id, lower(name)) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.expense_items where subcategory_id = p_subcategory and lower(name) = lower(v_name);
  end if;
  return v_id;
end;
$$;
revoke all on function public.ensure_expense_item(uuid, text) from public, anon;
grant execute on function public.ensure_expense_item(uuid, text) to authenticated;

------------------------------------------------------------------------------
-- New expense fields.
alter table public.farm_expenses
  add column category_code  text references public.expense_categories (code),
  add column subcategory_id uuid references public.expense_subcategories (id),
  add column item_id        uuid references public.expense_items (id),
  add column plot_id        uuid references public.plots (id),
  add column quantity       numeric(14, 3) check (quantity is null or quantity > 0),
  add column quantity_unit  text check (quantity_unit is null or quantity_unit in (
                              'kg', 'g', 'tonnes', 'litres', 'ml', 'bags', 'crates', 'pieces',
                              'acres', 'ha', 'hours', 'days', 'trips', 'person_days', 'other')),
  add column needs_review   boolean not null default false,
  add constraint farm_expenses_quantity_pair check ((quantity is null) = (quantity_unit is null));

create index farm_expenses_category_idx on public.farm_expenses (category_code, subcategory_id);
create index farm_expenses_plot_idx on public.farm_expenses (plot_id);

-- Old flat category to the new structure. "review" rows are flagged.
create table public.expense_legacy_map (
  legacy        text primary key,
  category_code text references public.expense_categories (code),
  subcategory   text,
  review        boolean not null
);
insert into public.expense_legacy_map values
  ('seed', 'planting', 'Seed procurement', false),
  ('fertilizer', 'crop_management', 'Fertilizer application', false),
  ('pesticide', 'crop_management', 'Pesticide application', false),
  ('labour', 'labour', 'Casual labour', true),
  ('irrigation', 'crop_management', 'Irrigation', false),
  ('transport', 'post_harvest', 'Transportation to market', true),
  ('equipment', 'infrastructure', 'Equipment maintenance', true),
  ('land', 'administration', 'Land rent', false),
  ('storage', 'post_harvest', 'Storage', false),
  ('other', null, null, true);
alter table public.expense_legacy_map enable row level security;
create policy expense_legacy_map_select on public.expense_legacy_map for select to authenticated using (true);
grant select on public.expense_legacy_map to authenticated;

-- Existing rows, without touching updated_at or the audit log.
alter table public.farm_expenses disable trigger user;
update public.farm_expenses e
   set category_code = m.category_code,
       subcategory_id = (select s.id from public.expense_subcategories s
                          where s.category_code = m.category_code and s.name_en = m.subcategory),
       needs_review = m.review
  from public.expense_legacy_map m
 where m.legacy = e.category;
alter table public.farm_expenses enable trigger user;

-- The old category for a row saved the new way (best match, else "other").
create or replace function public.expense_legacy_category(p_category text, p_subcategory uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when s.name_en in ('Seed procurement', 'Seed treatment', 'Planting materials') then 'seed'
    when s.name_en ilike '%fertiliz%' or s.name_en in ('Top dressing', 'Foliar nutrition', 'Micronutrient application',
         'Manure application', 'Compost application', 'Liming', 'Gypsum application') then 'fertilizer'
    when s.name_en in ('Pesticide application', 'Fungicide application', 'Pest management', 'Disease management') then 'pesticide'
    when s.name_en in ('Irrigation', 'Water management', 'Irrigation infrastructure', 'Water pumps', 'Pipes') then 'irrigation'
    when s.name_en in ('Storage', 'Preservation') then 'storage'
    when s.name_en in ('Transportation to market', 'Field transportation') then 'transport'
    when s.name_en = 'Land rent' then 'land'
    when p_category = 'labour' or s.name_en = 'Harvesting labour' then 'labour'
    when p_category = 'infrastructure' then 'equipment'
    else 'other'
  end
  from (select 1) one
  left join public.expense_subcategories s on s.id = p_subcategory;
$$;

-- Keeps the structure consistent and the two category fields in step.
create or replace function public.farm_expenses_classify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_map public.expense_legacy_map;
  v_cat text;
  v_structure_changed boolean;
begin
  -- A client that sends only the old category (older Android versions).
  if new.category_code is null and new.subcategory_id is null and new.category is not null
     and (tg_op = 'INSERT' or new.category is distinct from old.category) then
    select * into v_map from public.expense_legacy_map where legacy = new.category;
    new.category_code := v_map.category_code;
    new.subcategory_id := (select id from public.expense_subcategories
                            where category_code = v_map.category_code and name_en = v_map.subcategory);
    new.needs_review := coalesce(v_map.review, true);
  end if;

  if new.subcategory_id is not null then
    select category_code into v_cat from public.expense_subcategories where id = new.subcategory_id;
    if new.category_code is null then
      new.category_code := v_cat;
    elsif new.category_code <> v_cat then
      raise exception 'The subcategory belongs to another main category' using errcode = '22023';
    end if;
  end if;
  if new.item_id is not null and not exists (
       select 1 from public.expense_items where id = new.item_id and subcategory_id = new.subcategory_id) then
    raise exception 'The expense item belongs to another subcategory' using errcode = '22023';
  end if;

  if new.plot_id is not null then
    if new.farm_id is null or not exists (
         select 1 from public.plots where id = new.plot_id and farm_id = new.farm_id and deleted_at is null) then
      raise exception 'The plot is not on this farm' using errcode = '22023';
    end if;
  end if;

  v_structure_changed := tg_op = 'INSERT'
    or new.category_code is distinct from old.category_code
    or new.subcategory_id is distinct from old.subcategory_id;
  if new.category is null
     or (v_structure_changed and new.category_code is not null and tg_op = 'UPDATE' and new.category is not distinct from old.category)
     or (tg_op = 'INSERT' and new.category_code is not null and new.category is null) then
    new.category := public.expense_legacy_category(new.category_code, new.subcategory_id);
  end if;
  if new.category_code is null then
    new.needs_review := true;
  end if;
  return new;
end;
$$;

create trigger farm_expenses_classify before insert or update on public.farm_expenses
  for each row execute function public.farm_expenses_classify();

------------------------------------------------------------------------------
-- Receipts: expense-receipts/<expense_id>/...
create or replace function public.can_access_expense(p_expense_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_access_farmer(e.farmer_id, p_action, 'expenses')
    from public.farm_expenses e where e.id = p_expense_id and e.deleted_at is null
  ), false);
$$;
grant execute on function public.can_access_expense(uuid, text) to authenticated;

create table public.farm_expense_receipts (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.farm_expenses (id),
  storage_path text not null unique,
  file_name    text not null check (length(file_name) between 1 and 200),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   integer check (size_bytes is null or size_bytes between 1 and 5242880),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid()
);
create index farm_expense_receipts_expense_idx on public.farm_expense_receipts (expense_id);

alter table public.farm_expense_receipts enable row level security;
create policy farm_expense_receipts_select on public.farm_expense_receipts for select to authenticated
  using (public.can_access_expense(expense_id, 'view'));
create policy farm_expense_receipts_insert on public.farm_expense_receipts for insert to authenticated
  with check (public.can_access_expense(expense_id, 'edit') or public.can_access_expense(expense_id, 'create'));
create policy farm_expense_receipts_delete on public.farm_expense_receipts for delete to authenticated
  using (public.can_access_expense(expense_id, 'edit'));
grant select, insert, delete on public.farm_expense_receipts to authenticated;
create trigger farm_expense_receipts_audit after insert or update or delete on public.farm_expense_receipts
  for each row execute function public.audit_row_change();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('expense-receipts', 'expense-receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy expense_receipts_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'expense-receipts'
         and public.can_access_expense(public.safe_uuid((storage.foldername(name))[1]), 'view'));
create policy expense_receipts_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'expense-receipts'
              and (public.can_access_expense(public.safe_uuid((storage.foldername(name))[1]), 'edit')
                   or public.can_access_expense(public.safe_uuid((storage.foldername(name))[1]), 'create')));
create policy expense_receipts_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'expense-receipts'
         and public.can_access_expense(public.safe_uuid((storage.foldername(name))[1]), 'edit'));

------------------------------------------------------------------------------
-- The list view, rebuilt with the new names.
drop view public.farm_expenses_list;
create view public.farm_expenses_list with (security_invoker = true) as
select e.*, fp.farm_code, fp.name as farm_name, f.farmer_code, f.full_name as farmer_name, f.region_id,
       r.name as region_name,
       c.name_en as category_name_en, c.name_sw as category_name_sw,
       s.name_en as subcategory_name_en, s.name_sw as subcategory_name_sw,
       i.name as item_name,
       p.name as plot_name, p.is_whole_farm as plot_is_whole_farm, p.area_ha as plot_area_ha,
       (select count(*)::integer from public.farm_expense_receipts x where x.expense_id = e.id) as receipt_count
from public.farm_expenses e
join public.farmers f on f.id = e.farmer_id
left join public.farm_plots fp on fp.id = e.farm_id
left join public.regions r on r.id = f.region_id
left join public.expense_categories c on c.code = e.category_code
left join public.expense_subcategories s on s.id = e.subcategory_id
left join public.expense_items i on i.id = e.item_id
left join public.plots p on p.id = e.plot_id;

revoke all on public.farm_expenses_list from anon;
grant select on public.farm_expenses_list to authenticated;
