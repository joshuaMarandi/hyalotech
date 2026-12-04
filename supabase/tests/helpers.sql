-- Test helpers (installed after migrations, in schema tests).
create schema tests;
grant usage on schema tests to authenticated, anon;

-- Create an auth user with a role; the profile is created by the trigger.
create function tests.create_user(p_email text, p_role text, p_region text default null)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into auth.users (email, raw_app_meta_data, raw_user_meta_data)
  values (p_email, jsonb_build_object('role', p_role), jsonb_build_object('full_name', initcap(split_part(p_email, '@', 1))))
  returning id into v_id;
  if p_region is not null then
    update public.profiles set region_id = (select id from public.regions where name = p_region) where id = v_id;
    update public.field_officers set region_id = (select id from public.regions where name = p_region) where profile_id = v_id;
  end if;
  return v_id;
end $$;

-- Act as a signed-in user (like PostgREST does) or go back to superuser.
create function tests.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function tests.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

create function tests.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'not ok: %', p_msg;
  end if;
  raise notice 'ok %', p_msg;
end $$;

-- Runs a statement and asserts that it fails (RLS / permission / check).
create function tests.throws(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok %', p_msg;
    return;
  end;
  raise exception 'not ok (expected an error): %', p_msg;
end $$;

grant execute on all functions in schema tests to authenticated, anon;

-- Number of rows a statement changed (RLS can silently filter UPDATEs).
create function tests.affected(p_sql text) returns integer language plpgsql as $$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

-- Simple test variables: tests.set('f1', id) / tests.get('f1')
create function tests.set(p_key text, p_value text) returns void language sql as $$
  select set_config('tests.' || p_key, p_value, true);
$$;
create function tests.get(p_key text) returns uuid language sql stable as $$
  select current_setting('tests.' || p_key)::uuid;
$$;

grant execute on all functions in schema tests to authenticated, anon;
