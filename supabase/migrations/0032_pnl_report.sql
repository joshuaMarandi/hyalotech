-- Part 5: farmer profit and loss.
--
-- One function gives the screen, the PDF and the Excel file the same figures.
-- It runs as the caller, so each table's own policies decide what is counted
-- (expenses, harvests and sales, loans).
--
-- Rules:
-- * Profit or loss = sales revenue - expenses. Nothing is entered by hand.
-- * Revenue is the value of sales; money received and money still owed are
--   shown apart. Unsold stock is not revenue: it is reported in kg only.
-- * Loan principal is neither income nor expense. Loan interest is an
--   expense: each repayment carries interest in proportion to the loan's
--   interest share of the total due, dated when it was paid.
-- * Expenses saved for the whole farm (no plot) stay at farm level and are
--   never split across plots or crops; in the plot and crop breakdowns they
--   form their own "whole farm" line. Expenses and interest not tied to a
--   farm form a "not for one farm" line.

create or replace function public.finance_pnl_report(
  p_from date default null,
  p_to date default null,
  p_farmer uuid default null,
  p_farm uuid default null,
  p_crop text default null,
  p_season text default null,
  p_region integer default null
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with
farmers_in as (
  select f.id from public.farmers f
  where (p_farmer is null or f.id = p_farmer) and (p_region is null or f.region_id = p_region)
),
lines as (
  -- Expenses
  select 'expense'::text as kind, e.spent_on as on_date, e.farmer_id, e.farm_id, e.plot_id, e.crop, e.season,
         e.category_code, e.amount_tzs as expense, 0::numeric as revenue, 0::numeric as received
  from public.farm_expenses e
  where e.deleted_at is null and e.farmer_id in (select id from farmers_in)
  union all
  -- Sales; the plot comes from the sale or from its harvest batch.
  select 'sale', s.sold_on, s.farmer_id, s.farm_id, coalesce(s.plot_id, h.plot_id), s.crop, s.season,
         null, 0, s.amount_tzs, coalesce(s.amount_paid_tzs, s.amount_tzs)
  from public.harvest_sales s
  left join public.harvests h on h.id = s.harvest_id
  where s.deleted_at is null and s.farmer_id in (select id from farmers_in)
  union all
  -- Interest carried by loan repayments.
  select 'interest', r.paid_on, l.farmer_id, null, null, null, to_char(r.paid_on, 'YYYY'),
         'loan_interest', round(r.amount_tzs * (l.total_due_tzs - l.principal_tzs) / nullif(l.total_due_tzs, 0), 2), 0, 0
  from public.loan_repayments r
  join public.loans l on l.id = r.loan_id
  where l.deleted_at is null and l.total_due_tzs > l.principal_tzs and l.farmer_id in (select id from farmers_in)
),
picked as (
  select * from lines
  where (p_from is null or on_date >= p_from)
    and (p_to is null or on_date <= p_to)
    and (p_farm is null or farm_id = p_farm)
    and (p_crop is null or crop = p_crop)
    and (p_season is null or season = p_season)
),
totals as (
  select coalesce(sum(revenue), 0) as revenue,
         coalesce(sum(received), 0) as received,
         coalesce(sum(expense), 0) as expenses,
         coalesce(sum(expense) filter (where kind = 'interest'), 0) as interest
  from picked
),
-- One row per breakdown line. "whole" = whole farm, "none" = not for one farm.
dims as (
  select 'farm'::text as dim, coalesce(p.farm_id::text, 'none') as key, p.* from picked p
  union all
  select 'plot', case when p.farm_id is null then 'none' when p.plot_id is null then 'whole:' || p.farm_id else p.plot_id::text end, p.* from picked p
  union all
  select 'crop', case when p.farm_id is null then 'none'
                      when p.kind = 'expense' and p.plot_id is null then 'whole'
                      else coalesce(p.crop, 'unknown') end, p.* from picked p
  union all
  select 'season', coalesce(p.season, 'unknown'), p.* from picked p
),
grouped as (
  select d.dim, d.key,
         sum(d.revenue) as revenue, sum(d.received) as received, sum(d.expense) as expenses,
         sum(d.revenue) - sum(d.expense) as net
  from dims d
  group by d.dim, d.key
),
labelled as (
  select g.*,
    case
      when g.key in ('none', 'whole', 'unknown') then null
      when g.dim = 'farm' then (select fp.farm_code || coalesce(' ' || fp.name, '') from public.farm_plots fp where fp.id = g.key::uuid)
      when g.dim = 'plot' and g.key like 'whole:%' then (select fp.farm_code from public.farm_plots fp where fp.id = substr(g.key, 7)::uuid)
      when g.dim = 'plot' then (select fp.farm_code || ' / ' || pl.name from public.plots pl join public.farm_plots fp on fp.id = pl.farm_id where pl.id = g.key::uuid)
      when g.dim = 'crop' then (select c.name_en from public.crops c where c.code = g.key)
      else g.key
    end as label,
    case when g.dim = 'crop' and g.key not in ('none', 'whole', 'unknown') then (select c.name_sw from public.crops c where c.code = g.key) end as label_sw
  from grouped g
),
categories as (
  select coalesce(p.category_code, 'uncategorised') as code, sum(p.expense) as amount
  from picked p where p.kind in ('expense', 'interest')
  group by 1
),
months as (
  select to_char(on_date, 'YYYY-MM') as month, sum(revenue) as revenue, sum(expense) as expenses
  from picked group by 1
),
stock as (
  select h.crop, sum(h.quantity_kg - coalesce(a.sold, 0)) as remaining_kg
  from public.harvests h
  left join lateral (
    select sum(sa.quantity_kg) as sold from public.sale_allocations sa
    join public.harvest_sales s on s.id = sa.sale_id and s.deleted_at is null
    where sa.harvest_id = h.id
  ) a on true
  where h.deleted_at is null and h.quantity_kg is not null and h.farmer_id in (select id from farmers_in)
    and (p_to is null or h.harvested_on <= p_to)
    and (p_farm is null or h.farm_id = p_farm)
    and (p_crop is null or h.crop = p_crop)
    and (p_season is null or h.season = p_season)
  group by h.crop
  having sum(h.quantity_kg - coalesce(a.sold, 0)) > 0
)
select jsonb_build_object(
  'totals', (select jsonb_build_object(
      'revenue', revenue, 'received', received, 'owed', revenue - received, 'expenses', expenses,
      'interest', interest, 'net', revenue - expenses,
      'margin_pct', case when revenue > 0 then round((revenue - expenses) / revenue * 100, 1) end,
      'unsold_kg', (select coalesce(sum(remaining_kg), 0) from stock))
    from totals),
  'breakdown', coalesce((select jsonb_agg(jsonb_build_object(
      'dim', dim, 'key', key, 'label', label, 'label_sw', label_sw,
      'revenue', revenue, 'received', received, 'expenses', expenses, 'net', net,
      'margin_pct', case when revenue > 0 then round(net / revenue * 100, 1) end) order by dim, net desc)
    from labelled), '[]'::jsonb),
  'categories', coalesce((select jsonb_agg(jsonb_build_object(
      'code', c.code, 'name_en', ec.name_en, 'name_sw', ec.name_sw, 'amount', c.amount) order by c.amount desc)
    from categories c left join public.expense_categories ec on ec.code = c.code), '[]'::jsonb),
  'months', coalesce((select jsonb_agg(jsonb_build_object('month', month, 'revenue', revenue, 'expenses', expenses, 'net', revenue - expenses) order by month)
    from months), '[]'::jsonb),
  'stock', coalesce((select jsonb_agg(jsonb_build_object('crop', s.crop, 'name_en', c.name_en, 'name_sw', c.name_sw, 'remaining_kg', s.remaining_kg) order by s.remaining_kg desc)
    from stock s left join public.crops c on c.code = s.crop), '[]'::jsonb)
);
$$;

revoke all on function public.finance_pnl_report(date, date, uuid, uuid, text, text, integer) from public, anon;
grant execute on function public.finance_pnl_report(date, date, uuid, uuid, text, text, integer) to authenticated;
