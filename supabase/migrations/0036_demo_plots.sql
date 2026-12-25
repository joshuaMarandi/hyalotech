-- Part 9: Demo Plots
-- Sample plots owned and managed by the company, including plots hosted by a
-- farmer or a partner institution. Follows the Demonstration Plot Form,
-- sections A to M and its document checklist.
--
-- Workflow: Field Officer registers (draft) > submits > Agronomist approves or
-- returns it to draft with comments > field records (only after approval) >
-- Field Officer submits results > Agronomist approves (closed) or returns.
-- Status: draft, approved, established, in_progress, harvested, closed.
-- Demo plot money is kept apart from farmer profit and loss.

insert into public.permissions (module, action)
select 'demo_plots', a from unnest(array['view', 'create', 'edit', 'delete', 'approve', 'export']) a
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
select r.id, pm.id, g.scope, r.key not in ('super_admin', 'admin')
from (values
  ('admin', 'view', 'all'), ('admin', 'create', 'all'), ('admin', 'edit', 'all'), ('admin', 'delete', 'all'),
  ('admin', 'approve', 'all'), ('admin', 'export', 'all'),
  ('agronomist', 'view', 'all'), ('agronomist', 'create', 'all'), ('agronomist', 'edit', 'all'),
  ('agronomist', 'approve', 'all'), ('agronomist', 'export', 'all'),
  ('field_officer', 'view', 'assigned'), ('field_officer', 'create', 'assigned'), ('field_officer', 'edit', 'assigned'),
  ('field_officer', 'export', 'assigned'),
  ('management_viewer', 'view', 'all'), ('management_viewer', 'export', 'all')
) g(role_key, action, scope)
join public.roles r on r.key = g.role_key
join public.permissions pm on pm.module = 'demo_plots' and pm.submodule = '' and pm.action = g.action
on conflict (role_id, permission_id) do update set scope = excluded.scope;

insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
select r.id, pm.id, null, true
from public.roles r cross join public.permissions pm
where r.key not in ('super_admin', 'admin') and pm.module = 'demo_plots'
on conflict (role_id, permission_id) do nothing;

------------------------------------------------------------------------------
-- A. Registration, A1 demonstration details, B review, C baseline (site),
-- E planting, L results, M final review: one row per demo plot
------------------------------------------------------------------------------
create sequence public.demo_plot_code_seq;

create table public.demo_plots (
  id                    uuid primary key default gen_random_uuid(),
  plot_code             text not null unique,
  status                text not null default 'draft'
                          check (status in ('draft', 'approved', 'established', 'in_progress', 'harvested', 'closed')),
  -- A. Registration
  name                  text not null check (length(trim(name)) between 1 and 120),
  objective             text check (objective is null or length(objective) <= 1000),
  season                text check (season is null or length(season) <= 40),
  crop                  text references public.crops (code),
  variety               text check (variety is null or length(variety) <= 80),
  products              text[] not null default '{}' check (products <@ array['hortiplus', 'bio_b', 'other']),
  products_other        text check (products_other is null or length(products_other) <= 200),
  site_owner            text check (site_owner in ('farmer', 'institution', 'company')),
  host_farmer_id        uuid references public.farmers (id),
  host_farmer_name      text check (host_farmer_name is null or length(host_farmer_name) <= 120),
  institution_name      text check (institution_name is null or length(institution_name) <= 160),
  farm_id               uuid references public.farm_plots (id),
  farm_name             text check (farm_name is null or length(farm_name) <= 120),
  region_id             smallint references public.regions (id),
  district_id           smallint references public.districts (id),
  ward                  text check (ward is null or length(ward) <= 80),
  village               text check (village is null or length(village) <= 80),
  lat                   numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng                   numeric(9, 6) check (lng is null or lng between -180 and 180),
  boundary_ref          text check (boundary_ref is null or length(boundary_ref) <= 300),
  area_m2               numeric(12, 2) check (area_m2 is null or area_m2 > 0),
  altitude_m            numeric(7, 1) check (altitude_m is null or altitude_m between -500 and 6000),
  directions            text check (directions is null or length(directions) <= 1000),
  consent_type          text check (consent_type in ('written', 'recorded')),
  consent_photo         boolean not null default false,
  water_source          text check (water_source in ('rainfed', 'irrigated')),
  previous_crop         text check (previous_crop is null or length(previous_crop) <= 80),
  soil_type             text check (soil_type in ('sandy', 'loam', 'clay', 'other')),
  soil_type_other       text check (soil_type_other is null or length(soil_type_other) <= 80),
  officer_id            uuid references public.profiles (id),
  planned_planting_on   date,
  planned_harvest_on    date,
  -- A1. Demonstration details
  target_audience       text[] not null default '{}'
                          check (target_audience <@ array['farmers', 'agro_dealers', 'cooperatives', 'extension_officers', 'partners']),
  expected_visitors     integer check (expected_visitors is null or expected_visitors between 0 and 100000),
  road_distance_m       numeric(9, 1) check (road_distance_m is null or road_distance_m >= 0),
  signboard             boolean,
  signboard_photo       boolean not null default false,
  planned_field_day_on  date,
  partners              text[] not null default '{}' check (partners <@ array['act', 'sido', 'udsm', 'other']),
  partner_other         text check (partner_other is null or length(partner_other) <= 120),
  linked_trial          text check (linked_trial is null or length(linked_trial) <= 160),
  -- C. Baseline (the results come from the linked soil sample)
  soil_sample_id        uuid references public.soil_samples (id),
  baseline_weeds        text check (baseline_weeds is null or length(baseline_weeds) <= 300),
  baseline_slope        text check (baseline_slope is null or length(baseline_slope) <= 120),
  baseline_drainage     text check (baseline_drainage is null or length(baseline_drainage) <= 120),
  baseline_notes        text check (baseline_notes is null or length(baseline_notes) <= 1000),
  -- E. Planting
  planted_on            date,
  seed_source           text check (seed_source is null or length(seed_source) <= 160),
  seed_rate             numeric(10, 3) check (seed_rate is null or seed_rate > 0),
  seed_rate_unit        text check (seed_rate_unit is null or length(seed_rate_unit) <= 30),
  row_spacing_cm        numeric(6, 1) check (row_spacing_cm is null or row_spacing_cm > 0),
  plant_spacing_cm      numeric(6, 1) check (plant_spacing_cm is null or plant_spacing_cm > 0),
  planting_method       text check (planting_method in ('direct_sowing', 'transplanting')),
  seed_treatment        text check (seed_treatment in ('none', 'fungicide', 'product')),
  seed_treatment_product text check (seed_treatment_product is null or length(seed_treatment_product) <= 120),
  germination_check_on  date,
  -- H. Monitoring visits every N days after planting
  visit_interval_days   integer not null default 14 check (visit_interval_days between 1 and 120),
  -- J. Harvest comments
  harvest_farmer_comments  text check (harvest_farmer_comments is null or length(harvest_farmer_comments) <= 1000),
  harvest_officer_comments text check (harvest_officer_comments is null or length(harvest_officer_comments) <= 1000),
  -- L. Results (the figures are calculated)
  farmer_feedback       text check (farmer_feedback is null or length(farmer_feedback) <= 2000),
  conclusion            text check (conclusion is null or length(conclusion) <= 2000),
  recommendation        text check (recommendation is null or length(recommendation) <= 2000),
  results_notes         jsonb not null default '{}'::jsonb check (jsonb_typeof(results_notes) = 'object'),
  -- B and M. Review state (history in demo_plot_reviews)
  submitted_at          timestamptz,
  submitted_by          uuid references auth.users (id),
  approved_at           timestamptz,
  approved_by           uuid references auth.users (id),
  results_submitted_at  timestamptz,
  results_submitted_by  uuid references auth.users (id),
  closed_at             timestamptz,
  closed_by             uuid references auth.users (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid references auth.users (id) default auth.uid(),
  deleted_at            timestamptz,
  check (planned_harvest_on is null or planned_planting_on is null or planned_harvest_on >= planned_planting_on)
);

create index demo_plots_status_idx on public.demo_plots (status);
create index demo_plots_officer_idx on public.demo_plots (officer_id);
create index demo_plots_region_idx on public.demo_plots (region_id);

create trigger demo_plots_set_updated_at before update on public.demo_plots
  for each row execute function public.set_updated_at();
create trigger demo_plots_audit after insert or update or delete on public.demo_plots
  for each row execute function public.audit_row_change();

-- Who may see or change a plot: scope "assigned" means the plot's officer or its creator.
create or replace function public.can_access_demo_plot(p_plot uuid, p_action text default 'view')
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case public.permission_scope('demo_plots', p_action)
      when 'all' then true
      when 'region' then d.region_id is not null and d.region_id = public.current_region_id()
      when 'assigned' then auth.uid() in (d.officer_id, d.created_by)
      when 'own' then auth.uid() in (d.officer_id, d.created_by)
      else false
    end
    from public.demo_plots d
    where d.id = p_plot and d.deleted_at is null
  ), false);
