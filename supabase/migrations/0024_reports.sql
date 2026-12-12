-- Phase 6: management dashboard and report builder (FR-KNW-05).
--
-- A saved report is a dataset (one of the web app's exportable lists) with
-- chosen filters, sort and columns. Running it reads the list with the
-- user's own permissions, so a shared report never shows more than the
-- reader may see.

create table public.saved_reports (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(trim(name)) between 2 and 120),
  description  text check (description is null or length(description) <= 500),
  dataset      text not null check (dataset ~ '^[a-z0-9-]{2,60}$'),
  filters      jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object'),
  search       text check (search is null or length(search) <= 200),
  sort         jsonb check (sort is null or jsonb_typeof(sort) = 'object'),
  columns      text[] not null default '{}',
  shared       boolean not null default false,
  owner_id     uuid not null references public.profiles (id) default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index saved_reports_owner_idx on public.saved_reports (owner_id);

create trigger saved_reports_set_updated_at before update on public.saved_reports
  for each row execute function public.set_updated_at();

create or replace function public.saved_report_prepare()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.owner_id := coalesce(auth.uid(), new.owner_id);
  else
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger saved_reports_prepare before insert or update on public.saved_reports
  for each row execute function public.saved_report_prepare();

alter table public.saved_reports enable row level security;

create policy saved_reports_select on public.saved_reports for select to authenticated
  using (public.has_permission('reports', 'view') and (owner_id = auth.uid() or shared));
create policy saved_reports_insert on public.saved_reports for insert to authenticated
  with check (public.has_permission('reports', 'create') and owner_id = auth.uid());
create policy saved_reports_update on public.saved_reports for update to authenticated
  using (owner_id = auth.uid() or public.permission_scope('reports', 'edit') = 'all')
  with check (owner_id = auth.uid() or public.permission_scope('reports', 'edit') = 'all');
create policy saved_reports_delete on public.saved_reports for delete to authenticated
  using (owner_id = auth.uid() or public.permission_scope('reports', 'delete') = 'all');

grant select, insert, update, delete on public.saved_reports to authenticated;

create trigger saved_reports_audit after insert or update or delete on public.saved_reports
  for each row execute function public.audit_row_change();

create view public.saved_reports_list with (security_invoker = true) as
select s.*, p.full_name as owner_name
from public.saved_reports s
left join public.profiles p on p.id = s.owner_id;

grant select on public.saved_reports_list to authenticated;

-- Headline figures for the management dashboard. Runs with the caller's
-- rights, so every number only counts rows the caller may see.
create or replace function public.dashboard_stats(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_from date := coalesce(p_from, '1900-01-01'::date);
  v_to date := coalesce(p_to, current_date + 1);
  v jsonb := '{}'::jsonb;
begin
  v := v || jsonb_build_object(
    'farmers', (select count(*) from public.farmers where deleted_at is null and created_at::date between v_from and v_to),
    'farmers_female', (select count(*) from public.farmers where deleted_at is null and gender = 'female'
                         and created_at::date between v_from and v_to),
    'farms', (select count(*) from public.farm_plots where deleted_at is null and created_at::date between v_from and v_to),
    'hectares', (select coalesce(round(sum(size_ha), 1), 0) from public.farm_plots
                   where deleted_at is null and created_at::date between v_from and v_to),
    'samples', (select count(*) from public.soil_samples where created_at::date between v_from and v_to),
    'recommendations', (select count(*) from public.recommendations where status = 'approved'
                          and created_at::date between v_from and v_to),
    'pest_scans', (select count(*) from public.pest_scans where created_at::date between v_from and v_to),
    'activities', (select count(*) from public.farm_activities where deleted_at is null and done_on between v_from and v_to),
    'orders', (select count(*) from public.orders where placed_at::date between v_from and v_to),
    'orders_value', (select coalesce(sum(total_tzs), 0) from public.orders where status = 'completed'
                       and placed_at::date between v_from and v_to),
    'sales_value', (select coalesce(sum(amount_tzs), 0) from public.harvest_sales where deleted_at is null
                      and sold_on between v_from and v_to),
    'loans_outstanding', (select coalesce(sum(balance_tzs), 0) from public.loans_list where status = 'active' and deleted_at is null),
    'trainings', (select count(*) from public.trainings where deleted_at is null and status = 'done'
                    and starts_at::date between v_from and v_to),
    'trained_farmers', (select count(distinct a.farmer_id) from public.training_attendance a
                          join public.trainings t on t.id = a.training_id
                          where a.attended and t.starts_at::date between v_from and v_to),
    'tickets_open', (select count(*) from public.support_tickets where deleted_at is null and status <> 'resolved'),
    'linked_farmers', (select count(distinct farmer_id) from public.linkage_requests where status = 'consented')
  );
  v := v || jsonb_build_object(
    'farmers_by_region', coalesce((
      select jsonb_agg(jsonb_build_object('region', r.name, 'count', x.n) order by x.n desc)
      from (select region_id, count(*) n from public.farmers where deleted_at is null
              and created_at::date between v_from and v_to group by region_id) x
      left join public.regions r on r.id = x.region_id), '[]'::jsonb),
    'farms_by_crop', coalesce((
      select jsonb_agg(jsonb_build_object('crop', x.crop, 'count', x.n, 'hectares', x.ha) order by x.n desc)
      from (select crop, count(*) n, round(sum(size_ha), 1) ha from public.farm_plots where deleted_at is null
              and created_at::date between v_from and v_to group by crop) x), '[]'::jsonb),
    'registrations_by_month', coalesce((
      select jsonb_agg(jsonb_build_object('month', x.m, 'count', x.n) order by x.m)
      from (select to_char(date_trunc('month', created_at), 'YYYY-MM') m, count(*) n from public.farmers
              where deleted_at is null and created_at >= date_trunc('month', current_date) - interval '11 months'
              group by 1) x), '[]'::jsonb)
  );
  return v;
end;
$$;

grant execute on function public.dashboard_stats(date, date) to authenticated;
