-- Dashboard figures for the page date filter (client change requests, Part 0).
-- Counts of records created or dated within [p_from, p_to]; a missing bound
-- means open-ended. Security invoker: RLS limits every count to what the
-- caller may see, as for dashboard_summary.

create or replace function public.dashboard_period(p_from date default null, p_to date default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with b as (
    select coalesce(p_from, '-infinity'::date)::timestamptz as lo,
           case when p_to is null then 'infinity'::timestamptz else (p_to + 1)::timestamptz end as hi,
           coalesce(p_from, '-infinity'::date) as dlo,
           coalesce(p_to, 'infinity'::date) as dhi
  )
  select jsonb_build_object(
    'farmers', (select count(*) from public.farmers, b where deleted_at is null and created_at >= b.lo and created_at < b.hi),
    'farms', (select count(*) from public.farm_plots, b where deleted_at is null and created_at >= b.lo and created_at < b.hi),
    'responses', (select count(*) from public.survey_responses, b where deleted_at is null and submitted_at >= b.lo and submitted_at < b.hi),
    'samples', (select count(*) from public.soil_samples, b where deleted_at is null and sampled_on between b.dlo and b.dhi),
    'scans', (select count(*) from public.pest_scans, b where deleted_at is null and created_at >= b.lo and created_at < b.hi),
    'activities', (select count(*) from public.farm_activities, b where deleted_at is null and done_on between b.dlo and b.dhi)
  );
$$;

revoke all on function public.dashboard_period(date, date) from public, anon;
grant execute on function public.dashboard_period(date, date) to authenticated;
