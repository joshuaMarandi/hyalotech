-- 0012 Soil intelligence: laboratories, soil samples and the lab workflow,
-- results, crop requirements, fertilizer products and recommendations.
--
-- Sample IDs (HF-S-000001) and recommendation IDs (HF-R-000001) come from
-- sequences in BEFORE INSERT triggers. Sample status changes only through
-- move_sample() (or when results are saved), and every change is kept in
-- sample_status_history. Recommendations are approved only through
-- decide_recommendation(); farmers see approved ones only.

------------------------------------------------------------------------------
-- Laboratories and their technicians
------------------------------------------------------------------------------
create table public.labs (
  id         smallint generated always as identity primary key,
  name       text not null unique check (length(trim(name)) between 2 and 120),
  region_id  smallint references public.regions (id),
  phone      text check (phone is null or phone ~ '^\+?[0-9 ]{9,16}$'),
  email      citext,
  address    text check (address is null or length(address) <= 300),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid()
);

create trigger labs_set_updated_at before update on public.labs
  for each row execute function public.set_updated_at();

create table public.lab_members (
  lab_id     smallint not null references public.labs (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) default auth.uid(),
  primary key (lab_id, profile_id)
);

create index lab_members_profile_idx on public.lab_members (profile_id);

create or replace function public.is_lab_member(p_lab_id smallint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lab_members m join public.labs l on l.id = m.lab_id
    where m.lab_id = p_lab_id and m.profile_id = auth.uid() and l.is_active);
$$;

alter table public.labs enable row level security;
alter table public.lab_members enable row level security;

create policy labs_select on public.labs for select to authenticated using (true);
create policy labs_write on public.labs for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));
create policy lab_members_select on public.lab_members for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('settings', 'view'));
create policy lab_members_write on public.lab_members for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));

------------------------------------------------------------------------------
-- Soil samples
------------------------------------------------------------------------------
create sequence public.sample_code_seq;

create table public.soil_samples (
  id             uuid primary key default gen_random_uuid(),
  sample_code    text not null unique,
  -- Always set: the photo path is <client_uuid>/<file>, known before upload.
  client_uuid    uuid not null unique default gen_random_uuid(),
  farm_id        uuid not null references public.farm_plots (id),
  farmer_id      uuid not null references public.farmers (id),
  region_id      smallint references public.regions (id),
  sampled_on     date not null default current_date check (sampled_on <= current_date + 1),
  depth_cm       smallint not null default 20 check (depth_cm between 5 and 100),
  lat            numeric(9, 6) check (lat between -12.5 and -0.5),
  lng            numeric(9, 6) check (lng between 29 and 41),
  gps_accuracy_m numeric(7, 2),
  photo_path     text,
  notes          text check (notes is null or length(notes) <= 1000),
  status         text not null default 'collected' check (status in
                   ('collected', 'dispatched', 'received', 'in_analysis', 'results_uploaded', 'verified', 'approved')),
  lab_id         smallint references public.labs (id),
  status_changed_at timestamptz not null default now(),
  collected_by   uuid references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid references auth.users (id),
  deleted_at     timestamptz
);

create index soil_samples_farm_idx on public.soil_samples (farm_id);
create index soil_samples_farmer_idx on public.soil_samples (farmer_id);
create index soil_samples_status_idx on public.soil_samples (status) where deleted_at is null;
create index soil_samples_lab_idx on public.soil_samples (lab_id) where deleted_at is null;
create index soil_samples_region_idx on public.soil_samples (region_id);

create table public.sample_status_history (
  id          bigint generated always as identity primary key,
  sample_id   uuid not null references public.soil_samples (id) on delete cascade,
  from_status text,
  to_status   text not null,
  lab_id      smallint references public.labs (id),
  note        text,
  changed_by  uuid references auth.users (id),
  changed_at  timestamptz not null default now()
);

create index sample_status_history_sample_idx on public.sample_status_history (sample_id, changed_at);

-- Sample scope: the farmer rules (own, assigned, region, all), plus for
-- 'assigned' the samples a user collected and, for lab technicians, samples
-- sent to their laboratory.
create or replace function public.scope_allows_sample(
  p_scope text, p_farmer_id uuid, p_lab_id smallint, p_status text, p_collected_by uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_scope is not null and (
    coalesce((select public.scope_allows_farmer(p_scope, f.id, f.region_id, f.profile_id, f.created_by)
              from public.farmers f where f.id = p_farmer_id), false)
    or (p_scope = 'assigned' and p_collected_by = auth.uid())
    or (p_scope = 'assigned' and p_lab_id is not null and p_status <> 'collected' and public.is_lab_member(p_lab_id))
  );
$$;

create or replace function public.can_access_sample(p_sample_id uuid, p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.scope_allows_sample(public.permission_scope(p_module, p_action), s.farmer_id, s.lab_id, s.status, s.collected_by)
    from public.soil_samples s where s.id = p_sample_id and s.deleted_at is null
  ), false);