$$;
revoke all on function public.can_access_demo_plot(uuid, text) from public, anon;
grant execute on function public.can_access_demo_plot(uuid, text) to authenticated;

-- Registration fields, locked for officers once the plot is approved.
create or replace function public.demo_plot_registration(p jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', p -> 'name', 'objective', p -> 'objective', 'season', p -> 'season', 'crop', p -> 'crop', 'variety', p -> 'variety',
    'products', p -> 'products', 'products_other', p -> 'products_other', 'site_owner', p -> 'site_owner',
    'host_farmer_id', p -> 'host_farmer_id', 'host_farmer_name', p -> 'host_farmer_name', 'institution_name', p -> 'institution_name',
    'farm_id', p -> 'farm_id', 'farm_name', p -> 'farm_name', 'region_id', p -> 'region_id', 'district_id', p -> 'district_id',
    'ward', p -> 'ward', 'village', p -> 'village', 'lat', p -> 'lat', 'lng', p -> 'lng', 'boundary_ref', p -> 'boundary_ref',
    'area_m2', p -> 'area_m2', 'consent_type', p -> 'consent_type', 'officer_id', p -> 'officer_id',
    'planned_planting_on', p -> 'planned_planting_on', 'planned_harvest_on', p -> 'planned_harvest_on'));
$$;

create or replace function public.demo_plots_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_flag text := coalesce(current_setting('hyalo.demo_status', true), 'off');
begin
  if tg_op = 'INSERT' then
    new.plot_code := 'HDP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.demo_plot_code_seq')::text, 4, '0');
    new.status := 'draft';
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.officer_id := coalesce(new.officer_id, auth.uid());
    new.submitted_at := null; new.submitted_by := null; new.approved_at := null; new.approved_by := null;
    new.results_submitted_at := null; new.results_submitted_by := null; new.closed_at := null; new.closed_by := null;
  else
    if new.plot_code <> old.plot_code then
      raise exception 'The demo plot ID cannot change' using errcode = '42501';
    end if;
    if v_flag <> 'on' and (new.status is distinct from old.status
        or new.submitted_at is distinct from old.submitted_at or new.approved_at is distinct from old.approved_at
        or new.results_submitted_at is distinct from old.results_submitted_at or new.closed_at is distinct from old.closed_at) then
      raise exception 'Use the review actions to change the status' using errcode = '42501';
    end if;
    if old.status = 'closed' and v_flag <> 'on' then
      raise exception 'A closed demo plot cannot be changed' using errcode = '42501';
    end if;
    if old.status <> 'draft' and v_flag <> 'on' and not public.has_permission('demo_plots', 'approve')
       and public.demo_plot_registration(to_jsonb(new)) is distinct from public.demo_plot_registration(to_jsonb(old)) then
      raise exception 'The registration is approved; ask an agronomist to change it' using errcode = '42501';
    end if;
    -- E. Recording the actual planting date establishes the plot.
    if new.planted_on is not null and old.planted_on is null and old.status = 'approved' then
      new.status := 'established';
    end if;
    if new.planted_on is distinct from old.planted_on and old.status = 'draft' then
      raise exception 'No activity can be recorded before the registration is approved' using errcode = '42501';
    end if;
    if new.deleted_at is distinct from old.deleted_at and not public.has_permission('demo_plots', 'delete') then
      raise exception 'Not allowed to archive demo plots' using errcode = '42501';
    end if;
  end if;
  if new.farm_id is not null and new.region_id is null then
    select f.region_id, f.district_id into new.region_id, new.district_id
      from public.farm_plots fp join public.farmers f on f.id = fp.farmer_id where fp.id = new.farm_id;
  end if;
  if new.host_farmer_id is not null and new.host_farmer_name is null then
    select full_name into new.host_farmer_name from public.farmers where id = new.host_farmer_id;
  end if;
  return new;
end;
$$;

create trigger demo_plots_guard before insert or update on public.demo_plots
  for each row execute function public.demo_plots_guard();

