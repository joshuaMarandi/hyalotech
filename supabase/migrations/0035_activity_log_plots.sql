-- Part 8: farm activity log
-- The log table shows Date, Activity, Farmer, Farm, Plot size and Labour used.
-- Each activity now names its plot (the "Whole farm" plot when none is chosen)
-- and how many workers did it; cost stays under Expenses.

alter table public.farm_activities
  add column plot_id        uuid references public.plots (id),
  add column labour_workers integer check (labour_workers is null or labour_workers between 0 and 10000);

create index farm_activities_plot_idx on public.farm_activities (plot_id);

-- Existing activities: the farm's whole-farm plot, without touching updated_at or the audit log.
alter table public.farm_activities disable trigger user;
update public.farm_activities a set plot_id = p.id
  from public.plots p
 where p.farm_id = a.farm_id and p.is_whole_farm and a.plot_id is null;
alter table public.farm_activities enable trigger user;

create or replace function public.farm_activities_plot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.plot_id is null or (tg_op = 'UPDATE' and new.farm_id is distinct from old.farm_id and new.plot_id = old.plot_id) then
    select id into new.plot_id from public.plots where farm_id = new.farm_id and is_whole_farm;
  elsif not exists (select 1 from public.plots where id = new.plot_id and farm_id = new.farm_id and deleted_at is null) then
    raise exception 'The plot does not belong to this farm' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger farm_activities_plot before insert or update of plot_id, farm_id on public.farm_activities
  for each row execute function public.farm_activities_plot();

-- Plot size: the plot's own area, or for the whole farm the mapped area, else the recorded size.
create or replace view public.farm_activities_list with (security_invoker = true) as
select
  a.id, a.client_uuid, a.farm_id, a.farmer_id, a.activity_type, a.done_on, a.crop,
  a.recommendation_id, a.calendar_entry_id, a.product, a.quantity, a.unit, a.area_ha,
  a.labour_days, a.notes, a.created_at, a.updated_at, a.created_by, a.deleted_at,
  fp.farm_code, fp.name as farm_name,
  f.farmer_code, f.full_name as farmer_name, f.region_id,
  r.name as region_name,
  c.name_en as crop_name_en, c.name_sw as crop_name_sw,
  rec.rec_code,
  cal.activity as calendar_activity, cal.due_on as calendar_due_on,
  (select count(*)::integer from public.farm_activity_photos ph where ph.activity_id = a.id) as photo_count,
  a.plot_id, pl.name as plot_name, coalesce(pl.is_whole_farm, true) as plot_is_whole_farm,
  coalesce(pl.area_ha, case when pl.id is null or pl.is_whole_farm then coalesce(fp.boundary_area_ha, fp.size_ha) end) as plot_size_ha,
  a.labour_workers
from public.farm_activities a
join public.farm_plots fp on fp.id = a.farm_id
join public.farmers f on f.id = a.farmer_id
left join public.plots pl on pl.id = a.plot_id
left join public.regions r on r.id = f.region_id
left join public.crops c on c.code = a.crop
left join public.recommendations rec on rec.id = a.recommendation_id
left join public.application_calendar cal on cal.id = a.calendar_entry_id;