$$;

create or replace function public.soil_samples_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_moving boolean := coalesce(current_setting('hyalotech.sample_move', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.sample_code := 'HF-S-' || lpad(nextval('public.sample_code_seq')::text, 6, '0');
    new.created_by := coalesce(new.created_by, auth.uid());
    new.collected_by := coalesce(new.collected_by, auth.uid());
    new.status := 'collected';
    new.lab_id := null;
    new.status_changed_at := now();
  else
    if new.sample_code <> old.sample_code or new.client_uuid <> old.client_uuid then
      raise exception 'Sample ID and client reference cannot be changed' using errcode = '42501';
    end if;
    if not v_moving and (new.status is distinct from old.status or new.lab_id is distinct from old.lab_id) then
      raise exception 'Use the sample status actions to change status or laboratory' using errcode = '42501';
    end if;
    if new.farm_id <> old.farm_id and old.status <> 'collected' then
      raise exception 'The farm of a sample in the lab cannot be changed' using errcode = '42501';
    end if;
    if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null
       and not public.has_permission('soil_samples', 'delete') then
      raise exception 'Not allowed to archive samples' using errcode = '42501';
    end if;
  end if;
  select farmer_id, region_id into strict new.farmer_id, new.region_id from public.farm_plots where id = new.farm_id;
  return new;
end;
$$;

create trigger soil_samples_before_write before insert or update on public.soil_samples
  for each row execute function public.soil_samples_before_write();
create trigger soil_samples_set_updated_at before update on public.soil_samples
  for each row execute function public.set_updated_at();

create or replace function public.soil_samples_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.lab_id is distinct from old.lab_id then
    insert into public.sample_status_history (sample_id, from_status, to_status, lab_id, note, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, new.lab_id,
            nullif(current_setting('hyalotech.sample_note', true), ''), auth.uid());
  end if;
  return new;
end;
$$;

create trigger soil_samples_history after insert or update on public.soil_samples
  for each row execute function public.soil_samples_history();

alter table public.soil_samples enable row level security;
alter table public.sample_status_history enable row level security;

create policy soil_samples_select on public.soil_samples for select to authenticated
  using (
    (deleted_at is null and (
      public.scope_allows_sample(public.permission_scope('soil_samples', 'view'), farmer_id, lab_id, status, collected_by)
      -- A farmer sees samples behind their approved soil reports.
      or (status = 'approved' and public.scope_allows_sample(public.permission_scope('soil_reports', 'view'), farmer_id, lab_id, status, collected_by))))
    or (deleted_at is not null and public.permission_scope('soil_samples', 'delete') = 'all')
  );
create policy soil_samples_insert on public.soil_samples for insert to authenticated
  with check (public.can_access_farm(farm_id, 'view')
              and public.scope_allows_sample(public.permission_scope('soil_samples', 'create'), farmer_id, null, 'collected', auth.uid()));
create policy soil_samples_update on public.soil_samples for update to authenticated
  using (public.scope_allows_sample(public.permission_scope('soil_samples', 'edit'), farmer_id, lab_id, status, collected_by)
         or public.scope_allows_sample(public.permission_scope('soil_samples', 'delete'), farmer_id, lab_id, status, collected_by))
  with check (public.scope_allows_sample(public.permission_scope('soil_samples', 'edit'), farmer_id, lab_id, status, collected_by)
              or public.scope_allows_sample(public.permission_scope('soil_samples', 'delete'), farmer_id, lab_id, status, collected_by));

create policy sample_status_history_select on public.sample_status_history for select to authenticated
  using (exists (select 1 from public.soil_samples s where s.id = sample_id));

------------------------------------------------------------------------------
-- Lab workflow
--   collected -> dispatched      (send to a lab)       soil_samples edit, region or all
--   dispatched -> collected      (recall)              soil_samples edit, region or all
--   dispatched -> received       (lab received it)     soil_samples edit in scope (lab member)
--   received -> in_analysis                            soil_samples edit in scope
--   received|in_analysis -> results_uploaded           automatic when results are saved
--   results_uploaded -> verified -> approved           soil_results approve
--   results_uploaded|verified -> in_analysis           soil_results approve, note required
------------------------------------------------------------------------------
create or replace function public.move_sample(p_sample_id uuid, p_to text, p_note text default null, p_lab_id smallint default null)
returns public.soil_samples
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.soil_samples;
  v_edit text := public.permission_scope('soil_samples', 'edit');
  v_ok boolean;
  v_lab smallint;
begin
  select * into s from public.soil_samples where id = p_sample_id and deleted_at is null for update;
  if s.id is null then
    raise exception 'Sample not found' using errcode = 'P0002';
  end if;
  v_lab := s.lab_id;

  case
    when s.status = 'collected' and p_to = 'dispatched' then
      v_ok := v_edit in ('region', 'all') and public.scope_allows_sample(v_edit, s.farmer_id, s.lab_id, s.status, s.collected_by);
      v_lab := coalesce(p_lab_id, s.lab_id);
      if v_lab is null or not exists (select 1 from public.labs where id = v_lab and is_active) then
        raise exception 'Choose an active laboratory' using errcode = '22023';
      end if;
    when s.status = 'dispatched' and p_to = 'collected' then
      v_ok := v_edit in ('region', 'all') and public.scope_allows_sample(v_edit, s.farmer_id, s.lab_id, s.status, s.collected_by);
      v_lab := null;
    when (s.status = 'dispatched' and p_to = 'received') or (s.status = 'received' and p_to = 'in_analysis') then
      v_ok := public.scope_allows_sample(v_edit, s.farmer_id, s.lab_id, s.status, s.collected_by)
              and (v_edit <> 'assigned' or public.is_lab_member(s.lab_id));
    when s.status in ('received', 'in_analysis') and p_to = 'results_uploaded' then
      v_ok := exists (select 1 from public.soil_results r where r.sample_id = s.id)
              and public.scope_allows_sample(public.permission_scope('soil_results', 'edit'), s.farmer_id, s.lab_id, s.status, s.collected_by);
    when (s.status = 'results_uploaded' and p_to = 'verified') or (s.status = 'verified' and p_to = 'approved') then
      v_ok := public.scope_allows_sample(public.permission_scope('soil_results', 'approve'), s.farmer_id, s.lab_id, s.status, s.collected_by);
    when s.status in ('results_uploaded', 'verified') and p_to = 'in_analysis' then
      v_ok := public.scope_allows_sample(public.permission_scope('soil_results', 'approve'), s.farmer_id, s.lab_id, s.status, s.collected_by);
      if coalesce(trim(p_note), '') = '' then
        raise exception 'Say why the results are sent back' using errcode = '22023';
      end if;
    else
      raise exception 'A sample cannot move from % to %', s.status, p_to using errcode = '22023';
  end case;

  if not coalesce(v_ok, false) then
    raise exception 'Not allowed to move this sample to %', p_to using errcode = '42501';
  end if;

  perform set_config('hyalotech.sample_move', 'on', true);
  perform set_config('hyalotech.sample_note', coalesce(trim(p_note), ''), true);
  update public.soil_samples
     set status = p_to, lab_id = v_lab, status_changed_at = now()
   where id = s.id
  returning * into s;
  perform set_config('hyalotech.sample_move', 'off', true);
  perform set_config('hyalotech.sample_note', '', true);

  if p_to in ('verified', 'approved') then
    perform public.audit_decision('soil_samples', s.id::text, 'APPROVE', jsonb_build_object('status', p_to));
  elsif p_to = 'in_analysis' and p_note is not null then
    perform public.audit_decision('soil_samples', s.id::text, 'REJECT', jsonb_build_object('status', p_to, 'note', p_note));
  end if;
  return s;
end;
$$;

revoke all on function public.move_sample(uuid, text, text, smallint) from public, anon;
grant execute on function public.move_sample(uuid, text, text, smallint) to authenticated;

------------------------------------------------------------------------------
-- Results (one row per sample)
------------------------------------------------------------------------------
create table public.soil_results (
  id                 uuid primary key default gen_random_uuid(),
  sample_id          uuid not null unique references public.soil_samples (id) on delete cascade,
  ph                 numeric(4, 2) check (ph between 2 and 11),
  organic_matter_pct numeric(5, 2) check (organic_matter_pct between 0 and 100),
  nitrogen_pct       numeric(5, 3) check (nitrogen_pct between 0 and 5),
  phosphorus_mgkg    numeric(7, 2) check (phosphorus_mgkg between 0 and 2000),
  potassium_cmolkg   numeric(6, 3) check (potassium_cmolkg between 0 and 50),
  calcium_cmolkg     numeric(6, 2) check (calcium_cmolkg between 0 and 200),
  magnesium_cmolkg   numeric(6, 2) check (magnesium_cmolkg between 0 and 100),
  cec_cmolkg         numeric(6, 2) check (cec_cmolkg between 0 and 300),
  ec_dsm             numeric(6, 3) check (ec_dsm between 0 and 100),
  -- mg/kg: sulphur, zinc, boron, copper, iron, manganese
  micronutrients     jsonb not null default '{}'::jsonb check (jsonb_typeof(micronutrients) = 'object'),
  texture            text check (texture in ('sand', 'loamy_sand', 'sandy_loam', 'loam', 'silt_loam', 'silt',
                                             'sandy_clay_loam', 'clay_loam', 'silty_clay_loam', 'sandy_clay', 'silty_clay', 'clay')),
  analysed_on        date,
  lab_reference      text check (lab_reference is null or length(lab_reference) <= 60),
  method_notes       text check (method_notes is null or length(method_notes) <= 1000),
  entered_by         uuid references auth.users (id) default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create trigger soil_results_set_updated_at before update on public.soil_results
  for each row execute function public.set_updated_at();

create or replace function public.soil_results_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  select status into v_status from public.soil_samples where id = new.sample_id and deleted_at is null;
  if v_status is null then
    raise exception 'Sample not found' using errcode = 'P0002';
  end if;
  if tg_op = 'UPDATE' and new.sample_id <> old.sample_id then
    raise exception 'Results cannot move to another sample' using errcode = '42501';
  end if;
  if v_status not in ('received', 'in_analysis', 'results_uploaded') then
    raise exception 'Results can be entered once the lab has received the sample, and not after verification'
      using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    new.entered_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger soil_results_before_write before insert or update on public.soil_results
  for each row execute function public.soil_results_before_write();

-- Saving results moves the sample to Results uploaded.
create or replace function public.soil_results_mark_uploaded()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev text := coalesce(current_setting('hyalotech.sample_move', true), '');
begin
  if exists (select 1 from public.soil_samples where id = new.sample_id and status in ('received', 'in_analysis')) then
    perform set_config('hyalotech.sample_move', 'on', true);
    update public.soil_samples set status = 'results_uploaded', status_changed_at = now() where id = new.sample_id;
    perform set_config('hyalotech.sample_move', v_prev, true);
  end if;
  return new;
end;
$$;

create trigger soil_results_mark_uploaded after insert or update on public.soil_results
  for each row execute function public.soil_results_mark_uploaded();

alter table public.soil_results enable row level security;

create policy soil_results_select on public.soil_results for select to authenticated
  using (
    public.can_access_sample(sample_id, 'soil_results', 'view')
    or exists (select 1 from public.soil_samples s where s.id = sample_id and s.status = 'approved'
               and public.can_access_sample(s.id, 'soil_reports', 'view'))
  );
create policy soil_results_insert on public.soil_results for insert to authenticated
  with check (public.can_access_sample(sample_id, 'soil_results', 'create'));
create policy soil_results_update on public.soil_results for update to authenticated
  using (public.can_access_sample(sample_id, 'soil_results', 'edit'))
  with check (public.can_access_sample(sample_id, 'soil_results', 'edit'));

------------------------------------------------------------------------------
-- Crop requirements: thresholds per crop and soil parameter, and how much
-- nutrient (kg/ha, or kg lime/ha) to apply for each class. Edited by
-- agronomists; the calculator in web/src/lib/soil reads them.
------------------------------------------------------------------------------
create table public.crop_requirements (
  id              uuid primary key default gen_random_uuid(),
  crop            text not null references public.crops (code) on update cascade,
  parameter       text not null check (parameter in ('ph', 'organic_matter', 'nitrogen', 'phosphorus', 'potassium',
                                                     'calcium', 'magnesium', 'sulphur', 'zinc', 'boron', 'ec')),
  unit            text not null check (length(unit) <= 20),
  deficient_below numeric(10, 3),
  optimal_min     numeric(10, 3) not null,
  optimal_max     numeric(10, 3) not null,
  -- Nutrient the corrective products supply; null when the parameter only gets advice.
  apply_nutrient  text check (apply_nutrient in ('n', 'p2o5', 'k2o', 'ca', 'mg', 's', 'zn', 'b', 'lime')),
  apply_deficient numeric(10, 2) not null default 0 check (apply_deficient >= 0),
  apply_low       numeric(10, 2) not null default 0 check (apply_low >= 0),
  apply_optimal   numeric(10, 2) not null default 0 check (apply_optimal >= 0),
  apply_high      numeric(10, 2) not null default 0 check (apply_high >= 0),
  notes           text check (notes is null or length(notes) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) default auth.uid(),
  unique (crop, parameter),
  check (optimal_min <= optimal_max),
  check (deficient_below is null or deficient_below <= optimal_min)
);

create trigger crop_requirements_set_updated_at before update on public.crop_requirements
  for each row execute function public.set_updated_at();

alter table public.crop_requirements enable row level security;
create policy crop_requirements_select on public.crop_requirements for select to authenticated using (true);
create policy crop_requirements_insert on public.crop_requirements for insert to authenticated
  with check (public.has_permission('crop_requirements', 'create'));
create policy crop_requirements_update on public.crop_requirements for update to authenticated
  using (public.has_permission('crop_requirements', 'edit')) with check (public.has_permission('crop_requirements', 'edit'));
create policy crop_requirements_delete on public.crop_requirements for delete to authenticated
  using (public.has_permission('crop_requirements', 'delete'));

------------------------------------------------------------------------------
-- Fertilizer, foliar and lime products used by the calculator
------------------------------------------------------------------------------
create table public.fertilizer_products (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null unique check (length(trim(name)) between 2 and 120),
  brand              text check (brand is null or length(brand) <= 60),
  kind               text not null check (kind in ('fertilizer', 'foliar', 'lime', 'organic')),
  stage              text not null check (stage in ('pre_planting', 'planting', 'top_dressing', 'foliar')),
  -- Nutrient content in percent: n, p2o5, k2o, ca, mg, s, zn, b; lime products use caco3 (neutralising value).
  composition        jsonb not null default '{}'::jsonb check (jsonb_typeof(composition) = 'object'),
  unit               text not null default 'kg' check (unit in ('kg', 'l')),
  pack_size          numeric(8, 2) check (pack_size is null or pack_size > 0),
  -- Foliar products: label rate per hectare per spray (kg or l).
  foliar_rate_per_ha numeric(8, 2) check (foliar_rate_per_ha is null or foliar_rate_per_ha > 0),
  is_preferred       boolean not null default false,
  is_active          boolean not null default true,
  notes              text check (notes is null or length(notes) <= 500),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references auth.users (id) default auth.uid(),
  deleted_at         timestamptz
);

create trigger fertilizer_products_set_updated_at before update on public.fertilizer_products
  for each row execute function public.set_updated_at();

alter table public.fertilizer_products enable row level security;
create policy fertilizer_products_select on public.fertilizer_products for select to authenticated
  using (deleted_at is null or public.has_permission('crop_requirements', 'delete'));
create policy fertilizer_products_insert on public.fertilizer_products for insert to authenticated
  with check (public.has_permission('crop_requirements', 'create'));
create policy fertilizer_products_update on public.fertilizer_products for update to authenticated
  using (public.has_permission('crop_requirements', 'edit')) with check (public.has_permission('crop_requirements', 'edit'));

------------------------------------------------------------------------------
-- Recommendations
------------------------------------------------------------------------------
create sequence public.recommendation_code_seq;

create table public.recommendations (
  id             uuid primary key default gen_random_uuid(),
  rec_code       text not null unique,
  farm_id        uuid not null references public.farm_plots (id),
  farmer_id      uuid not null references public.farmers (id),
  sample_id      uuid not null references public.soil_samples (id),
  region_id      smallint references public.regions (id),
  crop           text not null references public.crops (code),
  area_ha        numeric(10, 4) not null check (area_ha > 0),
  planting_date  date not null,
  language       text not null default 'sw' check (language in ('en', 'sw')),
  -- Calculator output when generated: classes, thresholds used, needs, plan.
  engine         jsonb not null,
  ai_status      text not null default 'fallback' check (ai_status in ('ok', 'fallback', 'error')),
  ai_draft       text,
  explanation    text not null default '' check (length(explanation) <= 8000),
  status         text not null default 'in_review' check (status in ('draft', 'in_review', 'approved', 'rejected')),
  decision_note  text,
  approved_by    uuid references auth.users (id),
  approved_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid references auth.users (id),
  deleted_at     timestamptz
);

create index recommendations_farm_idx on public.recommendations (farm_id);
create index recommendations_farmer_idx on public.recommendations (farmer_id);
create index recommendations_status_idx on public.recommendations (status) where deleted_at is null;

create table public.recommendation_items (
  id                uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null references public.recommendations (id) on delete cascade,
  product_id        uuid references public.fertilizer_products (id),
  product_name      text not null,
  stage             text not null check (stage in ('pre_planting', 'planting', 'top_dressing', 'foliar')),
  day_offset        integer not null default 0 check (day_offset between -120 and 365),
  rate_per_ha       numeric(10, 2) not null check (rate_per_ha >= 0),
  unit              text not null default 'kg' check (unit in ('kg', 'l')),
  total_quantity    numeric(12, 2) not null check (total_quantity >= 0),
  -- kg of each nutrient this line supplies per hectare
  supplies          jsonb not null default '{}'::jsonb,
  method            text check (method is null or length(method) <= 300),
  position          smallint not null default 0
);

create index recommendation_items_rec_idx on public.recommendation_items (recommendation_id, position);

create table public.application_calendar (
  id                uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null references public.recommendations (id) on delete cascade,
  item_id           uuid references public.recommendation_items (id) on delete set null,
  due_on            date not null,
  activity          text not null check (length(activity) between 1 and 500),
  done_at           timestamptz,
  reminded_at       timestamptz
);

create index application_calendar_rec_idx on public.application_calendar (recommendation_id, due_on);

create table public.recommendation_reviews (
  id                bigint generated always as identity primary key,
  recommendation_id uuid not null references public.recommendations (id) on delete cascade,
  action            text not null check (action in ('generated', 'edited', 'approved', 'rejected', 'reopened')),
  note              text,
  -- For edits: what changed, {field: {from, to}}
  changes           jsonb,
  reviewer_id       uuid references auth.users (id) default auth.uid(),
  created_at        timestamptz not null default now()
);

create index recommendation_reviews_rec_idx on public.recommendation_reviews (recommendation_id, created_at);

create or replace function public.recommendations_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deciding boolean := coalesce(current_setting('hyalotech.rec_decision', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.rec_code := 'HF-R-' || lpad(nextval('public.recommendation_code_seq')::text, 6, '0');
    new.created_by := coalesce(new.created_by, auth.uid());
    new.status := 'in_review';
    new.approved_by := null;
    new.approved_at := null;
    select farmer_id, region_id into strict new.farmer_id, new.region_id from public.farm_plots where id = new.farm_id;
    if not exists (select 1 from public.soil_samples s where s.id = new.sample_id and s.farm_id = new.farm_id
                   and s.status = 'approved' and s.deleted_at is null) then
      raise exception 'Recommendations need approved soil results for this farm' using errcode = '22023';
    end if;
  else
    if new.rec_code <> old.rec_code or new.farm_id <> old.farm_id or new.sample_id <> old.sample_id
       or new.engine is distinct from old.engine or new.ai_draft is distinct from old.ai_draft then
      raise exception 'Generated values cannot be changed' using errcode = '42501';
    end if;
    if not v_deciding and (new.status is distinct from old.status or new.approved_by is distinct from old.approved_by
                           or new.approved_at is distinct from old.approved_at or new.decision_note is distinct from old.decision_note) then
      raise exception 'Use approve or reject to change the status' using errcode = '42501';
    end if;
    if not v_deciding and old.status in ('approved', 'rejected') and new.deleted_at is not distinct from old.deleted_at then
      raise exception 'An approved or rejected recommendation cannot be edited' using errcode = '42501';
    end if;
    if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null
       and not public.has_permission('recommendations', 'delete') then
      raise exception 'Not allowed to archive recommendations' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger recommendations_before_write before insert or update on public.recommendations
  for each row execute function public.recommendations_before_write();
create trigger recommendations_set_updated_at before update on public.recommendations
  for each row execute function public.set_updated_at();

-- Items and calendar can change only while the recommendation is open.
create or replace function public.recommendation_children_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  select status into v_status from public.recommendations
   where id = coalesce(new.recommendation_id, old.recommendation_id);
  if v_status in ('approved', 'rejected') then
    -- Farmers and officers may tick calendar entries done after approval.
    if tg_table_name = 'application_calendar' and tg_op = 'UPDATE'
       and (to_jsonb(new) - 'done_at' - 'reminded_at') = (to_jsonb(old) - 'done_at' - 'reminded_at') then
      return new;
    end if;
    raise exception 'An approved or rejected recommendation cannot be edited' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger recommendation_items_guard before insert or update or delete on public.recommendation_items
  for each row execute function public.recommendation_children_guard();
create trigger application_calendar_guard before insert or update or delete on public.application_calendar
  for each row execute function public.recommendation_children_guard();

-- Row check from the recommendation's own columns, so INSERT ... RETURNING
-- works (a lookup by id cannot see the row being inserted). Farmers ("own")
-- see approved recommendations only.
create or replace function public.recommendation_visible(p_farmer_id uuid, p_status text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select (public.permission_scope('recommendations', p_action) <> 'own' or p_status = 'approved')
       and public.scope_allows_farmer(public.permission_scope('recommendations', p_action), f.id, f.region_id, f.profile_id, f.created_by)
    from public.farmers f where f.id = p_farmer_id
  ), false);
$$;

create or replace function public.can_access_recommendation(p_rec_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.recommendation_visible(r.farmer_id, r.status, p_action)
    from public.recommendations r where r.id = p_rec_id and r.deleted_at is null
  ), false);
$$;

alter table public.recommendations enable row level security;
alter table public.recommendation_items enable row level security;
alter table public.application_calendar enable row level security;
alter table public.recommendation_reviews enable row level security;

create policy recommendations_select on public.recommendations for select to authenticated
  using (
    (deleted_at is null and public.recommendation_visible(farmer_id, status, 'view'))
    or (deleted_at is not null and public.permission_scope('recommendations', 'delete') = 'all')
  );
create policy recommendations_insert on public.recommendations for insert to authenticated
  with check (public.can_access_farm(farm_id, 'view') and public.has_permission('recommendations', 'create'));
create policy recommendations_update on public.recommendations for update to authenticated
  using (public.recommendation_visible(farmer_id, status, 'edit') or public.recommendation_visible(farmer_id, status, 'delete'))
  with check (public.can_access_farm(farm_id, 'view'));

create policy recommendation_items_select on public.recommendation_items for select to authenticated
  using (public.can_access_recommendation(recommendation_id, 'view'));
create policy recommendation_items_write on public.recommendation_items for all to authenticated
  using (public.can_access_recommendation(recommendation_id, 'edit') or public.has_permission('recommendations', 'create'))
  with check (public.can_access_recommendation(recommendation_id, 'edit') or public.has_permission('recommendations', 'create'));

create policy application_calendar_select on public.application_calendar for select to authenticated
  using (public.can_access_recommendation(recommendation_id, 'view'));
create policy application_calendar_write on public.application_calendar for all to authenticated
  using (public.can_access_recommendation(recommendation_id, 'edit') or public.has_permission('recommendations', 'create'))
  with check (public.can_access_recommendation(recommendation_id, 'edit') or public.has_permission('recommendations', 'create'));

-- Reviews are for staff, not for the farmer.
create policy recommendation_reviews_select on public.recommendation_reviews for select to authenticated
  using (public.permission_scope('recommendations', 'edit') is not null
         and public.can_access_recommendation(recommendation_id, 'edit'));
create policy recommendation_reviews_insert on public.recommendation_reviews for insert to authenticated
  with check (action in ('generated', 'edited') and reviewer_id = auth.uid()
              and (public.can_access_recommendation(recommendation_id, 'edit') or public.has_permission('recommendations', 'create')));

-- Approve or reject; or reopen a rejected one for editing.
create or replace function public.decide_recommendation(p_rec_id uuid, p_decision text, p_note text default null)
returns public.recommendations
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.recommendations;
begin
  if p_decision not in ('approved', 'rejected', 'reopened') then
    raise exception 'Unknown decision %', p_decision using errcode = '22023';
  end if;
  select * into r from public.recommendations where id = p_rec_id and deleted_at is null for update;
  if r.id is null then
    raise exception 'Recommendation not found' using errcode = 'P0002';
  end if;
  if not public.can_access_recommendation(r.id, 'approve') or public.permission_scope('recommendations', 'approve') = 'own' then
    raise exception 'Not allowed to approve this recommendation' using errcode = '42501';
  end if;
  if p_decision in ('approved', 'rejected') and r.status not in ('draft', 'in_review') then
    raise exception 'Only an open recommendation can be approved or rejected' using errcode = '22023';
  end if;
  if p_decision = 'reopened' and r.status <> 'rejected' then
    raise exception 'Only a rejected recommendation can be reopened' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and coalesce(trim(p_note), '') = '' then
    raise exception 'Say why the recommendation is rejected' using errcode = '22023';
  end if;
  if p_decision = 'approved' and length(trim(r.explanation)) = 0 then
    raise exception 'Write the explanation for the farmer before approving' using errcode = '22023';
  end if;

  perform set_config('hyalotech.rec_decision', 'on', true);
  update public.recommendations
     set status = case p_decision when 'approved' then 'approved' when 'rejected' then 'rejected' else 'in_review' end,
         decision_note = nullif(trim(coalesce(p_note, '')), ''),
         approved_by = case when p_decision = 'approved' then auth.uid() end,
         approved_at = case when p_decision = 'approved' then now() end
   where id = r.id
  returning * into r;
  perform set_config('hyalotech.rec_decision', 'off', true);

  insert into public.recommendation_reviews (recommendation_id, action, note, reviewer_id)
  values (r.id, p_decision, nullif(trim(coalesce(p_note, '')), ''), auth.uid());
  perform public.audit_decision('recommendations', r.id::text,
    case when p_decision = 'approved' then 'APPROVE' when p_decision = 'rejected' then 'REJECT' else 'UPDATE' end,
    jsonb_build_object('status', r.status, 'note', p_note));
  return r;
end;
$$;

revoke all on function public.decide_recommendation(uuid, text, text) from public, anon;
grant execute on function public.decide_recommendation(uuid, text, text) to authenticated;

-- Saves a generated recommendation with its items and calendar in one
-- transaction. Runs with the caller's rights, so RLS applies to every insert.
-- p: {farm_id, sample_id, crop, area_ha, planting_date, language, engine,
--     ai_status, ai_draft, explanation,
--     items: [{product_id, product_name, stage, day_offset, rate_per_ha, unit,
--              total_quantity, supplies, method, due_on, activity}]}
create or replace function public.create_recommendation(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_item uuid;
  i jsonb;
  n integer := 0;
begin
  insert into public.recommendations (farm_id, sample_id, crop, area_ha, planting_date, language, engine,
                                      ai_status, ai_draft, explanation)
  values ((p ->> 'farm_id')::uuid, (p ->> 'sample_id')::uuid, p ->> 'crop', (p ->> 'area_ha')::numeric,
          (p ->> 'planting_date')::date, coalesce(p ->> 'language', 'sw'), p -> 'engine',
          coalesce(p ->> 'ai_status', 'fallback'), p ->> 'ai_draft', coalesce(p ->> 'explanation', ''))
  returning id into v_id;

  for i in select * from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) loop
    insert into public.recommendation_items (recommendation_id, product_id, product_name, stage, day_offset,
                                             rate_per_ha, unit, total_quantity, supplies, method, position)
    values (v_id, nullif(i ->> 'product_id', '')::uuid, i ->> 'product_name', i ->> 'stage', (i ->> 'day_offset')::integer,
            (i ->> 'rate_per_ha')::numeric, coalesce(i ->> 'unit', 'kg'), (i ->> 'total_quantity')::numeric,
            coalesce(i -> 'supplies', '{}'::jsonb), i ->> 'method', n)
    returning id into v_item;
    insert into public.application_calendar (recommendation_id, item_id, due_on, activity)
    values (v_id, v_item, (i ->> 'due_on')::date, i ->> 'activity');
    n := n + 1;
  end loop;

  insert into public.recommendation_reviews (recommendation_id, action, reviewer_id)
  values (v_id, 'generated', auth.uid());
  return v_id;
end;
$$;

revoke all on function public.create_recommendation(jsonb) from public, anon;
grant execute on function public.create_recommendation(jsonb) to authenticated;

------------------------------------------------------------------------------
-- Private storage: soil-photos/<sample client_uuid>/<file>
------------------------------------------------------------------------------
create or replace function public.can_access_sample_media(p_client_uuid uuid, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
      when p_write then (s.collected_by = auth.uid() and s.status = 'collected')
                        or public.scope_allows_sample(public.permission_scope('soil_samples', 'edit'), s.farmer_id, s.lab_id, s.status, s.collected_by)
      else public.scope_allows_sample(public.permission_scope('soil_samples', 'view'), s.farmer_id, s.lab_id, s.status, s.collected_by)
    end
    from public.soil_samples s where s.client_uuid = p_client_uuid and s.deleted_at is null
  ), false);
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('soil-photos', 'soil-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy soil_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'soil-photos' and public.can_access_sample_media(public.safe_uuid((storage.foldername(name))[1]), false));
create policy soil_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'soil-photos' and public.can_access_sample_media(public.safe_uuid((storage.foldername(name))[1]), true));
create policy soil_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'soil-photos' and public.can_access_sample_media(public.safe_uuid((storage.foldername(name))[1]), true));

------------------------------------------------------------------------------
-- List views
------------------------------------------------------------------------------
create view public.soil_samples_list with (security_invoker = true) as
select
  s.id, s.sample_code, s.client_uuid, s.farm_id, s.farmer_id, s.region_id, s.sampled_on, s.depth_cm,
  s.lat, s.lng, s.photo_path, s.notes, s.status, s.lab_id, s.status_changed_at, s.collected_by,
  s.created_at, s.updated_at, s.deleted_at,
  fp.farm_code, fp.name as farm_name, fp.crop,
  f.farmer_code, f.full_name as farmer_name,
  rg.name as region_name,
  l.name as lab_name,
  coalesce(nullif(p.full_name, ''), p.email::text) as collected_by_name,
  r.id as result_id, r.ph, r.organic_matter_pct, r.nitrogen_pct, r.phosphorus_mgkg, r.potassium_cmolkg,
  r.analysed_on
from public.soil_samples s
join public.farm_plots fp on fp.id = s.farm_id
join public.farmers f on f.id = s.farmer_id
left join public.regions rg on rg.id = s.region_id
left join public.labs l on l.id = s.lab_id
left join public.profiles p on p.id = s.collected_by
left join public.soil_results r on r.sample_id = s.id;

create view public.recommendations_list with (security_invoker = true) as
select
  r.id, r.rec_code, r.farm_id, r.farmer_id, r.sample_id, r.region_id, r.crop, r.area_ha, r.planting_date,
  r.language, r.ai_status, r.status, r.decision_note, r.approved_by, r.approved_at,
  r.created_at, r.updated_at, r.created_by, r.deleted_at,
  fp.farm_code, fp.name as farm_name,
  f.farmer_code, f.full_name as farmer_name,
  s.sample_code,
  rg.name as region_name,
  coalesce(nullif(ap.full_name, ''), ap.email::text) as approved_by_name,
  coalesce(nullif(cp.full_name, ''), cp.email::text) as created_by_name,
  (select count(*)::integer from public.recommendation_items i where i.recommendation_id = r.id) as item_count
from public.recommendations r
join public.farm_plots fp on fp.id = r.farm_id
join public.farmers f on f.id = r.farmer_id
join public.soil_samples s on s.id = r.sample_id
left join public.regions rg on rg.id = r.region_id
left join public.profiles ap on ap.id = r.approved_by
left join public.profiles cp on cp.id = r.created_by;

grant select on public.soil_samples_list, public.recommendations_list to authenticated;

------------------------------------------------------------------------------
-- Audit
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['labs', 'lab_members', 'soil_samples', 'soil_results', 'crop_requirements', 'fertilizer_products',
                           'recommendations', 'recommendation_items', 'application_calendar'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;