alter table public.demo_plots enable row level security;
create policy demo_plots_select on public.demo_plots for select to authenticated
  using (deleted_at is null and (
    public.permission_scope('demo_plots', 'view') = 'all'
    or (public.permission_scope('demo_plots', 'view') = 'region' and region_id = public.current_region_id())
    or (public.permission_scope('demo_plots', 'view') in ('assigned', 'own') and auth.uid() in (officer_id, created_by))));
create policy demo_plots_insert on public.demo_plots for insert to authenticated
  with check (public.has_permission('demo_plots', 'create'));
create policy demo_plots_update on public.demo_plots for update to authenticated
  using (public.can_access_demo_plot(id, 'edit'))
  with check (public.permission_scope('demo_plots', 'edit') = 'all'
    or (public.permission_scope('demo_plots', 'edit') = 'region' and region_id = public.current_region_id())
    or (public.permission_scope('demo_plots', 'edit') in ('assigned', 'own') and auth.uid() in (officer_id, created_by))
    or deleted_at is not null);
grant select, insert, update on public.demo_plots to authenticated;

------------------------------------------------------------------------------
-- A2. Comparison blocks (with C baseline and E germination per block)
------------------------------------------------------------------------------
create table public.demo_plot_blocks (
  id               uuid primary key default gen_random_uuid(),
  plot_id          uuid not null references public.demo_plots (id) on delete cascade,
  code             text not null check (code ~ '^[A-Za-z0-9-]{1,12}$'),
  name             text not null check (length(trim(name)) between 1 and 80),
  kind             text not null check (kind in ('product', 'control')),
  practice         text check (practice is null or length(practice) <= 200),
  rate             numeric(12, 3) check (rate is null or rate >= 0),
  rate_unit        text check (rate_unit is null or length(rate_unit) <= 30),
  boundary_ref     text check (boundary_ref is null or length(boundary_ref) <= 300),
  area_m2          numeric(12, 2) not null check (area_m2 > 0),
  baseline_notes   text check (baseline_notes is null or length(baseline_notes) <= 500),
  germination_pct  numeric(5, 1) check (germination_pct is null or germination_pct between 0 and 100),
  planting_notes   text check (planting_notes is null or length(planting_notes) <= 500),
  sort             smallint not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (plot_id, code)
);
create index demo_plot_blocks_plot_idx on public.demo_plot_blocks (plot_id);
create trigger demo_plot_blocks_set_updated_at before update on public.demo_plot_blocks
  for each row execute function public.set_updated_at();
create trigger demo_plot_blocks_audit after insert or update or delete on public.demo_plot_blocks
  for each row execute function public.audit_row_change();

-- Blocks are part of the registration: fixed for officers once approved; germination is a planting record.
create or replace function public.demo_plot_blocks_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_row public.demo_plot_blocks := case when tg_op = 'DELETE' then old else new end;
begin
  select status into v_status from public.demo_plots where id = v_row.plot_id;
  if v_status = 'closed' then
    raise exception 'A closed demo plot cannot be changed' using errcode = '42501';
  end if;
  if v_status <> 'draft' and not public.has_permission('demo_plots', 'approve') then
    if tg_op <> 'UPDATE' or (to_jsonb(new) - array['baseline_notes', 'germination_pct', 'planting_notes', 'updated_at'])
                          is distinct from (to_jsonb(old) - array['baseline_notes', 'germination_pct', 'planting_notes', 'updated_at']) then
      raise exception 'The blocks are part of the approved registration' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and v_status = 'draft'
     and (new.germination_pct is distinct from old.germination_pct or new.planting_notes is distinct from old.planting_notes) then
    raise exception 'No activity can be recorded before the registration is approved' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger demo_plot_blocks_guard before insert or update or delete on public.demo_plot_blocks
  for each row execute function public.demo_plot_blocks_guard();

------------------------------------------------------------------------------
-- Field records: refused before approval and after closure
------------------------------------------------------------------------------
create or replace function public.demo_plot_activity_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_plot public.demo_plots;
  v_block uuid;
begin
  select * into v_plot from public.demo_plots where id = (v_row ->> 'plot_id')::uuid;
  if v_plot.id is null or v_plot.deleted_at is not null then
    raise exception 'Demo plot not found' using errcode = 'P0002';
  end if;
  if v_plot.status = 'draft' then
    raise exception 'No activity can be recorded before the registration is approved' using errcode = '42501';
  end if;
  if v_plot.status = 'closed' then
    raise exception 'A closed demo plot cannot be changed' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' then
    -- Blocks named on a record must belong to the same plot.
    for v_block in select (x)::uuid from jsonb_array_elements_text(
        coalesce(v_row -> 'block_ids', '[]'::jsonb) || coalesce(jsonb_build_array(v_row -> 'block_id'), '[]'::jsonb)) x
        where x is not null and x <> 'null' loop
      if not exists (select 1 from public.demo_plot_blocks b where b.id = v_block and b.plot_id = v_plot.id) then
        raise exception 'The block does not belong to this demo plot' using errcode = '22023';
      end if;
    end loop;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Moves the plot forward when field work arrives: approved/established > in progress > harvested.
