-- Phase 5: farm finance (FR-FIN-04, FR-FIN-06).
--
-- Expenses, harvests, sales, loans and repayments belong to a farmer, and
-- visibility follows the farmer like farms do. Each module has its own
-- permission (expenses, harvests, loans); the profit and loss view reads
-- expenses and sales through their own policies.
--
-- A season is free text (for example "2026" or "2025/26 Masika"). When left
-- empty it becomes the year of the record's date.

-- Copies the farmer from the farm when a farm is given, fills the crop from
-- the farm and the season from the date, and keeps who created the row.
create or replace function public.finance_row_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_farm public.farm_plots;
  v_date date;
  v_row jsonb := to_jsonb(new);
begin
  if v_row ? 'farm_id' and new.farm_id is not null then
    select * into v_farm from public.farm_plots where id = new.farm_id and deleted_at is null;
    if v_farm.id is null then
      raise exception 'Farm not found' using errcode = 'P0002';
    end if;
    new.farmer_id := v_farm.farmer_id;
    if v_row ? 'crop' and new.crop is null then
      new.crop := v_farm.crop;
    end if;
  end if;

  v_date := coalesce((v_row ->> 'spent_on')::date, (v_row ->> 'harvested_on')::date, (v_row ->> 'sold_on')::date);
  if v_date is not null and v_date > current_date + 1 then
    raise exception 'The date cannot be in the future' using errcode = '22023';
  end if;
  if v_row ? 'season' and nullif(trim(coalesce(new.season, '')), '') is null and v_date is not null then
    new.season := to_char(v_date, 'YYYY');
  end if;

  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

