-- 0013 Crop protection and the AI call log: pest and disease library,
-- registered pesticides, pest scans with agronomist review, the AI call log
-- and the pest-scans bucket.
--
-- AI results on a scan (candidates, confidence) are written only by the
-- server (service role) after it calls the vision provider; users cannot set
-- them. Scans below the confidence threshold go to an agronomist, who
-- confirms or corrects the diagnosis through review_pest_scan().

------------------------------------------------------------------------------
-- Pest, disease and deficiency library
------------------------------------------------------------------------------
create table public.pest_library (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[a-z0-9_]{2,60}$'),
  kind           text not null check (kind in ('pest', 'disease', 'deficiency')),
  name_en        text not null check (length(trim(name_en)) between 2 and 120),
  name_sw        text not null check (length(trim(name_sw)) between 2 and 120),
  scientific_name text check (scientific_name is null or length(scientific_name) <= 120),
  crops          text[] not null default '{}',
  symptoms_en    text not null default '' check (length(symptoms_en) <= 2000),
  symptoms_sw    text not null default '' check (length(symptoms_sw) <= 2000),
  prevention_en  text not null default '' check (length(prevention_en) <= 2000),
  prevention_sw  text not null default '' check (length(prevention_sw) <= 2000),
  -- Cultural and biological control; chemical options come from pesticides.
  control_en     text not null default '' check (length(control_en) <= 2000),
  control_sw     text not null default '' check (length(control_sw) <= 2000),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid references auth.users (id) default auth.uid()
);

create index pest_library_crops_idx on public.pest_library using gin (crops);
create trigger pest_library_set_updated_at before update on public.pest_library
  for each row execute function public.set_updated_at();

alter table public.pest_library enable row level security;
create policy pest_library_select on public.pest_library for select to authenticated using (true);
create policy pest_library_insert on public.pest_library for insert to authenticated
  with check (public.has_permission('pest_library', 'create'));
create policy pest_library_update on public.pest_library for update to authenticated
  using (public.has_permission('pest_library', 'edit')) with check (public.has_permission('pest_library', 'edit'));
create policy pest_library_delete on public.pest_library for delete to authenticated
  using (public.has_permission('pest_library', 'delete'));

