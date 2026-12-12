-- Phase 5: irrigation schedules (FR-FIN-03) and the service provider view.
--
-- A schedule says how a farm is watered and how often. It may be given to a
-- service provider (a user with the Service Provider role), who then sees it
-- and records each watering. Visibility otherwise follows the farmer, like
-- farms and activities.

create table public.irrigation_schedules (
  id                uuid primary key default gen_random_uuid(),
  client_uuid       uuid unique,
  farm_id           uuid not null references public.farm_plots (id),
  farmer_id         uuid not null references public.farmers (id),
  provider_id       uuid references public.profiles (id),
  method            text not null check (method in ('drip', 'sprinkler', 'furrow', 'flood', 'hose', 'bucket', 'other')),
  water_source      text check (water_source is null or water_source in (
                      'borehole', 'well', 'river', 'dam', 'rainwater', 'piped', 'other')),
  starts_on         date not null,
  ends_on           date,
  every_days        smallint not null check (every_days between 1 and 60),
  duration_minutes  integer check (duration_minutes is null or duration_minutes between 1 and 1440),
  volume_litres     numeric(12, 1) check (volume_litres is null or volume_litres > 0),
  status            text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  last_done_on      date,
  -- The next watering: the start, then every_days after the last one.
  next_due_on       date generated always as (
                      case when last_done_on is null then starts_on else last_done_on + every_days end) stored,
  notes             text check (notes is null or length(notes) <= 1000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references auth.users (id) default auth.uid(),
  deleted_at        timestamptz,
  check (ends_on is null or ends_on >= starts_on)
);

create index irrigation_schedules_farm_idx on public.irrigation_schedules (farm_id);
create index irrigation_schedules_farmer_idx on public.irrigation_schedules (farmer_id);
create index irrigation_schedules_provider_idx on public.irrigation_schedules (provider_id) where deleted_at is null;
create index irrigation_schedules_due_idx on public.irrigation_schedules (next_due_on) where deleted_at is null and status = 'active';

create trigger irrigation_schedules_set_updated_at before update on public.irrigation_schedules
  for each row execute function public.set_updated_at();

-- Each watering that was done.
create table public.irrigation_runs (
  id                uuid primary key default gen_random_uuid(),
  client_uuid       uuid unique,
  schedule_id       uuid not null references public.irrigation_schedules (id) on delete cascade,
  done_on           date not null,
  duration_minutes  integer check (duration_minutes is null or duration_minutes between 1 and 1440),
  volume_litres     numeric(12, 1) check (volume_litres is null or volume_litres > 0),
  notes             text check (notes is null or length(notes) <= 500),
  created_at        timestamptz not null default now(),
  created_by        uuid references auth.users (id) default auth.uid()
);

create index irrigation_runs_schedule_idx on public.irrigation_runs (schedule_id, done_on desc);

-- True when the user is the provider the schedule is given to and the role's
-- scope for the action is "own".
create or replace function public.is_irrigation_provider(p_provider_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_provider_id is not null and p_provider_id = auth.uid()
     and public.permission_scope('irrigation', p_action) in ('own', 'assigned');
$$;

create or replace function public.can_access_irrigation(p_schedule_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_access_farmer(s.farmer_id, p_action, 'irrigation')
        or public.is_irrigation_provider(s.provider_id, p_action)
    from public.irrigation_schedules s where s.id = p_schedule_id and s.deleted_at is null
  ), false);
$$;

-- Copies the farmer from the farm, checks the provider, and limits what a
-- provider who only reaches the schedule as its provider may change.
create or replace function public.irrigation_schedule_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farmer uuid;
begin
  select farmer_id into v_farmer from public.farm_plots where id = new.farm_id and deleted_at is null;
  if v_farmer is null then
    raise exception 'Farm not found' using errcode = 'P0002';
  end if;
  new.farmer_id := v_farmer;

  if new.provider_id is not null and (tg_op = 'INSERT' or new.provider_id is distinct from old.provider_id) and not exists (
    select 1 from public.profiles p join public.roles r on r.id = p.role_id
    where p.id = new.provider_id and r.key = 'service_provider' and p.is_active and p.deleted_at is null
  ) then
    raise exception 'The provider must be an active service provider' using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- A provider may change the status and notes only.
    if auth.uid() is not null
       and not public.can_access_farmer(old.farmer_id, 'edit', 'irrigation')
       and not public.can_access_farmer(old.farmer_id, 'delete', 'irrigation')
       and (new.farm_id, new.provider_id, new.method, new.water_source, new.starts_on, new.ends_on,
            new.every_days, new.duration_minutes, new.volume_litres, new.deleted_at)
           is distinct from
           (old.farm_id, old.provider_id, old.method, old.water_source, old.starts_on, old.ends_on,
            old.every_days, old.duration_minutes, old.volume_litres, old.deleted_at)
       and coalesce(current_setting('hyalotech.irrigation_run', true), '') <> 'on' then
      raise exception 'A service provider can only change the status and notes' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger irrigation_schedules_prepare before insert or update on public.irrigation_schedules
  for each row execute function public.irrigation_schedule_prepare();

-- A recorded watering moves the schedule's last watering forward.
create or replace function public.irrigation_run_applied()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.done_on > current_date + 1 then
    raise exception 'The watering date cannot be in the future' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger irrigation_runs_check before insert or update on public.irrigation_runs
  for each row execute function public.irrigation_run_applied();

create or replace function public.irrigation_run_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_schedule uuid := coalesce(new.schedule_id, old.schedule_id);
begin
  perform set_config('hyalotech.irrigation_run', 'on', true);
  update public.irrigation_schedules
     set last_done_on = (select max(done_on) from public.irrigation_runs where schedule_id = v_schedule)
   where id = v_schedule;
  perform set_config('hyalotech.irrigation_run', '', true);
  return null;
end;
$$;

create trigger irrigation_runs_sync after insert or update or delete on public.irrigation_runs
  for each row execute function public.irrigation_run_sync();

alter table public.irrigation_schedules enable row level security;
alter table public.irrigation_runs enable row level security;

create policy irrigation_schedules_select on public.irrigation_schedules for select to authenticated
  using (
    (deleted_at is null and (public.can_access_farmer(farmer_id, 'view', 'irrigation')
                             or public.is_irrigation_provider(provider_id, 'view')))
    or (deleted_at is not null and public.permission_scope('irrigation', 'delete') = 'all')
  );
create policy irrigation_schedules_insert on public.irrigation_schedules for insert to authenticated
  with check (
    public.can_access_farm(farm_id, 'view')
    and public.can_access_farmer((select fp.farmer_id from public.farm_plots fp where fp.id = farm_id), 'create', 'irrigation')
  );
create policy irrigation_schedules_update on public.irrigation_schedules for update to authenticated
  using (public.can_access_farmer(farmer_id, 'edit', 'irrigation')
         or public.can_access_farmer(farmer_id, 'delete', 'irrigation')
         or public.is_irrigation_provider(provider_id, 'edit'))
  with check (public.can_access_farmer(farmer_id, 'edit', 'irrigation')
              or public.can_access_farmer(farmer_id, 'delete', 'irrigation')
              or public.is_irrigation_provider(provider_id, 'edit'));

create policy irrigation_runs_select on public.irrigation_runs for select to authenticated
  using (public.can_access_irrigation(schedule_id, 'view'));
create policy irrigation_runs_insert on public.irrigation_runs for insert to authenticated
  with check (public.can_access_irrigation(schedule_id, 'edit') or public.can_access_irrigation(schedule_id, 'create'));
create policy irrigation_runs_delete on public.irrigation_runs for delete to authenticated
  using (public.can_access_irrigation(schedule_id, 'edit') and (created_by = auth.uid() or public.permission_scope('irrigation', 'edit') = 'all'));

grant select, insert, update on public.irrigation_schedules to authenticated;
grant select, insert, delete on public.irrigation_runs to authenticated;

do $$
declare t text;
begin
  foreach t in array array['irrigation_schedules', 'irrigation_runs'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;

-- Service providers to pick from when giving a schedule to one.
create or replace function public.irrigation_providers()
returns table (id uuid, full_name text, phone text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.phone
  from public.profiles p join public.roles r on r.id = p.role_id
  where r.key = 'service_provider' and p.is_active and p.deleted_at is null
    and (public.has_permission('irrigation', 'create') or public.has_permission('irrigation', 'edit'))
  order by p.full_name;
$$;

grant execute on function public.irrigation_providers() to authenticated;

-- List view. A provider reaches schedules without being allowed to read the
-- farmer or farm tables, so the view runs as its owner and repeats the
-- select policy itself.
create view public.irrigation_schedules_list as
select
  s.id, s.client_uuid, s.farm_id, s.farmer_id, s.provider_id, s.method, s.water_source,
  s.starts_on, s.ends_on, s.every_days, s.duration_minutes, s.volume_litres, s.status,
  s.last_done_on, s.next_due_on, s.notes, s.created_at, s.updated_at, s.created_by, s.deleted_at,
  fp.farm_code, fp.name as farm_name, fp.crop, fp.size_ha, fp.lat, fp.lng,
  f.farmer_code, f.full_name as farmer_name, f.phone as farmer_phone, f.region_id,
  r.name as region_name, v.name as village_name,
  p.full_name as provider_name,
  case
    when s.status <> 'active' then null
    when s.ends_on is not null and s.next_due_on > s.ends_on then null
    when s.next_due_on < current_date then 'overdue'
    when s.next_due_on = current_date then 'today'
    else 'upcoming'
  end as due_state,
  (select count(*)::integer from public.irrigation_runs ir where ir.schedule_id = s.id) as run_count
from public.irrigation_schedules s
join public.farm_plots fp on fp.id = s.farm_id
join public.farmers f on f.id = s.farmer_id
left join public.regions r on r.id = f.region_id
left join public.villages v on v.id = coalesce(fp.village_id, f.village_id)
left join public.profiles p on p.id = s.provider_id
where (s.deleted_at is null and (public.can_access_farmer(s.farmer_id, 'view', 'irrigation')
                                 or public.is_irrigation_provider(s.provider_id, 'view')))
   or (s.deleted_at is not null and public.permission_scope('irrigation', 'delete') = 'all');

revoke all on public.irrigation_schedules_list from anon;
grant select on public.irrigation_schedules_list to authenticated;
