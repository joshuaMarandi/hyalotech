-- Phase 5: farm activity log (FR-FIN-01) and application records linked to
-- the approved recommendation (FR-FIN-02).
--
-- An activity belongs to a farm; its farmer is copied from the farm, and
-- visibility follows the farmer, like farms and samples. Logging a
-- fertilizer or foliar application against a calendar task of the farm's
-- approved plan ticks that task as done.

create table public.farm_activities (
  id                 uuid primary key default gen_random_uuid(),
  -- Set by the Android app for records created offline (idempotency key).
  client_uuid        uuid unique,
  farm_id            uuid not null references public.farm_plots (id),
  farmer_id          uuid not null references public.farmers (id),
  activity_type      text not null check (activity_type in (
                       'land_preparation', 'planting', 'weeding', 'fertilizer', 'foliar',
                       'spraying', 'irrigation', 'harvesting', 'other')),
  done_on            date not null,
  crop               text references public.crops (code),
  recommendation_id  uuid references public.recommendations (id) on delete set null,
  calendar_entry_id  uuid references public.application_calendar (id) on delete set null,
  product            text check (product is null or length(product) <= 200),
  quantity           numeric(12, 3) check (quantity is null or quantity >= 0),
  unit               text check (unit is null or unit in ('kg', 'g', 'l', 'ml', 'bags', 'other')),
  area_ha            numeric(10, 4) check (area_ha is null or area_ha > 0),
  labour_days        numeric(6, 2) check (labour_days is null or labour_days >= 0),
  notes              text check (notes is null or length(notes) <= 1000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references auth.users (id) default auth.uid(),
  deleted_at         timestamptz,
  check (quantity is null or unit is not null),
  check (calendar_entry_id is null or recommendation_id is not null)
);

create index farm_activities_farm_idx on public.farm_activities (farm_id, done_on desc);
create index farm_activities_farmer_idx on public.farm_activities (farmer_id);
create index farm_activities_done_idx on public.farm_activities (done_on desc);

create trigger farm_activities_set_updated_at before update on public.farm_activities
  for each row execute function public.set_updated_at();

-- Copies the farmer from the farm, keeps links consistent, and refuses dates
-- in the future (one day of slack for time zones).
create or replace function public.farm_activity_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farmer uuid;
  v_rec public.recommendations;
begin
  select farmer_id into v_farmer from public.farm_plots where id = new.farm_id and deleted_at is null;
  if v_farmer is null then
    raise exception 'Farm not found' using errcode = 'P0002';
  end if;
  new.farmer_id := v_farmer;

  if new.done_on > current_date + 1 then
    raise exception 'The activity date cannot be in the future' using errcode = '22023';
  end if;

  if new.recommendation_id is not null then
    select * into v_rec from public.recommendations where id = new.recommendation_id;
    if v_rec.id is null or v_rec.farm_id <> new.farm_id then
      raise exception 'The recommendation is not for this farm' using errcode = '22023';
    end if;
    if new.crop is null then
      new.crop := v_rec.crop;
    end if;
  end if;

  if new.calendar_entry_id is not null and not exists (
    select 1 from public.application_calendar c
    where c.id = new.calendar_entry_id and c.recommendation_id = new.recommendation_id
  ) then
    raise exception 'The calendar task is not part of this recommendation' using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger farm_activities_prepare before insert or update on public.farm_activities
  for each row execute function public.farm_activity_prepare();

-- An application logged against a calendar task marks the task done. The
-- person logging it may not be allowed to view the plan itself (a field
-- officer), so this does what set_calendar_done does, as definer.
create or replace function public.farm_activity_tick_calendar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev text := current_setting('hyalotech.rec_decision', true);
begin
  if new.deleted_at is null
     and new.calendar_entry_id is not null
     and (tg_op = 'INSERT' or new.calendar_entry_id is distinct from old.calendar_entry_id)
     and exists (
       select 1 from public.application_calendar c
       join public.recommendations r on r.id = c.recommendation_id
       where c.id = new.calendar_entry_id and c.done_at is null and r.status = 'approved'
     ) then
    update public.application_calendar
       set done_at = least(new.done_on::timestamptz + interval '12 hours', now())
     where id = new.calendar_entry_id;
    -- Touch the plan so the phones pull it again.
    perform set_config('hyalotech.rec_decision', 'on', true);
    update public.recommendations set updated_at = now() where id = new.recommendation_id;
    perform set_config('hyalotech.rec_decision', coalesce(v_prev, ''), true);
  end if;
  return null;
end;
$$;

create trigger farm_activities_tick_calendar after insert or update on public.farm_activities
  for each row execute function public.farm_activity_tick_calendar();

create table public.farm_activity_photos (
  id           uuid primary key default gen_random_uuid(),
  activity_id  uuid not null references public.farm_activities (id) on delete cascade,
  storage_path text not null unique,
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid()
);

create index farm_activity_photos_activity_idx on public.farm_activity_photos (activity_id);

create or replace function public.can_access_activity(p_activity_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_access_farmer(a.farmer_id, p_action, 'farm_activities')
    from public.farm_activities a where a.id = p_activity_id and a.deleted_at is null
  ), false);
