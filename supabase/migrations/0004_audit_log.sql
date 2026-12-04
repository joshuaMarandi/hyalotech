-- 0004 Audit log: who, what, when, old and new values
-- Rows are written only by the audit trigger (SECURITY DEFINER). Clients can
-- read them if they are admins; nobody can edit or delete them through the API.

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE', 'APPROVE', 'REJECT')),
  actor_id    uuid,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);

create index audit_logs_table_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);

alter table public.audit_logs enable row level security;

create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated using (public.is_admin());

revoke insert, update, delete on public.audit_logs from authenticated, anon;

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_id  text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  -- Skip updates that change nothing except updated_at / last_seen_at.
  if tg_op = 'UPDATE'
     and (v_old - 'updated_at' - 'last_seen_at') = (v_new - 'updated_at' - 'last_seen_at') then
    return new;
  end if;

  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');

  insert into public.audit_logs (table_name, record_id, action, actor_id, old_data, new_data)
  values (tg_table_name, v_id, tg_op, auth.uid(), v_old, v_new);

  return coalesce(new, old);
end;
$$;

-- Explicit approval / rejection entries, called from workflow functions.
create or replace function public.audit_decision(
  p_table text, p_record_id text, p_action text, p_details jsonb default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_logs (table_name, record_id, action, actor_id, new_data)
  values (p_table, p_record_id, p_action, auth.uid(), p_details);
$$;

revoke all on function public.audit_decision(text, text, text, jsonb) from public, anon;

-- Attach to the Phase 1 tables. Each later migration attaches its own tables.
create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function public.audit_row_change();
create trigger roles_audit after insert or update or delete on public.roles
  for each row execute function public.audit_row_change();
create trigger regions_audit after insert or update or delete on public.regions
  for each row execute function public.audit_row_change();
create trigger districts_audit after insert or update or delete on public.districts
  for each row execute function public.audit_row_change();
create trigger wards_audit after insert or update or delete on public.wards
  for each row execute function public.audit_row_change();
create trigger villages_audit after insert or update or delete on public.villages
  for each row execute function public.audit_row_change();