create or replace function public.demo_plot_advance(p_plot uuid, p_to text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order constant text[] := array['draft', 'approved', 'established', 'in_progress', 'harvested', 'closed'];
  v_status text;
begin
  select status into v_status from public.demo_plots where id = p_plot;
  if array_position(v_order, p_to) > array_position(v_order, v_status) and v_status not in ('draft', 'closed') then
    perform set_config('hyalo.demo_status', 'on', true);
    update public.demo_plots set status = p_to where id = p_plot;
    perform set_config('hyalo.demo_status', 'off', true);
  end if;
end;
$$;
revoke all on function public.demo_plot_advance(uuid, text) from public, anon, authenticated;

-- D. Land preparation and G. crop care
create table public.demo_plot_logs (
  id          uuid primary key default gen_random_uuid(),
  plot_id     uuid not null references public.demo_plots (id) on delete cascade,
  kind        text not null check (kind in ('land_preparation', 'crop_care')),
  done_on     date not null,
  activity    text not null check (activity in (
                'clearing', 'ploughing', 'harrowing', 'ridging', 'bed_making', 'liming', 'manure_compost', 'marking_plots',
                'weeding', 'thinning', 'staking', 'pruning', 'irrigation', 'pest_control', 'other')),
  activity_other text check (activity_other is null or length(activity_other) <= 80),
  method      text check (method is null or length(method) <= 120),
  block_ids   uuid[] not null default '{}',
  workers     integer check (workers is null or workers between 0 and 10000),
  hours       numeric(8, 2) check (hours is null or hours >= 0),
  days        numeric(8, 2) check (days is null or days >= 0),
  cost_tzs    numeric(14, 2) check (cost_tzs is null or cost_tzs >= 0),
  notes       text check (notes is null or length(notes) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) default auth.uid(),
  check (kind = 'crop_care' or activity in ('clearing', 'ploughing', 'harrowing', 'ridging', 'bed_making', 'liming', 'manure_compost', 'marking_plots', 'other')),
  check (kind = 'land_preparation' or activity in ('weeding', 'thinning', 'staking', 'pruning', 'irrigation', 'pest_control', 'other'))
);

-- F. Product application calendar and log
create table public.demo_plot_applications (
  id           uuid primary key default gen_random_uuid(),
  plot_id      uuid not null references public.demo_plots (id) on delete cascade,
  block_id     uuid not null references public.demo_plot_blocks (id) on delete cascade,
  product      text not null check (length(trim(product)) between 1 and 120),
  rate         numeric(12, 3) check (rate is null or rate >= 0),
  rate_unit    text check (rate_unit is null or length(rate_unit) <= 30),
  method       text check (method is null or length(method) <= 120),
  dap          integer not null check (dap between 0 and 400),
  done_on      date,
  qty_used     numeric(12, 3) check (qty_used is null or qty_used >= 0),
  qty_unit     text check (qty_unit is null or length(qty_unit) <= 30),
  status       text not null default 'planned' check (status in ('planned', 'done', 'missed', 'rescheduled')),
  weather      text check (weather in ('sunny', 'cloudy', 'rain', 'windy')),
  batch_numbers text check (batch_numbers is null or length(batch_numbers) <= 200),
  applied_by   text check (applied_by is null or length(applied_by) <= 120),
  reason       text check (reason is null or length(reason) <= 500),
  cost_tzs     numeric(14, 2) check (cost_tzs is null or cost_tzs >= 0),
  notes        text check (notes is null or length(notes) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  check (status <> 'done' or done_on is not null),
  check (status not in ('missed', 'rescheduled') or reason is not null)
);

-- H. Monitoring visits (with the visit's GPS position)
create table public.demo_plot_visits (
  id              uuid primary key default gen_random_uuid(),
  plot_id         uuid not null references public.demo_plots (id) on delete cascade,
  visit_no        integer not null,
  visited_at      timestamptz not null,
  growth_stage    text check (growth_stage in ('germination', 'vegetative', 'flowering', 'fruiting', 'maturity')),
  plant_stand     numeric(8, 2) check (plant_stand is null or plant_stand >= 0),
  plant_height_cm numeric(7, 1) check (plant_height_cm is null or plant_height_cm >= 0),
  vigour          smallint check (vigour is null or vigour between 1 and 5),
  pest_pct        numeric(5, 1) check (pest_pct is null or pest_pct between 0 and 100),
  disease_pct     numeric(5, 1) check (disease_pct is null or disease_pct between 0 and 100),
  lat             numeric(9, 6) not null check (lat between -90 and 90),
  lng             numeric(9, 6) not null check (lng between -180 and 180),
  gps_accuracy_m  numeric(7, 1),
  problems        text check (problems is null or length(problems) <= 1000),
  action_agreed   text check (action_agreed is null or length(action_agreed) <= 1000),
  farmer_comments text check (farmer_comments is null or length(farmer_comments) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) default auth.uid(),
  unique (plot_id, visit_no)
);

-- I. Expenses entered directly (costs of other sections are added in demo_plot_costs)
create table public.demo_plot_expenses (
  id          uuid primary key default gen_random_uuid(),
  plot_id     uuid not null references public.demo_plots (id) on delete cascade,
  spent_on    date not null,
  category    text not null check (category in ('seed', 'fertilizer_products', 'labour', 'land_preparation', 'transport', 'tools', 'water_irrigation', 'other')),
  description text not null check (length(trim(description)) between 1 and 300),
  block_id    uuid references public.demo_plot_blocks (id) on delete set null,
  amount_tzs  numeric(14, 2) not null check (amount_tzs > 0),
  receipt_ref text check (receipt_ref is null or length(receipt_ref) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) default auth.uid()
);

-- J. Harvest per block
create table public.demo_plot_harvests (
  id               uuid primary key default gen_random_uuid(),
  plot_id          uuid not null references public.demo_plots (id) on delete cascade,
  block_id         uuid not null references public.demo_plot_blocks (id) on delete cascade,
  harvested_on     date not null,
  area_m2          numeric(12, 2) check (area_m2 is null or area_m2 > 0),
  fresh_kg         numeric(12, 2) not null check (fresh_kg >= 0),
  marketable_kg    numeric(12, 2) check (marketable_kg is null or marketable_kg >= 0),
  moisture_pct     numeric(5, 2) check (moisture_pct is null or moisture_pct between 0 and 100),
  grade            text check (grade is null or length(grade) <= 40),
  price_tzs_per_kg numeric(12, 2) check (price_tzs_per_kg is null or price_tzs_per_kg >= 0),
  notes            text check (notes is null or length(notes) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references auth.users (id) default auth.uid(),
  check (marketable_kg is null or marketable_kg <= fresh_kg)
);

-- K. Field day and farmer training
create table public.demo_plot_field_days (
  id           uuid primary key default gen_random_uuid(),
  plot_id      uuid not null references public.demo_plots (id) on delete cascade,
  held_on      date not null,
  partners     text[] not null default '{}' check (partners <@ array['act', 'sido', 'udsm', 'other']),
  partner_other text check (partner_other is null or length(partner_other) <= 120),
  men          integer not null default 0 check (men >= 0),
  women        integer not null default 0 check (women >= 0),
  youth        integer not null default 0 check (youth >= 0),
  total        integer generated always as (men + women) stored,
  topics       text check (topics is null or length(topics) <= 1000),
  order_buyer  text check (order_buyer is null or length(order_buyer) <= 120),
  order_product text check (order_product is null or length(order_product) <= 120),
  order_qty    text check (order_qty is null or length(order_qty) <= 60),
  order_ref    text check (order_ref is null or length(order_ref) <= 60),
  feedback     text check (feedback is null or length(feedback) <= 1000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid()
);

-- Photos of every section: site (A), signboard, consent, baseline (C), planting (E),
-- application (F), log (D/G), visit (H, one per block), harvest (J), field day (K).
create table public.demo_plot_photos (
  id           uuid primary key default gen_random_uuid(),
  plot_id      uuid not null references public.demo_plots (id) on delete cascade,
  kind         text not null check (kind in ('site', 'signboard', 'consent', 'baseline', 'planting', 'application', 'log', 'visit', 'harvest', 'field_day', 'receipt')),
  block_id     uuid references public.demo_plot_blocks (id) on delete set null,
  record_id    uuid,
  storage_path text not null unique,
  file_name    text check (file_name is null or length(file_name) <= 200),
  mime_type    text,
  lat          numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng          numeric(9, 6) check (lng is null or lng between -180 and 180),
  taken_at     timestamptz,
  caption      text check (caption is null or length(caption) <= 200),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid()
);

do $$
declare
  t text;
begin
  foreach t in array array['demo_plot_logs', 'demo_plot_applications', 'demo_plot_visits', 'demo_plot_expenses',
                           'demo_plot_harvests', 'demo_plot_field_days'] loop
    execute format('create index %1$s_plot_idx on public.%1$s (plot_id)', t);
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s
                      for each row execute function public.set_updated_at()', t);
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                      for each row execute function public.audit_row_change()', t);
    execute format('create trigger %1$s_guard before insert or update or delete on public.%1$s
                      for each row execute function public.demo_plot_activity_guard()', t);
  end loop;
  foreach t in array array['demo_plot_blocks', 'demo_plot_logs', 'demo_plot_applications', 'demo_plot_visits',
                           'demo_plot_expenses', 'demo_plot_harvests', 'demo_plot_field_days', 'demo_plot_photos'] loop
    execute format('alter table public.%1$s enable row level security', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated
                      using (public.can_access_demo_plot(plot_id, ''view''))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated
                      with check (public.can_access_demo_plot(plot_id, ''edit''))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated
                      using (public.can_access_demo_plot(plot_id, ''edit''))
                      with check (public.can_access_demo_plot(plot_id, ''edit''))', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated
                      using (public.can_access_demo_plot(plot_id, ''edit''))', t);
    execute format('grant select, insert, update, delete on public.%1$s to authenticated', t);
  end loop;
end
$$;
create index demo_plot_photos_plot_idx on public.demo_plot_photos (plot_id, kind);

-- Photos may be taken at any stage (site photos belong to the registration), but not once closed.
create or replace function public.demo_plot_photos_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.demo_plot_photos := case when tg_op = 'DELETE' then old else new end;
  v_status text;
begin
  select status into v_status from public.demo_plots where id = v_row.plot_id;
  if v_status = 'closed' then
    raise exception 'A closed demo plot cannot be changed' using errcode = '42501';
  end if;
  if v_status = 'draft' and v_row.kind not in ('site', 'signboard', 'consent') then
    raise exception 'No activity can be recorded before the registration is approved' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and not starts_with(v_row.storage_path, v_row.plot_id::text || '/') then
    raise exception 'The photo must be stored under its demo plot' using errcode = '22023';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger demo_plot_photos_guard before insert or update or delete on public.demo_plot_photos
  for each row execute function public.demo_plot_photos_guard();

-- Visit numbers run per plot; status moves forward as field work arrives.
create or replace function public.demo_plot_records_after()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'demo_plot_harvests' then
    perform public.demo_plot_advance(new.plot_id, 'harvested');
  elsif tg_table_name in ('demo_plot_visits', 'demo_plot_applications') or (tg_table_name = 'demo_plot_logs' and to_jsonb(new) ->> 'kind' = 'crop_care') then
    if (select status from public.demo_plots where id = new.plot_id) = 'established' then
      perform public.demo_plot_advance(new.plot_id, 'in_progress');
    end if;
  end if;
  return null;
end;
$$;
create trigger demo_plot_harvests_after after insert on public.demo_plot_harvests
  for each row execute function public.demo_plot_records_after();
create trigger demo_plot_visits_after after insert on public.demo_plot_visits
  for each row execute function public.demo_plot_records_after();
create trigger demo_plot_applications_after after insert on public.demo_plot_applications
  for each row execute function public.demo_plot_records_after();
create trigger demo_plot_logs_after after insert on public.demo_plot_logs
  for each row execute function public.demo_plot_records_after();

create or replace function public.demo_plot_visits_number()
returns trigger
language plpgsql
as $$
begin
  if new.visit_no is null or new.visit_no < 1 then
    select coalesce(max(visit_no), 0) + 1 into new.visit_no from public.demo_plot_visits where plot_id = new.plot_id;
  end if;
  return new;
end;
$$;
create trigger demo_plot_visits_number before insert on public.demo_plot_visits
  for each row execute function public.demo_plot_visits_number();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('demo-plots', 'demo-plots', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy demo_plots_files_select on storage.objects for select to authenticated
  using (bucket_id = 'demo-plots' and public.can_access_demo_plot(public.safe_uuid((storage.foldername(name))[1]), 'view'));
create policy demo_plots_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'demo-plots' and public.can_access_demo_plot(public.safe_uuid((storage.foldername(name))[1]), 'edit'));
create policy demo_plots_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'demo-plots' and public.can_access_demo_plot(public.safe_uuid((storage.foldername(name))[1]), 'edit'));

------------------------------------------------------------------------------
-- B and M. Reviews: the decisions and their history
------------------------------------------------------------------------------
create table public.demo_plot_reviews (
  id            bigint generated always as identity primary key,
  plot_id       uuid not null references public.demo_plots (id) on delete cascade,
  stage         text not null check (stage in ('registration', 'results')),
  action        text not null check (action in ('submitted', 'approved', 'returned')),
  review_status text check (review_status in ('complete', 'corrections')),
  comments      text check (comments is null or length(comments) <= 2000),
  by_user       uuid references auth.users (id) default auth.uid(),
  by_role       text,
  at            timestamptz not null default now()
);
create index demo_plot_reviews_plot_idx on public.demo_plot_reviews (plot_id, at);
alter table public.demo_plot_reviews enable row level security;
create policy demo_plot_reviews_select on public.demo_plot_reviews for select to authenticated
  using (public.can_access_demo_plot(plot_id, 'view'));
grant select on public.demo_plot_reviews to authenticated;

create or replace function public.demo_plot_photo_count(p_plot uuid, p_kind text, p_with_gps boolean default false)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer from public.demo_plot_photos
   where plot_id = p_plot and kind = p_kind and (not p_with_gps or (lat is not null and lng is not null and taken_at is not null));
$$;

-- Field Officer: send the registration (A, A1, A2) for review.
create or replace function public.submit_demo_registration(p_plot uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.demo_plots;
  v_missing text[] := '{}';
begin
  select * into v from public.demo_plots where id = p_plot and deleted_at is null for update;
  if v.id is null or not public.can_access_demo_plot(p_plot, 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v.status <> 'draft' then
    raise exception 'Only a draft registration can be submitted' using errcode = '22023';
  end if;
  if v.crop is null then v_missing := array_append(v_missing, 'crop'); end if;
  if v.site_owner is null then v_missing := array_append(v_missing, 'site_owner'); end if;
  if v.lat is null or v.lng is null then v_missing := array_append(v_missing, 'gps'); end if;
  if v.area_m2 is null then v_missing := array_append(v_missing, 'area'); end if;
  if v.boundary_ref is null then v_missing := array_append(v_missing, 'boundary'); end if;
  if v.consent_type is null then v_missing := array_append(v_missing, 'consent'); end if;
  if public.demo_plot_photo_count(p_plot, 'site', true) < 4 then v_missing := array_append(v_missing, 'site_photos'); end if;
  if not exists (select 1 from public.demo_plot_blocks where plot_id = p_plot and kind = 'product')
     or not exists (select 1 from public.demo_plot_blocks where plot_id = p_plot and kind = 'control') then
    v_missing := array_append(v_missing, 'blocks');
  end if;
  if cardinality(v_missing) > 0 then
    raise exception 'Registration incomplete: %', array_to_string(v_missing, ', ') using errcode = '22023', hint = array_to_string(v_missing, ',');
  end if;
  perform set_config('hyalo.demo_status', 'on', true);
  update public.demo_plots set submitted_at = now(), submitted_by = auth.uid() where id = p_plot;
  perform set_config('hyalo.demo_status', 'off', true);
  insert into public.demo_plot_reviews (plot_id, stage, action, by_role) values (p_plot, 'registration', 'submitted', public.current_role_key());
  perform public.notify_l(p.id, 'demo_plot', 'Demo plot ' || v.plot_code || ' is waiting for your review',
                          'Shamba la maonyesho ' || v.plot_code || ' linasubiri ukaguzi wako', '/demo-plots/' || p_plot)
     from public.profiles p join public.roles r on r.id = p.role_id
    where r.key = 'agronomist' and p.is_active;
end;
$$;

-- Agronomist: B. approve, or return to draft with comments.
create or replace function public.review_demo_registration(p_plot uuid, p_decision text, p_review_status text, p_comments text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.demo_plots;
begin
  if not public.has_permission('demo_plots', 'approve') then
    raise exception 'Not allowed to review demo plots' using errcode = '42501';
  end if;
  select * into v from public.demo_plots where id = p_plot and deleted_at is null for update;
  if v.id is null or v.status <> 'draft' or v.submitted_at is null then
    raise exception 'This registration is not waiting for review' using errcode = '22023';
  end if;
  if p_decision not in ('approved', 'returned') or p_review_status not in ('complete', 'corrections') then
    raise exception 'Unknown decision' using errcode = '22023';
  end if;
  if p_decision = 'returned' and coalesce(trim(p_comments), '') = '' then
    raise exception 'Say what needs correcting' using errcode = '22023';
  end if;
  perform set_config('hyalo.demo_status', 'on', true);
  if p_decision = 'approved' then
    update public.demo_plots set status = 'approved', approved_at = now(), approved_by = auth.uid() where id = p_plot;
  else
    update public.demo_plots set submitted_at = null, submitted_by = null where id = p_plot;
  end if;
  perform set_config('hyalo.demo_status', 'off', true);
  insert into public.demo_plot_reviews (plot_id, stage, action, review_status, comments, by_role)
  values (p_plot, 'registration', p_decision, p_review_status, nullif(trim(p_comments), ''), public.current_role_key());
  perform public.notify_l(coalesce(v.officer_id, v.created_by), 'demo_plot',
    case when p_decision = 'approved' then 'Demo plot ' || v.plot_code || ' was approved: field records can start'
         else 'Demo plot ' || v.plot_code || ' was returned for correction' end,
    case when p_decision = 'approved' then 'Shamba la maonyesho ' || v.plot_code || ' limeidhinishwa: kumbukumbu za shamba zinaweza kuanza'
         else 'Shamba la maonyesho ' || v.plot_code || ' limerudishwa kwa marekebisho' end,
    '/demo-plots/' || p_plot);
end;
$$;

-- Field Officer: M. submit the results once harvested.
create or replace function public.submit_demo_results(p_plot uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.demo_plots;
begin
  select * into v from public.demo_plots where id = p_plot and deleted_at is null for update;
  if v.id is null or not public.can_access_demo_plot(p_plot, 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v.status <> 'harvested' or v.results_submitted_at is not null then
    raise exception 'Results can be submitted once the plot is harvested' using errcode = '22023';
  end if;
  if coalesce(trim(v.conclusion), '') = '' then
    raise exception 'Registration incomplete: conclusion' using errcode = '22023', hint = 'conclusion';
  end if;
  perform set_config('hyalo.demo_status', 'on', true);
  update public.demo_plots set results_submitted_at = now(), results_submitted_by = auth.uid() where id = p_plot;
  perform set_config('hyalo.demo_status', 'off', true);
  insert into public.demo_plot_reviews (plot_id, stage, action, by_role) values (p_plot, 'results', 'submitted', public.current_role_key());
  perform public.notify_l(p.id, 'demo_plot', 'Results of demo plot ' || v.plot_code || ' are waiting for your review',
                          'Matokeo ya shamba la maonyesho ' || v.plot_code || ' yanasubiri ukaguzi wako', '/demo-plots/' || p_plot)
     from public.profiles p join public.roles r on r.id = p.role_id
    where r.key = 'agronomist' and p.is_active;
end;
$$;

-- Agronomist: M. approve the results (closed) or return them.
create or replace function public.review_demo_results(p_plot uuid, p_decision text, p_comments text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.demo_plots;
begin
  if not public.has_permission('demo_plots', 'approve') then
    raise exception 'Not allowed to review demo plots' using errcode = '42501';
  end if;
  select * into v from public.demo_plots where id = p_plot and deleted_at is null for update;
  if v.id is null or v.status <> 'harvested' or v.results_submitted_at is null then
    raise exception 'These results are not waiting for review' using errcode = '22023';
  end if;
  if p_decision not in ('approved', 'returned') then
    raise exception 'Unknown decision' using errcode = '22023';
  end if;
  if p_decision = 'returned' and coalesce(trim(p_comments), '') = '' then
    raise exception 'Say what needs correcting' using errcode = '22023';
  end if;
  perform set_config('hyalo.demo_status', 'on', true);
  if p_decision = 'approved' then
    update public.demo_plots set status = 'closed', closed_at = now(), closed_by = auth.uid() where id = p_plot;
  else
    update public.demo_plots set results_submitted_at = null, results_submitted_by = null where id = p_plot;
  end if;
  perform set_config('hyalo.demo_status', 'off', true);
  insert into public.demo_plot_reviews (plot_id, stage, action, comments, by_role)
  values (p_plot, 'results', p_decision, nullif(trim(p_comments), ''), public.current_role_key());
  perform public.notify_l(coalesce(v.officer_id, v.created_by), 'demo_plot',
    case when p_decision = 'approved' then 'Demo plot ' || v.plot_code || ' was approved and closed'
         else 'Results of demo plot ' || v.plot_code || ' were returned for correction' end,
    case when p_decision = 'approved' then 'Shamba la maonyesho ' || v.plot_code || ' limeidhinishwa na kufungwa'
         else 'Matokeo ya shamba la maonyesho ' || v.plot_code || ' yamerudishwa kwa marekebisho' end,
    '/demo-plots/' || p_plot);
end;
$$;

revoke all on function public.submit_demo_registration(uuid) from public, anon;
revoke all on function public.review_demo_registration(uuid, text, text, text) from public, anon;
revoke all on function public.submit_demo_results(uuid) from public, anon;
revoke all on function public.review_demo_results(uuid, text, text) from public, anon;
grant execute on function public.submit_demo_registration(uuid) to authenticated;
grant execute on function public.review_demo_registration(uuid, text, text, text) to authenticated;
grant execute on function public.submit_demo_results(uuid) to authenticated;
grant execute on function public.review_demo_results(uuid, text, text) to authenticated;

-- Archive (soft delete) through a function: archived rows are hidden from the list policies.
create or replace function public.archive_demo_plot(p_plot uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_permission('demo_plots', 'delete') or not public.can_access_demo_plot(p_plot, 'view') then
    raise exception 'Not allowed to archive demo plots' using errcode = '42501';
  end if;
  update public.demo_plots set deleted_at = now() where id = p_plot and deleted_at is null;
end;
$$;
revoke all on function public.archive_demo_plot(uuid) from public, anon;
grant execute on function public.archive_demo_plot(uuid) to authenticated;

------------------------------------------------------------------------------
-- I. Every cost once: direct expenses plus the costs of land preparation,
-- crop care and applications. Nothing here reaches farmer profit and loss.
------------------------------------------------------------------------------
create view public.demo_plot_costs with (security_invoker = true) as
select e.plot_id, 'expense'::text as source, e.id as source_id, e.spent_on as on_date, e.category,
       e.description, case when e.block_id is null then '{}'::uuid[] else array[e.block_id] end as block_ids,
       e.amount_tzs, e.receipt_ref
from public.demo_plot_expenses e
union all
select l.plot_id, l.kind, l.id, l.done_on,
       case when l.kind = 'land_preparation' then 'land_preparation' else 'labour' end,
       coalesce(l.activity_other, l.activity) || coalesce(' - ' || l.method, ''), l.block_ids, l.cost_tzs, null
from public.demo_plot_logs l where coalesce(l.cost_tzs, 0) > 0
union all
select a.plot_id, 'application', a.id, coalesce(a.done_on, d.planted_on + a.dap), 'fertilizer_products',
       a.product, array[a.block_id], a.cost_tzs, null
from public.demo_plot_applications a join public.demo_plots d on d.id = a.plot_id
where coalesce(a.cost_tzs, 0) > 0;
grant select on public.demo_plot_costs to authenticated;

-- F. Planned dates follow the actual planting date plus days after planting.
create view public.demo_plot_applications_list with (security_invoker = true) as
select a.*, b.code as block_code, b.kind as block_kind,
       d.planted_on + a.dap as planned_on,
       case when a.status = 'planned' and d.planted_on + a.dap < current_date then true else false end as overdue
from public.demo_plot_applications a
join public.demo_plot_blocks b on b.id = a.block_id
join public.demo_plots d on d.id = a.plot_id;
grant select on public.demo_plot_applications_list to authenticated;

------------------------------------------------------------------------------
-- L. Results per block. Shared costs (no block, or several blocks) are split
-- by block area, so every shilling is counted once. Yield uses marketable kg
-- when recorded, else fresh kg. 1 acre = 4046.856 m2, 1 ha = 10000 m2.
------------------------------------------------------------------------------
create view public.demo_plot_block_results with (security_invoker = true) as
with blocks as (
  select b.*, sum(b.area_m2) over (partition by b.plot_id) as plot_block_area
  from public.demo_plot_blocks b
),
cost_shares as (
  select c.plot_id, c.amount_tzs, b.id as block_id,
         case when cardinality(c.block_ids) = 0 then b.area_m2 / nullif(b.plot_block_area, 0)
              else b.area_m2 / nullif((select sum(x.area_m2) from public.demo_plot_blocks x where x.id = any (c.block_ids)), 0)
         end as share
  from public.demo_plot_costs c
  join blocks b on b.plot_id = c.plot_id and (cardinality(c.block_ids) = 0 or b.id = any (c.block_ids))
),
costs as (select block_id, sum(amount_tzs * share) as cost_tzs from cost_shares group by block_id),
harvests as (
  select block_id,
         sum(coalesce(marketable_kg, fresh_kg)) as yield_kg,
         sum(fresh_kg) as fresh_kg,
         sum(coalesce(marketable_kg, fresh_kg) * coalesce(price_tzs_per_kg, 0)) as revenue_tzs,
         max(area_m2) as harvested_area_m2
  from public.demo_plot_harvests group by block_id
),
per_block as (
  select b.plot_id, b.id as block_id, b.code, b.name, b.kind, b.area_m2, b.sort,
         h.fresh_kg, h.yield_kg, coalesce(h.harvested_area_m2, b.area_m2) as yield_area_m2,
         round(h.yield_kg / (coalesce(h.harvested_area_m2, b.area_m2) / 4046.856), 1) as yield_kg_per_acre,
         round(h.yield_kg / (coalesce(h.harvested_area_m2, b.area_m2) / 10000), 1) as yield_kg_per_ha,
         round(coalesce(c.cost_tzs, 0), 0) as cost_tzs,
         round(coalesce(c.cost_tzs, 0) / (b.area_m2 / 4046.856), 0) as cost_per_acre_tzs,
         round(coalesce(h.revenue_tzs, 0), 0) as revenue_tzs,
         round(coalesce(h.revenue_tzs, 0) - coalesce(c.cost_tzs, 0), 0) as gross_margin_tzs
  from blocks b
  left join harvests h on h.block_id = b.id
  left join costs c on c.block_id = b.id
)
select p.*,
       case when p.kind = 'product' and ctl.yield_ha > 0 and p.yield_kg_per_ha is not null
            then round((p.yield_kg_per_ha - ctl.yield_ha) / ctl.yield_ha * 100, 1) end as yield_change_pct
from per_block p
left join lateral (
  select avg(x.yield_kg_per_ha) as yield_ha from per_block x
  where x.plot_id = p.plot_id and x.kind = 'control' and x.yield_kg_per_ha is not null
) ctl on true;
grant select on public.demo_plot_block_results to authenticated;

------------------------------------------------------------------------------
-- List view and the document checklist
------------------------------------------------------------------------------
create view public.demo_plots_list with (security_invoker = true) as
select d.*,
       c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       r.name as region_name, di.name as district_name,
       coalesce(nullif(o.full_name, ''), o.email::text) as officer_name,
       ss.sample_code as soil_sample_code,
       round(d.area_m2 / 4046.856, 2) as area_acres,
       round(d.area_m2 / 10000, 4) as area_ha,
       (select count(*)::integer from public.demo_plot_blocks b where b.plot_id = d.id) as block_count,
       (select count(*)::integer from public.demo_plot_visits v where v.plot_id = d.id) as visit_count,
       (select max(v.visited_at)::date from public.demo_plot_visits v where v.plot_id = d.id) as last_visit_on,
       case when d.planted_on is not null and d.status in ('established', 'in_progress')
            then greatest(coalesce((select max(v.visited_at)::date from public.demo_plot_visits v where v.plot_id = d.id), d.planted_on),
                          d.planted_on) + d.visit_interval_days end as next_visit_due,
       (select coalesce(sum(x.amount_tzs), 0) from public.demo_plot_costs x where x.plot_id = d.id) as total_cost_tzs,
       (d.status = 'draft' and d.submitted_at is not null) as awaiting_registration_review,
       (d.status = 'harvested' and d.results_submitted_at is not null) as awaiting_results_review
from public.demo_plots d
left join public.crops c on c.code = d.crop
left join public.regions r on r.id = d.region_id
left join public.districts di on di.id = d.district_id
left join public.profiles o on o.id = d.officer_id
left join public.soil_samples ss on ss.id = d.soil_sample_id;
grant select on public.demo_plots_list to authenticated;

-- The form's document checklist, worked out from the records.
create or replace function public.demo_plot_checklist(p_plot uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'registration', d.area_m2 is not null and d.boundary_ref is not null and d.lat is not null and d.crop is not null,
    'consent_photos', d.consent_type is not null and public.demo_plot_photo_count(d.id, 'site', true) >= 4,
    'approved_first', d.approved_at is not null,
    'blocks', exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id and b.kind = 'product')
              and exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id and b.kind = 'control'),
    'baseline', d.soil_sample_id is not null and public.demo_plot_photo_count(d.id, 'baseline') >= 1,
    'land_planting', exists (select 1 from public.demo_plot_logs l where l.plot_id = d.id and l.kind = 'land_preparation') and d.planted_on is not null,
    'care_monitoring', exists (select 1 from public.demo_plot_applications a where a.plot_id = d.id)
                       and exists (select 1 from public.demo_plot_visits v where v.plot_id = d.id),
    'expenses', exists (select 1 from public.demo_plot_costs c where c.plot_id = d.id),
    'harvest', not exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id
                            and not exists (select 1 from public.demo_plot_harvests h where h.block_id = b.id))
               and exists (select 1 from public.demo_plot_blocks b where b.plot_id = d.id)
               and public.demo_plot_photo_count(d.id, 'harvest') >= 1,
    'field_day', exists (select 1 from public.demo_plot_field_days f where f.plot_id = d.id),
    'final_review', d.status = 'closed',
    'visit_photos_missing', (
      select count(*)::integer from public.demo_plot_visits v cross join public.demo_plot_blocks b
       where v.plot_id = d.id and b.plot_id = d.id
         and not exists (select 1 from public.demo_plot_photos ph where ph.plot_id = d.id and ph.kind = 'visit'
                         and ph.record_id = v.id and ph.block_id = b.id)))
  from public.demo_plots d where d.id = p_plot;
$$;
grant execute on function public.demo_plot_checklist(uuid) to authenticated;

------------------------------------------------------------------------------
-- Sidebar badge: demo plots waiting for the agronomist
------------------------------------------------------------------------------
create or replace function public.shell_summary()
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v jsonb := '{}'::jsonb;
begin
  -- Minutes without activity before sign-out; 0 or missing means off.
  v := v || jsonb_build_object('idle_minutes',
    coalesce((select (value ->> 'minutes')::integer from public.app_settings where key = 'security.idle_timeout'), 0));
  v := v || jsonb_build_object('unread_notifications',
    (select count(*) from public.notifications where user_id = auth.uid() and read_at is null));

  if public.has_permission('soil_samples', 'approve') then
    v := v || jsonb_build_object('results_to_approve',
      (select count(*) from public.soil_samples where status = 'verified' and deleted_at is null));
  end if;
  if public.has_permission('recommendations', 'approve') then
    v := v || jsonb_build_object('recommendations_to_review',
      (select count(*) from public.recommendations where status = 'in_review'));
  end if;
  if public.has_permission('survey_responses', 'approve') then
    v := v || jsonb_build_object('responses_to_review',
      (select count(*) from public.survey_responses where validation_status = 'pending'));
  end if;
  if public.has_permission('pest_scans', 'approve') then
    v := v || jsonb_build_object('scans_to_review',
      (select count(*) from public.pest_scans where status = 'needs_review'));
  end if;
  if public.has_permission('demo_plots', 'approve') then
    v := v || jsonb_build_object('demo_plots_to_review',
      (select count(*) from public.demo_plots where deleted_at is null
         and ((status = 'draft' and submitted_at is not null) or (status = 'harvested' and results_submitted_at is not null))));
  end if;
  return v;
end;
$$;
