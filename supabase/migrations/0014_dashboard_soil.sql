-- 0014 Dashboard summary with soil figures: samples by lab stage,
-- recommendations waiting for approval and pest scans waiting for review.
-- Same function as 0011 plus the 'soil', 'recommendations' and 'scans' keys;
-- RLS still limits every count to what the caller may see.

create or replace function public.dashboard_summary()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with
  f as (select id, gender, region_id, status, created_at from public.farmers where deleted_at is null),
  p as (select id, crop, size_ha, boundary from public.farm_plots where deleted_at is null),
  r as (select id, region_id, validation_status, submitted_at from public.survey_responses where deleted_at is null),
  a as (select id, status, due_on from public.survey_assignments),
  ss as (select status from public.soil_samples where deleted_at is null),
  months as (
    select generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month')::date as m
  ),
  days as (
    select generate_series(current_date - 13, current_date, interval '1 day')::date as d
  )
  select jsonb_build_object(
    'generated_at', now(),
    'farmers', jsonb_build_object(
      'total', (select count(*) from f),
      'active', (select count(*) from f where status = 'active'),
      'last_30_days', (select count(*) from f where created_at >= now() - interval '30 days'),
      'female', (select count(*) from f where gender = 'female'),
      'male', (select count(*) from f where gender = 'male'),
      'gender_unknown', (select count(*) from f where gender is null),
      'by_region', coalesce((
        select jsonb_agg(jsonb_build_object('name', x.name, 'count', x.n) order by x.n desc, x.name)
        from (select rg.name, count(*) as n from f join public.regions rg on rg.id = f.region_id group by rg.name) x
      ), '[]'::jsonb),
      'by_month', (
        select jsonb_agg(jsonb_build_object('month', to_char(months.m, 'YYYY-MM'), 'count',
          (select count(*) from f where date_trunc('month', f.created_at)::date = months.m)) order by months.m)
        from months
      )
    ),
    'farms', jsonb_build_object(
      'total', (select count(*) from p),
      'mapped', (select count(*) from p where boundary is not null),
      'area_ha', coalesce((select round(sum(size_ha)::numeric, 1) from p), 0),
      'by_crop', coalesce((
        select jsonb_agg(jsonb_build_object('code', x.crop, 'name_en', coalesce(c.name_en, x.crop), 'name_sw', coalesce(c.name_sw, x.crop),
                                            'count', x.n, 'area_ha', x.ha) order by x.n desc, x.crop)
        from (select crop, count(*) as n, round(sum(size_ha)::numeric, 1) as ha from p where crop is not null group by crop) x
        left join public.crops c on c.code = x.crop
      ), '[]'::jsonb)
    ),
    'officers', jsonb_build_object(
      'active', (select count(*) from public.field_officers where is_active)
    ),
    'responses', jsonb_build_object(
      'total', (select count(*) from r),
      'pending', (select count(*) from r where validation_status = 'pending'),
      'valid', (select count(*) from r where validation_status = 'valid'),
      'needs_correction', (select count(*) from r where validation_status = 'needs_correction'),
      'last_7_days', (select count(*) from r where submitted_at >= now() - interval '7 days'),
      'by_day', (
        select jsonb_agg(jsonb_build_object('day', to_char(days.d, 'YYYY-MM-DD'), 'count',
          (select count(*) from r where r.submitted_at::date = days.d)) order by days.d)
        from days
      )
    ),
    'assignments', jsonb_build_object(
      'open', (select count(*) from a where status in ('pending', 'in_progress')),
      'overdue', (select count(*) from a where status in ('pending', 'in_progress') and due_on < current_date),
      'completed', (select count(*) from a where status = 'completed')
    ),
    'surveys', jsonb_build_object(
      'published', (select count(*) from public.surveys where status = 'published' and deleted_at is null)
    ),
    'soil', jsonb_build_object(
      'total', (select count(*) from ss),
      'collected', (select count(*) from ss where status = 'collected'),
      'in_lab', (select count(*) from ss where status in ('dispatched', 'received', 'in_analysis')),
      'awaiting_approval', (select count(*) from ss where status in ('results_uploaded', 'verified')),
      'approved', (select count(*) from ss where status = 'approved'),
      'by_status', (
        select jsonb_agg(jsonb_build_object('status', st, 'count', (select count(*) from ss where ss.status = st)) order by ord)
        from unnest(array['collected', 'dispatched', 'received', 'in_analysis', 'results_uploaded', 'verified', 'approved'])
             with ordinality as u(st, ord)
      )
    ),
    'recommendations', jsonb_build_object(
      'in_review', (select count(*) from public.recommendations where status in ('draft', 'in_review') and deleted_at is null),
      'approved', (select count(*) from public.recommendations where status = 'approved' and deleted_at is null)
    ),
    'scans', jsonb_build_object(
      'needs_review', (select count(*) from public.pest_scans where status = 'needs_review' and deleted_at is null),
      'last_30_days', (select count(*) from public.pest_scans where created_at >= now() - interval '30 days' and deleted_at is null)
    )
  );
$$;

revoke all on function public.dashboard_summary() from public, anon;
grant execute on function public.dashboard_summary() to authenticated;
