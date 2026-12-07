-- Maintenance mode. While it is on, only Super Admins can use the web app
-- and the API; everyone else sees a maintenance notice. The switch is the
-- app_settings row 'system.maintenance'; settings under 'system.' can only
-- be changed by a Super Admin, even by roles that may edit other settings.

drop policy if exists app_settings_write on public.app_settings;
create policy app_settings_write on public.app_settings for all to authenticated
  using (public.has_permission('settings', 'edit') and (key not like 'system.%' or public.is_super_admin()))
  with check (public.has_permission('settings', 'edit') and (key not like 'system.%' or public.is_super_admin()));

insert into public.app_settings (key, value)
values ('system.maintenance', '{"enabled": false, "message": ""}'::jsonb)
on conflict (key) do nothing;

-- Readable before sign-in (the login page shows the notice). Returns whether
-- maintenance is on, the optional message, when it was last switched, and
-- whether the caller may keep working (Super Admin).
create or replace function public.maintenance_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'enabled', coalesce((s.value ->> 'enabled')::boolean, false),
    'message', coalesce(s.value ->> 'message', ''),
    'since', s.updated_at,
    'exempt', public.is_super_admin()
  )
  from (select 1) one
  left join public.app_settings s on s.key = 'system.maintenance';
$$;

revoke all on function public.maintenance_status() from public;
grant execute on function public.maintenance_status() to anon, authenticated;