------------------------------------------------------------------------------
-- Registered pesticides and what they control
------------------------------------------------------------------------------
create table public.pesticides (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique check (length(trim(name)) between 2 and 120),
  active_ingredient text not null check (length(trim(active_ingredient)) between 2 and 200),
  formulation       text check (formulation is null or length(formulation) <= 40),
  -- Tanzania Plant Health and Pesticides Authority registration number.
  registration_no   text check (registration_no is null or length(registration_no) <= 60),
  rate              text check (rate is null or length(rate) <= 120),
  phi_days          smallint check (phi_days is null or phi_days between 0 and 365),
  rei_hours         smallint check (rei_hours is null or rei_hours between 0 and 720),
  who_class         text check (who_class in ('Ia', 'Ib', 'II', 'III', 'U')),
  is_active         boolean not null default true,
  notes             text check (notes is null or length(notes) <= 1000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references auth.users (id) default auth.uid()
);

create trigger pesticides_set_updated_at before update on public.pesticides
  for each row execute function public.set_updated_at();

create table public.pesticide_targets (
  pesticide_id uuid not null references public.pesticides (id) on delete cascade,
  library_id   uuid not null references public.pest_library (id) on delete cascade,
  primary key (pesticide_id, library_id)
);

create index pesticide_targets_library_idx on public.pesticide_targets (library_id);

alter table public.pesticides enable row level security;
alter table public.pesticide_targets enable row level security;
create policy pesticides_select on public.pesticides for select to authenticated using (true);
create policy pesticides_insert on public.pesticides for insert to authenticated
  with check (public.has_permission('pesticides', 'create'));
create policy pesticides_update on public.pesticides for update to authenticated
  using (public.has_permission('pesticides', 'edit')) with check (public.has_permission('pesticides', 'edit'));
create policy pesticides_delete on public.pesticides for delete to authenticated
  using (public.has_permission('pesticides', 'delete'));
create policy pesticide_targets_select on public.pesticide_targets for select to authenticated using (true);
create policy pesticide_targets_write on public.pesticide_targets for all to authenticated
  using (public.has_permission('pesticides', 'edit')) with check (public.has_permission('pesticides', 'edit'));

------------------------------------------------------------------------------
-- Pest scans
------------------------------------------------------------------------------
create sequence public.scan_code_seq;

create table public.pest_scans (
  id               uuid primary key default gen_random_uuid(),
  scan_code        text not null unique,
  client_uuid      uuid not null unique default gen_random_uuid(),
  farmer_id        uuid not null references public.farmers (id),
  farm_id          uuid references public.farm_plots (id),
  region_id        smallint references public.regions (id),
  crop             text references public.crops (code),
  photo_path       text,
  lat              numeric(9, 6) check (lat between -12.5 and -0.5),
  lng              numeric(9, 6) check (lng between 29 and 41),
  notes            text check (notes is null or length(notes) <= 1000),
  -- Set by the server: [{code, confidence}], best first.
  candidates       jsonb not null default '[]'::jsonb check (jsonb_typeof(candidates) = 'array'),
  top_library_id   uuid references public.pest_library (id),
  confidence       numeric(4, 3) check (confidence between 0 and 1),
  ai_status        text not null default 'pending' check (ai_status in ('pending', 'ok', 'unavailable', 'error')),
  status           text not null default 'pending' check (status in ('pending', 'diagnosed', 'needs_review', 'confirmed', 'corrected')),
  final_library_id uuid references public.pest_library (id),
  review_note      text,
  reviewed_by      uuid references auth.users (id),
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid references auth.users (id),
  deleted_at       timestamptz
);

create index pest_scans_farmer_idx on public.pest_scans (farmer_id);
create index pest_scans_status_idx on public.pest_scans (status) where deleted_at is null;

create or replace function public.pest_scans_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reviewing boolean := coalesce(current_setting('hyalotech.scan_review', true), '') = 'on';
  v_farm_farmer uuid;
begin
  if tg_op = 'INSERT' then
    new.scan_code := 'HF-P-' || lpad(nextval('public.scan_code_seq')::text, 6, '0');
    new.created_by := coalesce(new.created_by, auth.uid());
    if auth.uid() is not null then
      new.candidates := '[]'::jsonb;
      new.top_library_id := null;
      new.confidence := null;
      new.ai_status := 'pending';
      new.status := 'pending';
      new.final_library_id := null;
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
  else
    if new.scan_code <> old.scan_code or new.client_uuid <> old.client_uuid or new.farmer_id <> old.farmer_id then
      raise exception 'Scan ID, client reference and farmer cannot be changed' using errcode = '42501';
    end if;
    -- Signed-in users change notes, crop and photo only; AI and review fields
    -- come from the server or review_pest_scan().
    if auth.uid() is not null and not v_reviewing and (
         new.candidates is distinct from old.candidates or new.top_library_id is distinct from old.top_library_id
         or new.confidence is distinct from old.confidence or new.ai_status is distinct from old.ai_status
         or new.status is distinct from old.status or new.final_library_id is distinct from old.final_library_id
         or new.review_note is distinct from old.review_note or new.reviewed_by is distinct from old.reviewed_by
         or new.reviewed_at is distinct from old.reviewed_at) then
      raise exception 'Diagnosis and review fields are set by the system' using errcode = '42501';
    end if;
  end if;
  if new.farm_id is not null then
    select farmer_id, region_id into v_farm_farmer, new.region_id from public.farm_plots where id = new.farm_id;
    if v_farm_farmer is distinct from new.farmer_id then
      raise exception 'The farm belongs to another farmer' using errcode = '22023';
    end if;
  else
    select region_id into new.region_id from public.farmers where id = new.farmer_id;
  end if;
  return new;
end;
$$;

create trigger pest_scans_before_write before insert or update on public.pest_scans
  for each row execute function public.pest_scans_before_write();
create trigger pest_scans_set_updated_at before update on public.pest_scans
  for each row execute function public.set_updated_at();

-- Scope from the scan's own columns (works for INSERT ... RETURNING). The
-- person who took the scan keeps access to it.
create or replace function public.scan_visible(p_farmer_id uuid, p_created_by uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.permission_scope('pest_scans', p_action) is not null and (
    (p_created_by = auth.uid() and p_action in ('view', 'create'))
    or coalesce((select public.scope_allows_farmer(public.permission_scope('pest_scans', p_action), f.id, f.region_id, f.profile_id, f.created_by)
                 from public.farmers f where f.id = p_farmer_id), false));
$$;

alter table public.pest_scans enable row level security;

create policy pest_scans_select on public.pest_scans for select to authenticated
  using ((deleted_at is null and public.scan_visible(farmer_id, created_by, 'view'))
         or (deleted_at is not null and public.permission_scope('pest_scans', 'delete') = 'all'));
create policy pest_scans_insert on public.pest_scans for insert to authenticated
  with check (public.scan_visible(farmer_id, null, 'create')
              and (farm_id is null or public.can_access_farm(farm_id, 'view')));
create policy pest_scans_update on public.pest_scans for update to authenticated
  using (public.scan_visible(farmer_id, created_by, 'edit') or (created_by = auth.uid() and status = 'pending'))
  with check (public.scan_visible(farmer_id, created_by, 'edit') or (created_by = auth.uid() and status = 'pending'));

create or replace function public.review_pest_scan(p_scan_id uuid, p_library_id uuid, p_note text default null)
returns public.pest_scans
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.pest_scans;
begin
  select * into s from public.pest_scans where id = p_scan_id and deleted_at is null for update;
  if s.id is null then
    raise exception 'Scan not found' using errcode = 'P0002';
  end if;
  if not public.scan_visible(s.farmer_id, null, 'approve') then
    raise exception 'Not allowed to review this scan' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pest_library where id = p_library_id and is_active) then
    raise exception 'Choose an entry from the library' using errcode = '22023';
  end if;
  perform set_config('hyalotech.scan_review', 'on', true);
  update public.pest_scans
     set final_library_id = p_library_id,
         status = case when p_library_id = s.top_library_id then 'confirmed' else 'corrected' end,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         reviewed_by = auth.uid(),
         reviewed_at = now()
   where id = s.id
  returning * into s;
  perform set_config('hyalotech.scan_review', 'off', true);
  perform public.audit_decision('pest_scans', s.id::text, 'APPROVE',
    jsonb_build_object('status', s.status, 'library_id', p_library_id, 'note', p_note));
  return s;
end;
$$;

revoke all on function public.review_pest_scan(uuid, uuid, text) from public, anon;
grant execute on function public.review_pest_scan(uuid, uuid, text) to authenticated;

------------------------------------------------------------------------------
-- AI call log. Written by the server only; holds no prompt text or personal
-- data, only what is needed for cost, reliability and rate limits.
------------------------------------------------------------------------------
create table public.ai_calls (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('explanation', 'diagnosis')),
  provider      text not null,
  model         text,
  outcome       text not null check (outcome in ('ok', 'error', 'fallback', 'rate_limited')),
  latency_ms    integer,
  input_tokens  integer,
  output_tokens integer,
  error         text check (error is null or length(error) <= 500),
  subject_table text,
  subject_id    uuid,
  user_id       uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

create index ai_calls_user_kind_idx on public.ai_calls (user_id, kind, created_at desc);
create index ai_calls_created_idx on public.ai_calls (created_at desc);

alter table public.ai_calls enable row level security;
create policy ai_calls_select on public.ai_calls for select to authenticated
  using (public.has_permission('audit_log', 'view'));

------------------------------------------------------------------------------
-- Private storage: pest-scans/<scan client_uuid>/<file>
------------------------------------------------------------------------------
create or replace function public.can_access_scan_media(p_client_uuid uuid, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
      when p_write then s.created_by = auth.uid() and s.status = 'pending'
      else public.scan_visible(s.farmer_id, s.created_by, 'view')
    end
    from public.pest_scans s where s.client_uuid = p_client_uuid and s.deleted_at is null
  ), false);
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('pest-scans', 'pest-scans', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy pest_scans_media_select on storage.objects for select to authenticated
  using (bucket_id = 'pest-scans' and public.can_access_scan_media(public.safe_uuid((storage.foldername(name))[1]), false));
create policy pest_scans_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'pest-scans' and public.can_access_scan_media(public.safe_uuid((storage.foldername(name))[1]), true));

