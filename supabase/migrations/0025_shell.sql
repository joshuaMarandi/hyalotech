-- App shell (client change requests, Part 0): notifications for the top bar
-- bell, and one call that returns every count the shell shows (sidebar
-- badges and unread notifications), so the layout loads them in one request.

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind ~ '^[a-z_]+$'),
  title       text not null check (length(title) between 1 and 200),
  body        text check (body is null or length(body) <= 1000),
  href        text check (href is null or (href like '/%' and length(href) <= 300)),
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;

-- Each user reads and marks only their own notifications. Rows are written by
-- database functions (security definer), never directly by clients.
create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_mark on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Only read_at may change.
create or replace function public.notifications_guard()
returns trigger
language plpgsql
as $$
begin
  if new.user_id <> old.user_id or new.kind <> old.kind or new.title <> old.title
     or new.body is distinct from old.body or new.href is distinct from old.href
     or new.created_at <> old.created_at then
    raise exception 'Only read_at can be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger notifications_guard before update on public.notifications
  for each row execute function public.notifications_guard();

-- Send a notification. For use inside other security definer functions.
create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text default null, p_href text default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notifications (user_id, kind, title, body, href)
  values (p_user, p_kind, p_title, p_body, p_href);
$$;

revoke all on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language sql
security invoker
set search_path = public
as $$
  with done as (
    update public.notifications set read_at = now()
    where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids))
    returning 1
  )
  select count(*)::integer from done;
$$;

grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- Counts for the shell. Security invoker: every count runs under the caller's
-- row level security, and a count is only worked out when the caller may act
-- on it, so it matches what their lists show.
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
  return v;
end;
$$;

revoke all on function public.shell_summary() from public, anon;
grant execute on function public.shell_summary() to authenticated;

insert into public.app_settings (key, value)
values ('security.idle_timeout', '{"minutes": 0}'::jsonb)
on conflict (key) do nothing;
