-- Buyers register themselves from the public "Create a buyer account" page.
-- The server creates the account with the buyer role (app_metadata, never
-- chosen by the browser) and an unverified business profile. Staff who may
-- approve buyer profiles are told, check the business and verify it; the
-- buyer is told once verified.

------------------------------------------------------------------------------
-- Who signed up, for the staff list
------------------------------------------------------------------------------
alter table public.buyer_profiles add column self_registered boolean not null default false;

create view public.buyer_profiles_list with (security_invoker = true) as
select b.profile_id as id,
       b.business_name,
       b.buyer_type,
       b.contact_person,
       coalesce(b.phone, p.phone) as phone,
       coalesce(b.email, p.email) as email,
       b.region_id,
       rg.name as region_name,
       b.district_id,
       d.name as district_name,
       b.tin,
       b.crops,
       b.self_registered,
       b.verified_at,
       b.created_at,
       r.key as role_key,
       p.full_name,
       p.is_active
  from public.buyer_profiles b
  left join public.profiles p on p.id = b.profile_id
  left join public.roles r on r.id = p.role_id
  left join public.regions rg on rg.id = b.region_id
  left join public.districts d on d.id = b.district_id;
grant select on public.buyer_profiles_list to authenticated;

------------------------------------------------------------------------------
-- Notifications
------------------------------------------------------------------------------
-- Active staff who may verify buyer profiles (Super Admin always may).
create or replace function public.buyer_approvers()
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id
    from public.profiles p
    join public.roles r on r.id = p.role_id
   where p.is_active and p.deleted_at is null
     and (r.key = 'super_admin'
          or exists (select 1 from public.role_permissions rp
                       join public.permissions pm on pm.id = rp.permission_id
                      where rp.role_id = p.role_id and rp.scope is not null
                        and pm.module = 'buyer_profiles' and pm.submodule = '' and pm.action = 'approve'));
$$;
revoke all on function public.buyer_approvers() from public, anon, authenticated;

create or replace function public.buyer_profiles_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  u uuid;
begin
  if tg_op = 'INSERT' and new.verified_at is null then
    for u in select * from public.buyer_approvers() loop
      perform public.notify_l(u, 'buyer_registered',
        'New buyer ' || new.business_name || ' is waiting for verification',
        'Mnunuzi mpya ' || new.business_name || ' anasubiri kuthibitishwa', '/admin/buyers');
    end loop;
  elsif tg_op = 'UPDATE' and old.verified_at is null and new.verified_at is not null then
    perform public.notify_l(new.profile_id, 'buyer_verified',
      'Your business profile has been verified', 'Wasifu wa biashara yako umethibitishwa', '/market/profile');
  end if;
  return new;
end;
$$;
create trigger buyer_profiles_notify after insert or update of verified_at on public.buyer_profiles
  for each row execute function public.buyer_profiles_notify();

------------------------------------------------------------------------------
-- Verify or remove the mark (the guard records who verified)
------------------------------------------------------------------------------
create or replace function public.set_buyer_verified(p_buyer uuid, p_verified boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('buyer_profiles', 'approve') then
    raise exception 'Not allowed to verify buyers' using errcode = '42501';
  end if;
  update public.buyer_profiles
     set verified_at = case when p_verified then coalesce(verified_at, now()) end,
         verified_by = case when p_verified then coalesce(verified_by, auth.uid()) end
   where profile_id = p_buyer;
  if not found then
    raise exception 'Buyer profile not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.set_buyer_verified(uuid, boolean) from public, anon;
grant execute on function public.set_buyer_verified(uuid, boolean) to authenticated;
