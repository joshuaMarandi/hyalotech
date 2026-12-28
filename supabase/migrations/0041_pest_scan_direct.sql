-- Pest scan gives the farmer a direct answer (client change list, section 6).
--  * No agronomist approval: an AI result is final ("diagnosed"), low confidence included.
--    Old "needs_review" scans become "diagnosed" when the AI answered, else "pending" so it can run again.
--    Confirmed and corrected scans keep their history.
--  * AI chat on a scan result: pest_scan_messages, readable by whoever can see the scan.
--  * scan_help_contacts(): the farmer's registered field officer, the region's agronomists and the
--    support line, for tap-to-call.

update public.pest_scans set status = case when ai_status = 'ok' then 'diagnosed' else 'pending' end
 where status = 'needs_review';

-- What the AI saw in the photo, one sentence, used as context for the chat.
alter table public.pest_scans add column if not exists visible_signs text check (visible_signs is null or length(visible_signs) <= 300);

alter table public.ai_calls drop constraint if exists ai_calls_kind_check;
alter table public.ai_calls add constraint ai_calls_kind_check check (kind in ('explanation', 'diagnosis', 'chat'));

------------------------------------------------------------------------------
-- Chat messages on a scan
------------------------------------------------------------------------------
create table public.pest_scan_messages (
  id         bigint generated always as identity primary key,
  scan_id    uuid not null references public.pest_scans (id),
  role       text not null check (role in ('user', 'assistant')),
  content    text not null check (length(content) between 1 and 4000),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index pest_scan_messages_scan_idx on public.pest_scan_messages (scan_id, id);

alter table public.pest_scan_messages enable row level security;

-- The pest_scans policies decide: a message is visible when its scan is.
create policy pest_scan_messages_select on public.pest_scan_messages for select to authenticated
  using (exists (select 1 from public.pest_scans s where s.id = scan_id and s.deleted_at is null));
-- People write their own questions; answers are written by the server.
create policy pest_scan_messages_insert on public.pest_scan_messages for insert to authenticated
  with check (role = 'user' and created_by = auth.uid()
              and exists (select 1 from public.pest_scans s where s.id = scan_id and s.deleted_at is null));

grant select, insert on public.pest_scan_messages to authenticated;
grant usage on sequence public.pest_scan_messages_id_seq to authenticated;

------------------------------------------------------------------------------
-- Who to call about a scan
------------------------------------------------------------------------------
create or replace function public.scan_help_contacts(p_scan_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_farmer uuid;
  v_created_by uuid;
  v_region smallint;
  v_officer uuid;
  v_result jsonb;
begin
  select s.farmer_id, s.created_by, coalesce(s.region_id, f.region_id), f.created_by
    into v_farmer, v_created_by, v_region, v_officer
    from public.pest_scans s join public.farmers f on f.id = s.farmer_id
   where s.id = p_scan_id and s.deleted_at is null;
  if v_farmer is null or not public.scan_visible(v_farmer, v_created_by, 'view') then
    raise exception 'Scan not found' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(c order by c ->> 'kind' desc, c ->> 'name'), '[]'::jsonb) into v_result from (
    -- The officer who registered the farmer, when that was a field officer.
    select jsonb_build_object('kind', 'field_officer', 'name', p.full_name, 'phone', p.phone) as c
      from public.profiles p join public.roles r on r.id = p.role_id
     where p.id = v_officer and r.key = 'field_officer' and p.is_active and p.deleted_at is null and p.phone is not null
    union all
    -- Agronomists of the farmer's region; any agronomist when the region has none.
    (select jsonb_build_object('kind', 'agronomist', 'name', p.full_name, 'phone', p.phone)
       from public.profiles p join public.roles r on r.id = p.role_id
      where r.key = 'agronomist' and p.is_active and p.deleted_at is null and p.phone is not null
        and (p.region_id = v_region
             or not exists (select 1 from public.profiles p2 join public.roles r2 on r2.id = p2.role_id
                             where r2.key = 'agronomist' and p2.is_active and p2.deleted_at is null
                               and p2.phone is not null and p2.region_id = v_region))
      order by p.full_name
      limit 3)
  ) x;

  return jsonb_build_object(
    'people', v_result,
    'support', (select value from public.app_settings where key = 'support.contacts'));
end;
$$;

revoke all on function public.scan_help_contacts(uuid) from public, anon;
grant execute on function public.scan_help_contacts(uuid) to authenticated;
