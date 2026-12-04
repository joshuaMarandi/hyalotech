-- 0006 Permission engine
-- permissions (module, submodule, action) and role_permissions (scope).
-- A role_permissions row with scope NULL means "no access" but still carries
-- the admin_editable flag, so Super Admin can let Admin grant that cell later.
-- Super Admin always has scope 'all' on everything (checked in code, not rows).

create table public.permissions (
  id          integer generated always as identity primary key,
  module      text not null check (module ~ '^[a-z_]+$'),
  submodule   text not null default '' check (submodule ~ '^[a-z_]*$'),
  action      text not null check (action in ('view', 'create', 'edit', 'delete', 'approve', 'export')),
  description text,
  created_at  timestamptz not null default now(),
  unique (module, submodule, action)
);

create table public.role_permissions (
  role_id        smallint not null references public.roles (id) on delete cascade,
  permission_id  integer not null references public.permissions (id) on delete cascade,
  scope          text check (scope in ('own', 'assigned', 'region', 'all')),
  admin_editable boolean not null default false,
  updated_at     timestamptz not null default now(),
  updated_by     uuid references auth.users (id),
  primary key (role_id, permission_id)
);

create index role_permissions_permission_idx on public.role_permissions (permission_id);

create trigger role_permissions_set_updated_at
  before update on public.role_permissions
  for each row execute function public.set_updated_at();

-- Scope ranking: own < assigned < region < all
create or replace function public.scope_rank(p_scope text)
returns smallint
language sql
immutable
as $$
  select case p_scope when 'own' then 1 when 'assigned' then 2 when 'region' then 3 when 'all' then 4 else 0 end::smallint;
$$;

create or replace function public.current_role_id()
returns smallint
language sql
stable
security definer
set search_path = public
as $$
  select p.role_id from public.profiles p
  where p.id = auth.uid() and p.is_active and p.deleted_at is null;
$$;

create or replace function public.current_region_id()
returns smallint
language sql
stable
security definer
set search_path = public
as $$
  select p.region_id from public.profiles p
  where p.id = auth.uid() and p.is_active and p.deleted_at is null;
$$;

-- Widest scope the current user has for module/action, or NULL for no access.
-- A submodule permission falls back to the module-level permission.
create or replace function public.permission_scope(p_module text, p_action text, p_submodule text default '')
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_role_key() = 'super_admin' then 'all'
    else (
      select rp.scope
      from public.role_permissions rp
      join public.permissions pm on pm.id = rp.permission_id
      where rp.role_id = public.current_role_id()
        and pm.module = p_module
        and pm.action = p_action
        and pm.submodule in (coalesce(p_submodule, ''), '')
        and rp.scope is not null
      order by (pm.submodule = coalesce(p_submodule, '')) desc, public.scope_rank(rp.scope) desc
      limit 1
    )
  end;
$$;

create or replace function public.has_permission(p_module text, p_action text, p_submodule text default '')
returns boolean
language sql
stable
as $$ select public.permission_scope(p_module, p_action, p_submodule) is not null; $$;

-- Effective permissions of the current user, for the UI.
create or replace function public.my_permissions()
returns table (module text, submodule text, action text, scope text)
language sql
stable
security definer
set search_path = public
as $$
  select pm.module, pm.submodule, pm.action,
         case when public.current_role_key() = 'super_admin' then 'all' else rp.scope end
  from public.permissions pm
  left join public.role_permissions rp
    on rp.permission_id = pm.id and rp.role_id = public.current_role_id()
  where public.current_role_key() = 'super_admin' or rp.scope is not null;
$$;

revoke all on function public.my_permissions() from public, anon;
grant execute on function public.my_permissions() to authenticated;

