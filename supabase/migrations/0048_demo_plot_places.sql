-- Demo plots: ward and street picked from the Tanzania Locations API
-- (D-066), linked like farmers' places. The ward and village text stay and
-- keep the names, so plots registered before keep showing where they are.

alter table public.demo_plots
  add column ward_id    integer references public.wards (id),
  add column village_id integer references public.villages (id);

create index demo_plots_ward_idx on public.demo_plots (ward_id) where ward_id is not null;

drop view public.demo_plots_list;
create view public.demo_plots_list with (security_invoker = true) as
select d.*,
       c.name_en as crop_name_en, c.name_sw as crop_name_sw,
       r.name as region_name, di.name as district_name,
       w.api_url as ward_url, vi.api_url as village_url,
       coalesce(nullif(o.full_name, ''), o.email::text) as officer_name,
       ss.sample_code as soil_sample_code,
       round(d.area_m2 / 4046.856, 2) as area_acres,
       round(d.area_m2 / 10000, 4) as area_ha,
       (select count(*)::integer from public.demo_plot_blocks b where b.plot_id = d.id) as block_count,
       (select count(*)::integer from public.demo_plot_visits v where v.plot_id = d.id) as visit_count,
       (select max(v.visited_at)::date from public.demo_plot_visits v where v.plot_id = d.id) as last_visit_on,
       case when d.planted_on is not null and d.status in ('established', 'in_progress')
            then greatest(coalesce((select max(v.visited_at)::date from public.demo_plot_visits v where v.plot_id = d.id), d.planted_on),
                          d.planted_on) + d.visit_interval_days end as next_visit_due,
       (select coalesce(sum(x.amount_tzs), 0) from public.demo_plot_costs x where x.plot_id = d.id) as total_cost_tzs,
       (d.status = 'draft' and d.submitted_at is not null) as awaiting_registration_review,
       (d.status = 'harvested' and d.results_submitted_at is not null) as awaiting_results_review
from public.demo_plots d
left join public.crops c on c.code = d.crop
left join public.regions r on r.id = d.region_id
left join public.districts di on di.id = d.district_id
left join public.wards w on w.id = d.ward_id
left join public.villages vi on vi.id = d.village_id
left join public.profiles o on o.id = d.officer_id
left join public.soil_samples ss on ss.id = d.soil_sample_id;
grant select on public.demo_plots_list to authenticated;