$$;

alter table public.farm_activities enable row level security;
alter table public.farm_activity_photos enable row level security;

create policy farm_activities_select on public.farm_activities for select to authenticated
  using (
    (deleted_at is null and public.can_access_farmer(farmer_id, 'view', 'farm_activities'))
    or (deleted_at is not null and public.permission_scope('farm_activities', 'delete') = 'all')
  );
create policy farm_activities_insert on public.farm_activities for insert to authenticated
  with check (
    public.can_access_farm(farm_id, 'view')
    and public.can_access_farmer((select fp.farmer_id from public.farm_plots fp where fp.id = farm_id), 'create', 'farm_activities')
  );
create policy farm_activities_update on public.farm_activities for update to authenticated
  using (public.can_access_farmer(farmer_id, 'edit', 'farm_activities')
         or public.can_access_farmer(farmer_id, 'delete', 'farm_activities'))
  with check (public.can_access_farmer(farmer_id, 'edit', 'farm_activities')
              or public.can_access_farmer(farmer_id, 'delete', 'farm_activities'));

create policy farm_activity_photos_select on public.farm_activity_photos for select to authenticated
  using (public.can_access_activity(activity_id, 'view'));
create policy farm_activity_photos_insert on public.farm_activity_photos for insert to authenticated
  with check (public.can_access_activity(activity_id, 'edit') or public.can_access_activity(activity_id, 'create'));
create policy farm_activity_photos_delete on public.farm_activity_photos for delete to authenticated
  using (public.can_access_activity(activity_id, 'edit'));

grant select, insert, update on public.farm_activities to authenticated;
grant select, insert, delete on public.farm_activity_photos to authenticated;

-- Private storage: activity-photos/<activity_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('activity-photos', 'activity-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy activity_photos_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'activity-photos'
         and public.can_access_activity(public.safe_uuid((storage.foldername(name))[1]), 'view'));
create policy activity_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'activity-photos'
              and (public.can_access_activity(public.safe_uuid((storage.foldername(name))[1]), 'edit')
                   or public.can_access_activity(public.safe_uuid((storage.foldername(name))[1]), 'create')));
create policy activity_photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'activity-photos'
         and public.can_access_activity(public.safe_uuid((storage.foldername(name))[1]), 'edit'));

do $$
declare t text;
begin
  foreach t in array array['farm_activities', 'farm_activity_photos'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;

-- List view for the web screen and exports. security_invoker keeps RLS.
create view public.farm_activities_list with (security_invoker = true) as
select
  a.id, a.client_uuid, a.farm_id, a.farmer_id, a.activity_type, a.done_on, a.crop,
  a.recommendation_id, a.calendar_entry_id, a.product, a.quantity, a.unit, a.area_ha,
  a.labour_days, a.notes, a.created_at, a.updated_at, a.created_by, a.deleted_at,
  fp.farm_code, fp.name as farm_name,
  f.farmer_code, f.full_name as farmer_name, f.region_id,
  r.name as region_name,
  c.name_en as crop_name_en, c.name_sw as crop_name_sw,
  rec.rec_code,
  cal.activity as calendar_activity, cal.due_on as calendar_due_on,
  (select count(*)::integer from public.farm_activity_photos ph where ph.activity_id = a.id) as photo_count
from public.farm_activities a
join public.farm_plots fp on fp.id = a.farm_id
join public.farmers f on f.id = a.farmer_id
left join public.regions r on r.id = f.region_id
left join public.crops c on c.code = a.crop
left join public.recommendations rec on rec.id = a.recommendation_id
left join public.application_calendar cal on cal.id = a.calendar_entry_id;

grant select on public.farm_activities_list to authenticated;