------------------------------------------------------------------------------
-- List view and audit
------------------------------------------------------------------------------
create view public.pest_scans_list with (security_invoker = true) as
select
  s.id, s.scan_code, s.client_uuid, s.farmer_id, s.farm_id, s.region_id, s.crop, s.photo_path, s.lat, s.lng, s.notes,
  s.candidates, s.confidence, s.ai_status, s.status, s.review_note, s.reviewed_at, s.created_at, s.updated_at,
  s.created_by, s.deleted_at,
  f.farmer_code, f.full_name as farmer_name,
  fp.farm_code, fp.name as farm_name,
  rg.name as region_name,
  t.code as top_code, t.name_en as top_name_en, t.name_sw as top_name_sw,
  fl.code as final_code, fl.name_en as final_name_en, fl.name_sw as final_name_sw,
  coalesce(nullif(rp.full_name, ''), rp.email::text) as reviewed_by_name,
  coalesce(nullif(cp.full_name, ''), cp.email::text) as created_by_name
from public.pest_scans s
join public.farmers f on f.id = s.farmer_id
left join public.farm_plots fp on fp.id = s.farm_id
left join public.regions rg on rg.id = s.region_id
left join public.pest_library t on t.id = s.top_library_id
left join public.pest_library fl on fl.id = s.final_library_id
left join public.profiles rp on rp.id = s.reviewed_by
left join public.profiles cp on cp.id = s.created_by;

grant select on public.pest_scans_list to authenticated;

do $$
declare t text;
begin
  foreach t in array array['pest_library', 'pesticides', 'pesticide_targets', 'pest_scans'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;