-- Save the matrix for one role. p_items: [{permission_id, scope|null, admin_editable}]
-- Super Admin: may change anything except the super_admin role (always all).
-- Admin (roles.edit): only rows marked admin_editable, never the super_admin
-- or admin roles, and cannot change the admin_editable flag.
create or replace function public.save_role_permissions(p_role_id smallint, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller text := public.current_role_key();
  v_target text;
  v_item jsonb;
  v_perm integer;
  v_scope text;
  v_flag boolean;
  v_existing public.role_permissions;
begin
  select key into v_target from public.roles where id = p_role_id;
  if v_target is null then
    raise exception 'Role % not found', p_role_id using errcode = 'P0002';
  end if;
  if v_target = 'super_admin' then
    raise exception 'The Super Admin role always has full access' using errcode = '42501';
  end if;
  if v_caller is distinct from 'super_admin' then
    if not public.has_permission('roles', 'edit') or v_target in ('admin') then
      raise exception 'Not allowed to edit permissions of this role' using errcode = '42501';
    end if;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_perm  := (v_item ->> 'permission_id')::integer;
    v_scope := nullif(v_item ->> 'scope', '');
    v_flag  := coalesce((v_item ->> 'admin_editable')::boolean, false);

    if v_scope is not null and v_scope not in ('own', 'assigned', 'region', 'all') then
      raise exception 'Invalid scope %', v_scope using errcode = '22023';
    end if;

    select * into v_existing from public.role_permissions where role_id = p_role_id and permission_id = v_perm;

    if v_caller is distinct from 'super_admin' then
      if v_existing.role_id is null or not v_existing.admin_editable then
        -- Silently skip unchanged cells; refuse real changes.
        if v_scope is distinct from v_existing.scope then
          raise exception 'Permission % is not editable by Admin', v_perm using errcode = '42501';
        end if;
        continue;
      end if;
      v_flag := v_existing.admin_editable;
    end if;

    if v_existing.role_id is not null
       and v_existing.scope is not distinct from v_scope
       and v_existing.admin_editable = v_flag then
      continue;
    end if;

    insert into public.role_permissions (role_id, permission_id, scope, admin_editable, updated_by)
    values (p_role_id, v_perm, v_scope, v_flag, auth.uid())
    on conflict (role_id, permission_id) do update
      set scope = excluded.scope, admin_editable = excluded.admin_editable, updated_by = excluded.updated_by;
  end loop;
end;
$$;

revoke all on function public.save_role_permissions(smallint, jsonb) from public, anon;
grant execute on function public.save_role_permissions(smallint, jsonb) to authenticated;

-- RLS
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;

create policy permissions_select_authenticated on public.permissions
  for select to authenticated using (true);

create policy permissions_write_super_admin on public.permissions
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using (role_id = public.current_role_id() or public.has_permission('roles', 'view'));

-- Writes go through save_role_permissions(); direct writes only for Super Admin.
create policy role_permissions_write_super_admin on public.role_permissions
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

-- Audit: role_permissions has a composite key, so record_id is role:permission.
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_id  text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  if tg_op = 'UPDATE'
     and (v_old - 'updated_at' - 'last_seen_at') = (v_new - 'updated_at' - 'last_seen_at') then
    return new;
  end if;

  v_row := coalesce(v_new, v_old);
  v_id := coalesce(
    v_row ->> 'id',
    case when v_row ? 'role_id' and v_row ? 'permission_id'
         then (v_row ->> 'role_id') || ':' || (v_row ->> 'permission_id') end,
    v_row ->> 'key'
  );

  insert into public.audit_logs (table_name, record_id, action, actor_id, old_data, new_data)
  values (tg_table_name, v_id, tg_op, auth.uid(), v_old, v_new);

  return coalesce(new, old);
end;
$$;

create trigger role_permissions_audit after insert or update or delete on public.role_permissions
  for each row execute function public.audit_row_change();

-- Replace the Phase 1 admin checks with permission checks.
drop policy profiles_select_admin on public.profiles;
create policy profiles_select_permitted on public.profiles
  for select to authenticated
  using (public.has_permission('users', 'view') or public.has_permission('field_officers', 'view'));

drop policy audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_permitted on public.audit_logs
  for select to authenticated using (public.has_permission('audit_log', 'view'));

do $$
declare t text;
begin
  foreach t in array array['regions', 'districts', 'wards', 'villages'] loop
    execute format('drop policy %1$s_write_admin on public.%1$s', t);
    execute format(
      'create policy %1$s_write_settings on public.%1$s
         for all to authenticated
         using (public.has_permission(''settings'', ''edit''))
         with check (public.has_permission(''settings'', ''edit''))', t);
  end loop;
end
$$;

------------------------------------------------------------------------------
-- Catalogue: every module gets the six actions so the matrix is uniform.
------------------------------------------------------------------------------
insert into public.permissions (module, action)
select m, a
from unnest(array[
  'dashboard', 'farmers', 'farms', 'farm_map',
  'surveys', 'survey_assignments', 'survey_responses',
  'soil_samples', 'soil_results', 'soil_reports', 'crop_requirements', 'recommendations',
  'pest_scans', 'pest_library', 'pesticides',
  'farm_activities', 'irrigation', 'finance', 'expenses', 'harvests', 'loans', 'price_references',
  'agro_dealers', 'dealer_products', 'orders', 'financial_providers',
  'trainings', 'learning_resources', 'support_tickets', 'news',
  'reports', 'users', 'field_officers', 'roles', 'audit_log', 'settings'
]) as m
cross join unnest(array['view', 'create', 'edit', 'delete', 'approve', 'export']) as a;

------------------------------------------------------------------------------
-- Default matrix. Format per role: module => 'actions:scope' groups.
------------------------------------------------------------------------------
create or replace function pg_temp.grant_perm(p_role text, p_module text, p_actions text[], p_scope text, p_admin_editable boolean)
returns void
language sql
as $$
  insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
  select r.id, pm.id, p_scope, p_admin_editable
  from public.roles r
  join public.permissions pm on pm.module = p_module and pm.submodule = '' and pm.action = any (p_actions)
  where r.key = p_role
  on conflict (role_id, permission_id) do update set scope = excluded.scope, admin_editable = excluded.admin_editable;
$$;

do $$
declare
  all_actions constant text[] := array['view', 'create', 'edit', 'delete', 'approve', 'export'];
  m text;
  ops text[] := array['view', 'create', 'edit'];
begin
  -- Admin: everything with scope all, except Super Admin-only areas.
  for m in select distinct module from public.permissions loop
    perform pg_temp.grant_perm('admin', m, all_actions, 'all', false);
  end loop;
  -- Management Viewer: read and export everything except administration.
  for m in select distinct module from public.permissions
           where module not in ('users', 'field_officers', 'roles', 'audit_log', 'settings') loop
    perform pg_temp.grant_perm('management_viewer', m, array['view', 'export'], 'all', true);
  end loop;

  -- Every role sees its dashboard.
  perform pg_temp.grant_perm(r, 'dashboard', array['view'], 'all', true)
  from unnest(array['agronomist', 'lab_technician', 'field_officer', 'farmer', 'agro_dealer',
                    'service_provider', 'financial_provider']) r;

  -- Agronomist
  perform pg_temp.grant_perm('agronomist', 'farmers', array['view', 'export'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'farms', array['view', 'export'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'farm_map', array['view'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'survey_responses', array['view', 'export'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'soil_samples', array['view', 'edit', 'export'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'soil_results', array['view', 'edit', 'approve', 'export'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'soil_reports', array['view', 'export'], 'all', true);
  foreach m in array array['crop_requirements', 'recommendations', 'pest_library', 'pesticides'] loop
    perform pg_temp.grant_perm('agronomist', m, all_actions, 'all', true);
  end loop;
  perform pg_temp.grant_perm('agronomist', 'pest_scans', array['view', 'edit', 'approve'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'learning_resources', ops, 'all', true);
  perform pg_temp.grant_perm('agronomist', 'support_tickets', array['view', 'edit'], 'all', true);
  perform pg_temp.grant_perm('agronomist', 'reports', array['view', 'create', 'export'], 'all', true);

  -- Lab Technician: samples dispatched to their lab ("assigned").
  perform pg_temp.grant_perm('lab_technician', 'soil_samples', array['view', 'edit'], 'assigned', true);
  perform pg_temp.grant_perm('lab_technician', 'soil_results', array['view', 'create', 'edit', 'export'], 'assigned', true);

  -- Field Officer: assigned farmers and farms.
  perform pg_temp.grant_perm('field_officer', 'farmers', ops, 'assigned', true);
  perform pg_temp.grant_perm('field_officer', 'farms', ops, 'assigned', true);
  perform pg_temp.grant_perm('field_officer', 'farm_map', array['view'], 'assigned', true);
  perform pg_temp.grant_perm('field_officer', 'surveys', array['view'], 'all', true);
  perform pg_temp.grant_perm('field_officer', 'survey_assignments', array['view'], 'own', true);
  perform pg_temp.grant_perm('field_officer', 'survey_responses', ops, 'own', true);
  perform pg_temp.grant_perm('field_officer', 'soil_samples', array['view', 'create'], 'assigned', true);
  perform pg_temp.grant_perm('field_officer', 'pest_scans', array['view', 'create'], 'assigned', true);
  perform pg_temp.grant_perm('field_officer', 'farm_activities', ops, 'assigned', true);
  perform pg_temp.grant_perm('field_officer', 'learning_resources', array['view'], 'all', true);

  -- Farmer: own data only.
  perform pg_temp.grant_perm('farmer', 'farmers', array['view', 'edit'], 'own', true);
  perform pg_temp.grant_perm('farmer', 'farms', ops, 'own', true);
  perform pg_temp.grant_perm('farmer', 'soil_reports', array['view'], 'own', true);
  perform pg_temp.grant_perm('farmer', 'recommendations', array['view'], 'own', true);
  perform pg_temp.grant_perm('farmer', 'pest_scans', array['view', 'create'], 'own', true);
  foreach m in array array['farm_activities', 'irrigation', 'finance', 'expenses', 'harvests', 'loans'] loop
    perform pg_temp.grant_perm('farmer', m, array['view', 'create', 'edit', 'delete'], 'own', true);
  end loop;
  perform pg_temp.grant_perm('farmer', 'orders', array['view', 'create'], 'own', true);
  perform pg_temp.grant_perm('farmer', 'support_tickets', array['view', 'create'], 'own', true);
  foreach m in array array['agro_dealers', 'dealer_products', 'price_references', 'financial_providers',
                           'learning_resources', 'news', 'trainings'] loop
    perform pg_temp.grant_perm('farmer', m, array['view'], 'all', true);
  end loop;

  -- Agro-dealer: own shop, products and orders.
  perform pg_temp.grant_perm('agro_dealer', 'agro_dealers', array['view', 'edit'], 'own', true);
  perform pg_temp.grant_perm('agro_dealer', 'dealer_products', all_actions, 'own', true);
  perform pg_temp.grant_perm('agro_dealer', 'orders', array['view', 'edit', 'export'], 'own', true);
  perform pg_temp.grant_perm('agro_dealer', 'learning_resources', array['view'], 'all', true);
  perform pg_temp.grant_perm('agro_dealer', 'trainings', array['view'], 'all', true);

  -- Service Provider: own irrigation jobs.
  perform pg_temp.grant_perm('service_provider', 'irrigation', array['view', 'edit'], 'own', true);

  -- Financial Service Provider: own institution, farmers who consented.
  perform pg_temp.grant_perm('financial_provider', 'financial_providers', array['view', 'edit'], 'own', true);
  perform pg_temp.grant_perm('financial_provider', 'farmers', array['view'], 'assigned', true);
end
$$;

-- Admin may adjust every operational role's cells by default; Super Admin can
-- withdraw that per cell from the matrix screen.
update public.role_permissions rp
   set admin_editable = true
  from public.roles r
 where r.id = rp.role_id and r.key not in ('super_admin', 'admin');

-- Every remaining cell of the operational roles exists as "no access, Admin
-- may grant", so the matrix screen can show and edit it.
insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
select r.id, pm.id, null, true
from public.roles r
cross join public.permissions pm
where r.key not in ('super_admin', 'admin')
on conflict (role_id, permission_id) do nothing;
