-- 0002 Access core: roles and profiles
-- The full permission engine (permissions, role_permissions, has_permission)
-- arrives in Phase 2 (0010+). Phase 1 only needs roles and profiles for auth.

create table public.roles (
  id          smallint generated always as identity primary key,
  key         text not null unique check (key ~ '^[a-z_]+$'),
  name        text not null,
  description text,
  is_system   boolean not null default true,
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

insert into public.roles (key, name, description, sort_order) values
  ('super_admin',        'Super Admin',                 'Company owner. Edits everything, including role permissions.', 1),
  ('admin',              'Admin',                       'Company staff with limited settings.', 2),
  ('agronomist',         'Agronomist',                  'Reviews soil results and approves recommendations.', 3),
  ('lab_technician',     'Lab Technician',              'Receives samples and uploads laboratory results.', 4),
  ('field_officer',      'Field Officer',               'Registers farmers and farms, collects surveys and samples.', 5),
  ('farmer',             'Farmer',                      'Sees own farms, reports and recommendations.', 6),
  ('agro_dealer',        'Agro-dealer',                 'Manages own product catalogue and orders.', 7),
  ('service_provider',   'Service Provider',            'Irrigation service provider: jobs and schedules.', 8),
  ('financial_provider', 'Financial Service Provider',  'Sees farmer summaries shared with consent.', 9),
  ('management_viewer',  'Management Viewer',           'Read-only dashboards and reports.', 10);

create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  full_name          text not null default '',
  email              citext,
  phone              text check (phone is null or phone ~ '^\+?[0-9 ]{9,16}$'),
  role_id            smallint not null references public.roles (id),
  language           text not null default 'en' check (language in ('en', 'sw')),
  avatar_path        text,
  notification_prefs jsonb not null default '{"email": true, "in_app": true, "sms": false}'::jsonb,
  is_active          boolean not null default true,
  last_seen_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references auth.users (id),
  deleted_at         timestamptz
);

create index profiles_role_id_idx on public.profiles (role_id);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Role key of the current user. SECURITY DEFINER so it can be used inside RLS
-- policies on profiles without recursion.
create or replace function public.current_role_key()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select r.key
  from public.profiles p
  join public.roles r on r.id = p.role_id
  where p.id = auth.uid()
    and p.is_active
    and p.deleted_at is null;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
as $$ select coalesce(public.current_role_key() = 'super_admin', false); $$;

create or replace function public.is_admin()
returns boolean
language sql
stable
as $$ select coalesce(public.current_role_key() in ('super_admin', 'admin'), false); $$;

-- Create a profile when an auth user is created. The role comes from
-- app_metadata (set only by the server / admin API), never from user_metadata,
-- so a user cannot choose their own role at sign-up. Default is farmer.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role_key text := coalesce(new.raw_app_meta_data ->> 'role', 'farmer');
  v_role_id  smallint;
begin
  select id into v_role_id from public.roles where key = v_role_key;
  if v_role_id is null then
    select id into v_role_id from public.roles where key = 'farmer';
  end if;

  insert into public.profiles (id, full_name, email, phone, role_id, language)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    new.phone,
    v_role_id,
    coalesce(nullif(new.raw_user_meta_data ->> 'language', ''), 'en')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may edit only these columns of their own row. Role, active flag and
-- email are changed by admins through server-side functions (Phase 2).
revoke update on public.profiles from authenticated;
grant update (full_name, phone, language, avatar_path, notification_prefs, last_seen_at)
  on public.profiles to authenticated;

-- RLS
alter table public.roles enable row level security;
alter table public.profiles enable row level security;

create policy roles_select_authenticated on public.roles
  for select to authenticated using (true);

create policy roles_write_super_admin on public.roles
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

create policy profiles_select_admin on public.profiles
  for select to authenticated using (public.is_admin());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Active sessions of the current user (for the profile page).
create or replace function public.my_sessions()
returns table (id uuid, created_at timestamptz, updated_at timestamptz, user_agent text, ip text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select s.id, s.created_at, s.updated_at, s.user_agent, host(s.ip)
  from auth.sessions s
  where s.user_id = auth.uid()
  order by s.updated_at desc nulls last;
$$;

revoke all on function public.my_sessions() from public, anon;
grant execute on function public.my_sessions() to authenticated;