------------------------------------------------------------------------------
-- Expenses
create table public.farm_expenses (
  id           uuid primary key default gen_random_uuid(),
  client_uuid  uuid unique,
  farmer_id    uuid not null references public.farmers (id),
  farm_id      uuid references public.farm_plots (id),
  crop         text references public.crops (code),
  season       text check (season is null or length(season) <= 20),
  spent_on     date not null,
  category     text not null check (category in (
                 'seed', 'fertilizer', 'pesticide', 'labour', 'irrigation', 'transport',
                 'equipment', 'land', 'storage', 'other')),
  amount_tzs   numeric(14, 2) not null check (amount_tzs > 0),
  description  text check (description is null or length(description) <= 200),
  notes        text check (notes is null or length(notes) <= 1000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  deleted_at   timestamptz
);

create index farm_expenses_farmer_idx on public.farm_expenses (farmer_id, spent_on desc);
create index farm_expenses_farm_idx on public.farm_expenses (farm_id);

------------------------------------------------------------------------------
-- Harvests and sales
create table public.harvests (
  id            uuid primary key default gen_random_uuid(),
  client_uuid   uuid unique,
  farmer_id     uuid not null references public.farmers (id),
  farm_id       uuid not null references public.farm_plots (id),
  crop          text references public.crops (code),
  season        text check (season is null or length(season) <= 20),
  harvested_on  date not null,
  quantity      numeric(12, 2) not null check (quantity > 0),
  unit          text not null check (unit in ('kg', 'bags', 'tonnes', 'crates', 'bunches', 'pieces', 'litres')),
  grade         text check (grade is null or length(grade) <= 40),
  notes         text check (notes is null or length(notes) <= 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) default auth.uid(),
  deleted_at    timestamptz
);

create index harvests_farmer_idx on public.harvests (farmer_id, harvested_on desc);
create index harvests_farm_idx on public.harvests (farm_id);

create table public.harvest_sales (
  id              uuid primary key default gen_random_uuid(),
  client_uuid     uuid unique,
  farmer_id       uuid not null references public.farmers (id),
  farm_id         uuid references public.farm_plots (id),
  harvest_id      uuid references public.harvests (id) on delete set null,
  crop            text references public.crops (code),
  season          text check (season is null or length(season) <= 20),
  sold_on         date not null,
  quantity        numeric(12, 2) not null check (quantity > 0),
  unit            text not null check (unit in ('kg', 'bags', 'tonnes', 'crates', 'bunches', 'pieces', 'litres')),
  unit_price_tzs  numeric(14, 2) not null check (unit_price_tzs >= 0),
  amount_tzs      numeric(16, 2) generated always as (round(quantity * unit_price_tzs, 2)) stored,
  buyer           text check (buyer is null or length(buyer) <= 120),
  payment_method  text check (payment_method is null or payment_method in ('cash', 'mobile_money', 'bank', 'credit', 'other')),
  notes           text check (notes is null or length(notes) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references auth.users (id) default auth.uid(),
  deleted_at      timestamptz
);

create index harvest_sales_farmer_idx on public.harvest_sales (farmer_id, sold_on desc);
create index harvest_sales_harvest_idx on public.harvest_sales (harvest_id);

-- A sale of a harvest takes the farm, crop and season from it.
create or replace function public.harvest_sale_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_h public.harvests;
begin
  if new.harvest_id is not null then
    select * into v_h from public.harvests where id = new.harvest_id and deleted_at is null;
    if v_h.id is null then
      raise exception 'Harvest not found' using errcode = 'P0002';
    end if;
    new.farm_id := v_h.farm_id;
    new.crop := coalesce(new.crop, v_h.crop);
    new.season := coalesce(nullif(trim(coalesce(new.season, '')), ''), v_h.season);
  end if;
  return new;
end;
$$;

create trigger harvest_sales_link before insert or update on public.harvest_sales
  for each row execute function public.harvest_sale_link();

------------------------------------------------------------------------------
-- Loans and repayments
create table public.loans (
  id                 uuid primary key default gen_random_uuid(),
  client_uuid        uuid unique,
  loan_code          text not null unique,
  farmer_id          uuid not null references public.farmers (id),
  lender_type        text not null check (lender_type in (
                       'bank', 'microfinance', 'sacco', 'vicoba', 'input_credit', 'government', 'family', 'other')),
  lender_name        text not null check (length(lender_name) between 1 and 120),
  purpose            text check (purpose is null or length(purpose) <= 200),
  principal_tzs      numeric(14, 2) not null check (principal_tzs > 0),
  interest_rate_pct  numeric(6, 2) not null default 0 check (interest_rate_pct between 0 and 200),
  -- Flat interest over the whole loan.
  total_due_tzs      numeric(16, 2) generated always as (round(principal_tzs * (1 + interest_rate_pct / 100), 2)) stored,
  issued_on          date not null,
  due_on             date,
  status             text not null default 'active' check (status in ('active', 'repaid', 'defaulted', 'written_off')),
  notes              text check (notes is null or length(notes) <= 1000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references auth.users (id) default auth.uid(),
  deleted_at         timestamptz,
  check (due_on is null or due_on >= issued_on)
);

create index loans_farmer_idx on public.loans (farmer_id);
create sequence public.loan_code_seq;

create or replace function public.loan_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.loan_code := 'HF-L-' || lpad(nextval('public.loan_code_seq')::text, 6, '0');
  else
    new.loan_code := old.loan_code;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.issued_on > current_date + 1 then
    raise exception 'The issue date cannot be in the future' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger loans_prepare before insert or update on public.loans
  for each row execute function public.loan_prepare();

create table public.loan_repayments (
  id           uuid primary key default gen_random_uuid(),
  client_uuid  uuid unique,
  loan_id      uuid not null references public.loans (id) on delete cascade,
  paid_on      date not null,
  amount_tzs   numeric(14, 2) not null check (amount_tzs > 0),
  method       text check (method is null or method in ('cash', 'mobile_money', 'bank', 'deduction', 'other')),
  reference    text check (reference is null or length(reference) <= 80),
  notes        text check (notes is null or length(notes) <= 500),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid()
);

create index loan_repayments_loan_idx on public.loan_repayments (loan_id, paid_on desc);

-- A loan paid in full becomes repaid; removing a payment reopens it.
create or replace function public.loan_repayment_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan uuid := coalesce(new.loan_id, old.loan_id);
  v_paid numeric;
begin
  if tg_op <> 'DELETE' and new.paid_on > current_date + 1 then
    raise exception 'The payment date cannot be in the future' using errcode = '22023';
  end if;
  select coalesce(sum(amount_tzs), 0) into v_paid from public.loan_repayments where loan_id = v_loan;
  update public.loans l
     set status = case
                    when v_paid >= l.total_due_tzs and l.status = 'active' then 'repaid'
                    when v_paid < l.total_due_tzs and l.status = 'repaid' then 'active'
                    else l.status
                  end
   where l.id = v_loan;
  return null;
end;
$$;

create trigger loan_repayments_sync after insert or update or delete on public.loan_repayments
  for each row execute function public.loan_repayment_sync();

create or replace function public.can_access_loan(p_loan_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.can_access_farmer(l.farmer_id, p_action, 'loans')
    from public.loans l where l.id = p_loan_id and l.deleted_at is null
  ), false);
$$;

------------------------------------------------------------------------------
-- Triggers, policies and audit for the farmer-scoped tables.
do $$
declare
  r record;
begin
  for r in select * from (values
      ('farm_expenses', 'expenses'),
      ('harvests', 'harvests'),
      ('harvest_sales', 'harvests'),
      ('loans', 'loans')) as v(tbl, module)
  loop
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s
                      for each row execute function public.set_updated_at()', r.tbl);
    if r.tbl <> 'loans' then
      execute format('create trigger %1$s_prepare before insert or update on public.%1$s
                        for each row execute function public.finance_row_prepare()', r.tbl);
    end if;
    execute format('alter table public.%1$s enable row level security', r.tbl);
    execute format($p$create policy %1$s_select on public.%1$s for select to authenticated
      using ((deleted_at is null and public.can_access_farmer(farmer_id, 'view', %2$L))
             or (deleted_at is not null and public.permission_scope(%2$L, 'delete') = 'all'))$p$, r.tbl, r.module);
    execute format($p$create policy %1$s_insert on public.%1$s for insert to authenticated
      with check (public.can_access_farmer(farmer_id, 'create', %2$L))$p$, r.tbl, r.module);
    execute format($p$create policy %1$s_update on public.%1$s for update to authenticated
      using (public.can_access_farmer(farmer_id, 'edit', %2$L) or public.can_access_farmer(farmer_id, 'delete', %2$L))
      with check (public.can_access_farmer(farmer_id, 'edit', %2$L) or public.can_access_farmer(farmer_id, 'delete', %2$L))$p$,
      r.tbl, r.module);
    execute format('grant select, insert, update on public.%1$s to authenticated', r.tbl);
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                      for each row execute function public.audit_row_change()', r.tbl);
  end loop;
end
$$;

alter table public.loan_repayments enable row level security;
create policy loan_repayments_select on public.loan_repayments for select to authenticated
  using (public.can_access_loan(loan_id, 'view'));
create policy loan_repayments_insert on public.loan_repayments for insert to authenticated
  with check (public.can_access_loan(loan_id, 'edit') or public.can_access_loan(loan_id, 'create'));
create policy loan_repayments_delete on public.loan_repayments for delete to authenticated
  using (public.can_access_loan(loan_id, 'edit'));
grant select, insert, delete on public.loan_repayments to authenticated;
create trigger loan_repayments_audit after insert or update or delete on public.loan_repayments
  for each row execute function public.audit_row_change();

------------------------------------------------------------------------------
-- List views (security_invoker keeps each table's policies).
create view public.farm_expenses_list with (security_invoker = true) as
select e.*, fp.farm_code, fp.name as farm_name, f.farmer_code, f.full_name as farmer_name, f.region_id,
       r.name as region_name
from public.farm_expenses e
join public.farmers f on f.id = e.farmer_id
left join public.farm_plots fp on fp.id = e.farm_id
left join public.regions r on r.id = f.region_id;

create view public.harvests_list with (security_invoker = true) as
select h.*, fp.farm_code, fp.name as farm_name, f.farmer_code, f.full_name as farmer_name, f.region_id,
       r.name as region_name,
       coalesce((select sum(s.quantity) from public.harvest_sales s
                 where s.harvest_id = h.id and s.deleted_at is null and s.unit = h.unit), 0) as sold_quantity,
       coalesce((select sum(s.amount_tzs) from public.harvest_sales s
                 where s.harvest_id = h.id and s.deleted_at is null), 0) as sold_amount_tzs
from public.harvests h
join public.farmers f on f.id = h.farmer_id
join public.farm_plots fp on fp.id = h.farm_id
left join public.regions r on r.id = f.region_id;

create view public.harvest_sales_list with (security_invoker = true) as
select s.*, fp.farm_code, f.farmer_code, f.full_name as farmer_name, f.region_id, r.name as region_name,
       h.harvested_on
from public.harvest_sales s
join public.farmers f on f.id = s.farmer_id
left join public.farm_plots fp on fp.id = s.farm_id
left join public.harvests h on h.id = s.harvest_id
left join public.regions r on r.id = f.region_id;

create view public.loans_list with (security_invoker = true) as
select l.*, f.farmer_code, f.full_name as farmer_name, f.region_id, r.name as region_name,
       coalesce(p.paid, 0) as paid_tzs,
       greatest(l.total_due_tzs - coalesce(p.paid, 0), 0) as balance_tzs,
       p.last_paid_on,
       (l.status = 'active' and l.due_on is not null and l.due_on < current_date
        and coalesce(p.paid, 0) < l.total_due_tzs) as is_overdue
from public.loans l
join public.farmers f on f.id = l.farmer_id
left join public.regions r on r.id = f.region_id
left join lateral (
  select sum(amount_tzs) as paid, max(paid_on) as last_paid_on
  from public.loan_repayments where loan_id = l.id
) p on true;

-- Profit and loss per farmer, farm, crop and season.
create view public.finance_pnl with (security_invoker = true) as
with lines as (
  select farmer_id, farm_id, crop, season, amount_tzs as expense_tzs, 0::numeric as income_tzs
  from public.farm_expenses where deleted_at is null
  union all
  select farmer_id, farm_id, crop, season, 0, amount_tzs
  from public.harvest_sales where deleted_at is null
)
select
  md5(concat_ws('|', l.farmer_id, l.farm_id, l.crop, l.season)) as id,
  l.farmer_id, l.farm_id, l.crop, l.season,
  f.farmer_code, f.full_name as farmer_name, f.region_id, r.name as region_name,
  fp.farm_code,
  sum(l.expense_tzs) as expense_tzs,
  sum(l.income_tzs) as income_tzs,
  sum(l.income_tzs) - sum(l.expense_tzs) as profit_tzs
from lines l
join public.farmers f on f.id = l.farmer_id
left join public.farm_plots fp on fp.id = l.farm_id
left join public.regions r on r.id = f.region_id
group by l.farmer_id, l.farm_id, l.crop, l.season, f.farmer_code, f.full_name, f.region_id, r.name, fp.farm_code;

grant select on public.farm_expenses_list, public.harvests_list, public.harvest_sales_list,
  public.loans_list, public.finance_pnl to authenticated;
