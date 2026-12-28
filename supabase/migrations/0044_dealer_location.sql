-- Agro dealer location (client change list, section 9): how the shop's point was taken and how
-- accurate it was, shown on the form and the map of all shops.
alter table public.agro_dealers
  add column gps_accuracy_m  numeric(8, 1) check (gps_accuracy_m is null or gps_accuracy_m >= 0),
  add column location_source text check (location_source is null or location_source in ('gps', 'map', 'address'));

-- The list view selects d.*, so it is rebuilt to include the new columns.
drop view public.agro_dealers_list;
create view public.agro_dealers_list with (security_invoker = true) as
select d.*, r.name as region_name, di.name as district_name, pr.full_name as owner_name,
       (select count(*)::integer from public.dealer_products dp where dp.dealer_id = d.id and dp.deleted_at is null) as product_count
from public.agro_dealers d
left join public.regions r on r.id = d.region_id
left join public.districts di on di.id = d.district_id
left join public.profiles pr on pr.id = d.owner_profile_id;
revoke all on public.agro_dealers_list from anon;
grant select on public.agro_dealers_list to authenticated;
