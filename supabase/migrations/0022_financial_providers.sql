-- Phase 5: financial service providers and farmer linkage with consent (FR-FIN-09).
--
-- An institution is run by a user with the Financial Service Provider role.
-- It asks to be linked to a farmer by farmer ID; it learns nothing about the
-- farmer until the farmer (or staff recording the farmer's answer) consents.
-- A consented link is what the role's "assigned" scope on farmers means for
-- these users: they can then read that farmer's record.

create sequence public.provider_code_seq;
create sequence public.linkage_code_seq;

create table public.financial_providers (
  id                uuid primary key default gen_random_uuid(),
  provider_code     text not null unique,
  name              text not null check (length(trim(name)) between 2 and 120),
  kind              text not null check (kind in ('bank', 'microfinance', 'sacco', 'insurer', 'mobile_money', 'government', 'other')),
  owner_profile_id  uuid references public.profiles (id),
  services          text[] not null default '{}'
                    check (services <@ array['loan', 'insurance', 'savings', 'input_credit', 'leasing', 'other']::text[]),
  contact_name      text check (contact_name is null or length(contact_name) <= 120),
  phone             text check (phone is null or phone ~ '^\+?[0-9 ]{9,16}$'),
  email             citext,
  website           text check (website is null or length(website) <= 200),
  region_id         smallint references public.regions (id),
  address           text check (address is null or length(address) <= 200),
  description       text check (description is null or length(description) <= 1000),
  status            text not null default 'active' check (status in ('pending', 'active', 'suspended')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references auth.users (id) default auth.uid(),
  deleted_at        timestamptz
);

create index financial_providers_owner_idx on public.financial_providers (owner_profile_id);

create or replace function public.financial_provider_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.provider_code := 'HF-B-' || lpad(nextval('public.provider_code_seq')::text, 6, '0');
  else
    new.provider_code := old.provider_code;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.owner_profile_id is not null and (tg_op = 'INSERT' or new.owner_profile_id is distinct from old.owner_profile_id) and not exists (
    select 1 from public.profiles p join public.roles r on r.id = p.role_id
    where p.id = new.owner_profile_id and r.key = 'financial_provider' and p.deleted_at is null
  ) then
    raise exception 'The owner must be a user with the Financial Service Provider role' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and public.permission_scope('financial_providers', 'edit') <> 'all'
     and (new.owner_profile_id is distinct from old.owner_profile_id or new.status is distinct from old.status
          or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'Only an administrator can change the owner or status of an institution' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger financial_providers_prepare before insert or update on public.financial_providers
  for each row execute function public.financial_provider_prepare();
create trigger financial_providers_set_updated_at before update on public.financial_providers
  for each row execute function public.set_updated_at();

create table public.linkage_requests (
  id            uuid primary key default gen_random_uuid(),
  request_code  text not null unique,
  provider_id   uuid not null references public.financial_providers (id),
  farmer_id     uuid not null references public.farmers (id),
  purpose       text not null check (purpose in ('loan', 'insurance', 'savings', 'input_credit', 'leasing', 'other')),
  message       text check (message is null or length(message) <= 500),
  status        text not null default 'pending' check (status in ('pending', 'consented', 'declined', 'withdrawn', 'revoked')),
  -- Who asked: the institution, or the farmer applying to it.
  initiated_by  text not null check (initiated_by in ('provider', 'farmer')),
  decided_at    timestamptz,
  decided_by    uuid references auth.users (id),
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) default auth.uid()
);

create index linkage_requests_provider_idx on public.linkage_requests (provider_id, status);
create index linkage_requests_farmer_idx on public.linkage_requests (farmer_id, status);
-- One open or consented link per institution and farmer.
create unique index linkage_requests_open_idx on public.linkage_requests (provider_id, farmer_id)
  where status in ('pending', 'consented');

create trigger linkage_requests_set_updated_at before update on public.linkage_requests
  for each row execute function public.set_updated_at();

create or replace function public.is_provider_owner(p_provider_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.financial_providers fp
                 where fp.id = p_provider_id and fp.owner_profile_id = auth.uid() and fp.deleted_at is null);
$$;

-- The farmers an institution may read: those who consented.
create or replace function public.scope_allows_farmer(
  p_scope text, p_farmer_id uuid, p_region_id smallint, p_profile_id uuid, p_created_by uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_scope
    when 'all' then true
    when 'region' then p_region_id is not null and p_region_id = public.current_region_id()
    when 'assigned' then exists (
      select 1 from public.officer_assignments oa
      join public.field_officers fo on fo.id = oa.officer_id
      where fo.profile_id = auth.uid() and fo.is_active
        and oa.farmer_id = p_farmer_id
        and oa.starts_on <= current_date
        and (oa.ends_on is null or oa.ends_on >= current_date))
      -- The creator keeps access until the farmer is assigned to anyone. This
      -- also lets INSERT ... RETURNING pass before the auto-assignment exists.
      or (p_created_by = auth.uid() and not exists (
            select 1 from public.officer_assignments oa2 where oa2.farmer_id = p_farmer_id))
      -- Financial institutions: farmers who consented to a link.
      or exists (
        select 1 from public.linkage_requests lr
        join public.financial_providers fp on fp.id = lr.provider_id
        where lr.farmer_id = p_farmer_id and lr.status = 'consented'
          and fp.owner_profile_id = auth.uid() and fp.deleted_at is null and fp.status = 'active')
    when 'own' then p_profile_id is not null and p_profile_id = auth.uid()
    else false
  end;
$$;

-- An institution asks to be linked to a farmer, by farmer ID.
create or replace function public.request_linkage(p_provider_id uuid, p_farmer_code text, p_purpose text, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farmer uuid;
  v_id uuid;
begin
  if not (public.is_provider_owner(p_provider_id) or public.permission_scope('financial_providers', 'edit') = 'all') then
    raise exception 'Not allowed for this institution' using errcode = '42501';
  end if;
  if not exists (select 1 from public.financial_providers where id = p_provider_id and status = 'active' and deleted_at is null) then
    raise exception 'The institution is not active' using errcode = '22023';
  end if;
  select id into v_farmer from public.farmers where farmer_code = upper(trim(p_farmer_code)) and deleted_at is null;
  if v_farmer is null then
    raise exception 'No farmer with this ID' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.linkage_requests where provider_id = p_provider_id and farmer_id = v_farmer
             and status in ('pending', 'consented')) then
    raise exception 'There is already an open request or link with this farmer' using errcode = '23505';
  end if;
  insert into public.linkage_requests (request_code, provider_id, farmer_id, purpose, message, initiated_by)
  values ('HF-K-' || lpad(nextval('public.linkage_code_seq')::text, 6, '0'), p_provider_id, v_farmer, p_purpose,
          nullif(trim(coalesce(p_message, '')), ''), 'provider')
  returning id into v_id;
  return v_id;
end;
$$;

-- A farmer (or staff for them) applies to an institution: consented at once.
create or replace function public.apply_to_provider(p_provider_id uuid, p_farmer_id uuid, p_purpose text, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.can_access_farmer(p_farmer_id, 'edit', 'farmers') then
    raise exception 'Not allowed for this farmer' using errcode = '42501';
  end if;
  if not exists (select 1 from public.financial_providers where id = p_provider_id and status = 'active' and deleted_at is null) then
    raise exception 'The institution is not active' using errcode = '22023';
  end if;
  if exists (select 1 from public.linkage_requests where provider_id = p_provider_id and farmer_id = p_farmer_id
             and status in ('pending', 'consented')) then
    raise exception 'There is already an open request or link with this institution' using errcode = '23505';
  end if;
  insert into public.linkage_requests (request_code, provider_id, farmer_id, purpose, message, initiated_by,
                                       status, decided_at, decided_by)
  values ('HF-K-' || lpad(nextval('public.linkage_code_seq')::text, 6, '0'), p_provider_id, p_farmer_id, p_purpose,
          nullif(trim(coalesce(p_message, '')), ''), 'farmer', 'consented', now(), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- The farmer side answers a request, or revokes a link; the institution may
-- withdraw its own pending request.
create or replace function public.decide_linkage(p_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.linkage_requests;
  v_farmer_side boolean;
begin
  select * into v_r from public.linkage_requests where id = p_id;
  if v_r.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  v_farmer_side := public.can_access_farmer(v_r.farmer_id, 'edit', 'farmers');

  if p_decision in ('consented', 'declined') then
    if not v_farmer_side or v_r.status <> 'pending' then
      raise exception 'Only the farmer side can answer a pending request' using errcode = '42501';
    end if;
  elsif p_decision = 'revoked' then
    if not v_farmer_side or v_r.status <> 'consented' then
      raise exception 'Only the farmer side can revoke a link' using errcode = '42501';
    end if;
  elsif p_decision = 'withdrawn' then
    if not (public.is_provider_owner(v_r.provider_id) or public.permission_scope('financial_providers', 'edit') = 'all')
       or v_r.status <> 'pending' then
      raise exception 'Only the institution can withdraw its pending request' using errcode = '42501';
    end if;
  else
    raise exception 'Unknown decision' using errcode = '22023';
  end if;

  update public.linkage_requests
     set status = p_decision, decided_at = now(), decided_by = auth.uid(),
         decision_note = nullif(trim(coalesce(p_note, '')), '')
   where id = p_id;
end;
$$;

grant execute on function public.request_linkage(uuid, text, text, text) to authenticated;
grant execute on function public.apply_to_provider(uuid, uuid, text, text) to authenticated;
grant execute on function public.decide_linkage(uuid, text, text) to authenticated;

alter table public.financial_providers enable row level security;
alter table public.linkage_requests enable row level security;

create policy financial_providers_select on public.financial_providers for select to authenticated
  using ((deleted_at is null and public.scope_allows_owner(public.permission_scope('financial_providers', 'view'), owner_profile_id, region_id)
          and (status = 'active' or owner_profile_id = auth.uid() or public.permission_scope('financial_providers', 'edit') = 'all'))
         or (deleted_at is not null and public.permission_scope('financial_providers', 'delete') = 'all'));
create policy financial_providers_insert on public.financial_providers for insert to authenticated
  with check (public.permission_scope('financial_providers', 'create') = 'all');
create policy financial_providers_update on public.financial_providers for update to authenticated
  using (public.scope_allows_owner(public.permission_scope('financial_providers', 'edit'), owner_profile_id, region_id)
         or public.permission_scope('financial_providers', 'delete') = 'all')
  with check (public.scope_allows_owner(public.permission_scope('financial_providers', 'edit'), owner_profile_id, region_id)
              or public.permission_scope('financial_providers', 'delete') = 'all');

create policy linkage_requests_select on public.linkage_requests for select to authenticated
  using (public.is_provider_owner(provider_id)
         or public.can_access_farmer(farmer_id, 'view', 'farmers')
         or public.permission_scope('financial_providers', 'view') = 'all' and public.permission_scope('financial_providers', 'edit') = 'all');

grant select, insert, update on public.financial_providers to authenticated;
grant select on public.linkage_requests to authenticated;

create trigger financial_providers_audit after insert or update or delete on public.financial_providers
  for each row execute function public.audit_row_change();
create trigger linkage_requests_audit after insert or update or delete on public.linkage_requests
  for each row execute function public.audit_row_change();

create view public.financial_providers_list with (security_invoker = true) as
select fp.*, r.name as region_name, p.full_name as owner_name,
       (select count(*)::integer from public.linkage_requests lr where lr.provider_id = fp.id and lr.status = 'consented') as linked_farmers
from public.financial_providers fp
left join public.regions r on r.id = fp.region_id
left join public.profiles p on p.id = fp.owner_profile_id;

-- Institutions see the farmer's name only once the farmer consented. Runs as
-- its owner and repeats the select policy.
create view public.linkage_requests_list as
select lr.*, fp.provider_code, fp.name as provider_name, fp.kind as provider_kind,
       f.farmer_code,
       case when lr.status = 'consented' or public.can_access_farmer(lr.farmer_id, 'view', 'farmers')
            then f.full_name end as farmer_name,
       case when lr.status = 'consented' or public.can_access_farmer(lr.farmer_id, 'view', 'farmers')
            then f.phone end as farmer_phone,
       f.region_id, r.name as region_name,
       public.can_access_farmer(lr.farmer_id, 'edit', 'farmers') as can_answer,
       (public.is_provider_owner(lr.provider_id) or public.permission_scope('financial_providers', 'edit') = 'all') as is_provider_side
from public.linkage_requests lr
join public.financial_providers fp on fp.id = lr.provider_id
join public.farmers f on f.id = lr.farmer_id
left join public.regions r on r.id = f.region_id
where public.is_provider_owner(lr.provider_id)
   or public.can_access_farmer(lr.farmer_id, 'view', 'farmers')
   or (public.permission_scope('financial_providers', 'view') = 'all' and public.permission_scope('financial_providers', 'edit') = 'all');

revoke all on public.linkage_requests_list from anon;
grant select on public.financial_providers_list, public.linkage_requests_list to authenticated;
