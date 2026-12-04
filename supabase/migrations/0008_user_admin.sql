-- 0008 User administration
-- Profile fields that users cannot change themselves (role, region, active)
-- are changed only through admin_update_user(), which applies these rules:
--   * caller needs users.edit
--   * only Super Admin may grant or change the super_admin and admin roles
--   * only Super Admin may edit a Super Admin or Admin account
--   * nobody can change their own role or deactivate themselves
-- The web API (/api/v1/users) also mirrors the role into auth app_metadata
-- and bans deactivated accounts with the service key.

create or replace function public.admin_update_user(
  p_user_id   uuid,
  p_role_key  text,
  p_region_id smallint,
  p_is_active boolean,
  p_full_name text,
  p_phone     text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller      text := public.current_role_key();
  v_target_role text;
  v_new_role_id smallint;
  v_row         public.profiles;
begin
  if not public.has_permission('users', 'edit') then
    raise exception 'Not allowed to edit users' using errcode = '42501';
  end if;

  select r.key into v_target_role
  from public.profiles p join public.roles r on r.id = p.role_id
  where p.id = p_user_id and p.deleted_at is null;
  if v_target_role is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  select id into v_new_role_id from public.roles where key = p_role_key;
  if v_new_role_id is null then
    raise exception 'Unknown role %', p_role_key using errcode = '22023';
  end if;

  if v_caller <> 'super_admin'
     and (v_target_role in ('super_admin', 'admin') or p_role_key in ('super_admin', 'admin')) then
    raise exception 'Only the Super Admin can manage administrator accounts' using errcode = '42501';
  end if;

  if p_user_id = auth.uid() and (p_role_key <> v_target_role or not p_is_active) then
    raise exception 'You cannot change your own role or deactivate yourself' using errcode = '42501';
  end if;

  if p_phone is not null and p_phone <> '' and p_phone !~ '^\+?[0-9 ]{9,16}$' then
    raise exception 'Invalid phone number' using errcode = '22023';
  end if;

  update public.profiles
     set role_id   = v_new_role_id,
         region_id = p_region_id,
         is_active = p_is_active,
         full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
         phone     = nullif(trim(coalesce(p_phone, '')), '')
   where id = p_user_id
   returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.admin_update_user(uuid, text, smallint, boolean, text, text) from public, anon;
grant execute on function public.admin_update_user(uuid, text, smallint, boolean, text, text) to authenticated;

-- Roles a caller may assign (for the user form).
create or replace function public.assignable_roles()
returns setof public.roles
language sql
stable
security definer
set search_path = public
as $$
  select r.* from public.roles r
  where (public.has_permission('users', 'create') or public.has_permission('users', 'edit'))
    and (public.current_role_key() = 'super_admin' or r.key not in ('super_admin', 'admin'))
  order by r.sort_order;
$$;

revoke all on function public.assignable_roles() from public, anon;
grant execute on function public.assignable_roles() to authenticated;

-- Last sign-in time for the user list (auth.users is not exposed to clients).
create or replace function public.user_sign_in_info(p_ids uuid[])
returns table (id uuid, last_sign_in_at timestamptz, email_confirmed_at timestamptz, banned_until timestamptz)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id, u.last_sign_in_at, u.email_confirmed_at, u.banned_until
  from auth.users u
  where u.id = any (p_ids) and public.has_permission('users', 'view');
$$;

revoke all on function public.user_sign_in_info(uuid[]) from public, anon;
grant execute on function public.user_sign_in_info(uuid[]) to authenticated;

-- Organisation settings (support contacts shown in the Android app, etc.)
create table public.app_settings (
  key        text primary key check (key ~ '^[a-z_.]+$'),
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) default auth.uid()
);

create trigger app_settings_set_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();
create trigger app_settings_audit after insert or update or delete on public.app_settings
  for each row execute function public.audit_row_change();

alter table public.app_settings enable row level security;
create policy app_settings_select on public.app_settings for select to authenticated using (true);
create policy app_settings_write on public.app_settings for all to authenticated
  using (public.has_permission('settings', 'edit')) with check (public.has_permission('settings', 'edit'));

insert into public.app_settings (key, value) values
  ('support.contacts', '{"phone": "", "whatsapp": "", "email": ""}'::jsonb)
on conflict (key) do nothing;
