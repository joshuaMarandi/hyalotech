-- 0009 List views for the dashboard tables and exports.
-- security_invoker = true: the caller's RLS applies to every table read by
-- the view, so a view never shows more than the base tables would.

create view public.farmers_list with (security_invoker = true) as
select
  f.id, f.farmer_code, f.client_uuid, f.profile_id, f.full_name, f.gender, f.birth_year, f.phone,
  f.region_id, f.district_id, f.ward_id, f.village_id, f.crops, f.language, f.photo_path, f.status,
  f.created_at, f.updated_at, f.created_by, f.deleted_at,
  r.name as region_name,
  d.name as district_name,
  w.name as ward_name,
  v.name as village_name,
  (select count(*)::integer from public.farm_plots fp where fp.farmer_id = f.id and fp.deleted_at is null) as farm_count,
  (select coalesce(sum(fp.size_ha), 0) from public.farm_plots fp where fp.farmer_id = f.id and fp.deleted_at is null) as total_ha,
  coalesce(oa.officer_ids, '{}') as officer_ids,
  oa.officer_names
from public.farmers f
left join public.regions r on r.id = f.region_id
left join public.districts d on d.id = f.district_id
left join public.wards w on w.id = f.ward_id
left join public.villages v on v.id = f.village_id
left join lateral (
  select array_agg(fo.id order by a.starts_on) as officer_ids,
         string_agg(coalesce(nullif(p.full_name, ''), p.email::text), ', ' order by a.starts_on) as officer_names
  from public.officer_assignments a
  join public.field_officers fo on fo.id = a.officer_id
  left join public.profiles p on p.id = fo.profile_id
  where a.farmer_id = f.id and a.ends_on is null
) oa on true;

create view public.farm_plots_list with (security_invoker = true) as
select
  fp.id, fp.farm_code, fp.client_uuid, fp.farmer_id, fp.name, fp.crop, fp.size_ha, fp.lat, fp.lng,
  fp.gps_accuracy_m, fp.boundary, fp.boundary_area_ha, fp.ownership, fp.ownership_notes,
  fp.region_id, fp.district_id, fp.ward_id, fp.village_id,
  fp.created_at, fp.updated_at, fp.created_by, fp.deleted_at,
  f.farmer_code, f.full_name as farmer_name, f.phone as farmer_phone,
  c.name_en as crop_name_en, c.name_sw as crop_name_sw,
  r.name as region_name,
  d.name as district_name,
  w.name as ward_name,
  v.name as village_name,
  (select count(*)::integer from public.farm_photos ph where ph.farm_id = fp.id) as photo_count,
  coalesce((select array_agg(a.officer_id) from public.officer_assignments a
            where a.farmer_id = fp.farmer_id and a.ends_on is null), '{}') as officer_ids
from public.farm_plots fp
join public.farmers f on f.id = fp.farmer_id
left join public.crops c on c.code = fp.crop
left join public.regions r on r.id = fp.region_id
left join public.districts d on d.id = fp.district_id
left join public.wards w on w.id = fp.ward_id
left join public.villages v on v.id = fp.village_id;

create view public.users_list with (security_invoker = true) as
select
  p.id, p.full_name, p.email, p.phone, p.role_id, p.region_id, p.language, p.is_active,
  p.last_seen_at, p.created_at, p.updated_at, p.deleted_at,
  r.key as role_key, r.name as role_name,
  g.name as region_name
from public.profiles p
join public.roles r on r.id = p.role_id
left join public.regions g on g.id = p.region_id;

create view public.field_officers_list with (security_invoker = true) as
select
  fo.id, fo.profile_id, fo.employee_no, fo.region_id, fo.district_id, fo.is_active,
  fo.created_at, fo.updated_at,
  p.full_name, p.email, p.phone,
  r.name as region_name,
  d.name as district_name,
  (select count(*)::integer from public.officer_assignments a where a.officer_id = fo.id and a.ends_on is null) as farmer_count
from public.field_officers fo
join public.profiles p on p.id = fo.profile_id
left join public.regions r on r.id = fo.region_id
left join public.districts d on d.id = fo.district_id;

create view public.audit_logs_list with (security_invoker = true) as
select
  a.id, a.table_name, a.record_id, a.action, a.actor_id, a.old_data, a.new_data, a.created_at,
  coalesce(nullif(p.full_name, ''), p.email::text) as actor_name
from public.audit_logs a
left join public.profiles p on p.id = a.actor_id;

grant select on public.farmers_list, public.farm_plots_list, public.users_list,
  public.field_officers_list, public.audit_logs_list to authenticated;
revoke all on public.farmers_list, public.farm_plots_list, public.users_list,
  public.field_officers_list, public.audit_logs_list from anon;
