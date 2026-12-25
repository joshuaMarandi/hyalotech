-- Farmer profit and loss (Part 5).
select tests.set('pfm', tests.create_user('farmer21@hyalo.test', 'farmer')::text);
select tests.set('pfm2', tests.create_user('farmer22@hyalo.test', 'farmer')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Zawadi Kassim', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('pfm')) returning id)
select tests.set('pf1', id::text) from i;
with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Musa Bakari', 'male', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('pfm2')) returning id)
select tests.set('pf2', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('pf1'), 'maize', 2) returning id)
select tests.set('pp1', id::text) from i;
with i as (insert into public.plots (farm_id, name, area_ha) values (tests.get('pp1'), 'North', 1) returning id)
select tests.set('pplot', id::text) from i;

select tests.login(tests.get('pfm'));
-- Expenses: 100,000 on the North plot (seed), 50,000 whole farm (labour), 20,000 not for a farm.
insert into public.farm_expenses (farmer_id, farm_id, plot_id, spent_on, category, amount_tzs)
values (tests.get('pf1'), tests.get('pp1'), tests.get('pplot'), '2026-03-01', 'seed', 100000);
insert into public.farm_expenses (farmer_id, farm_id, spent_on, category, amount_tzs)
values (tests.get('pf1'), tests.get('pp1'), '2026-03-05', 'labour', 50000);
insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs)
values (tests.get('pf1'), '2026-03-06', 'transport', 20000);
-- A harvest of 1,000 kg on the plot, 400 kg sold at 800 with 200,000 paid.
with i as (insert into public.harvests (farmer_id, farm_id, plot_id, harvested_on, quantity, unit)
  values (tests.get('pf1'), tests.get('pp1'), tests.get('pplot'), '2026-06-01', 1000, 'kg') returning id)
select tests.set('ph1', id::text) from i;
select public.save_harvest_sale(
  jsonb_build_object('farmer_id', tests.get('pf1'), 'sold_on', '2026-06-10', 'quantity', 400, 'unit', 'kg', 'unit_price_tzs', 800,
                     'payment_status', 'partial', 'amount_paid_tzs', 200000),
  jsonb_build_array(jsonb_build_object('harvest_id', tests.get('ph1'), 'quantity_kg', 400)));
-- A loan of 100,000 at 10 %: 110,000 due; 55,000 repaid carries 5,000 interest.
with i as (insert into public.loans (farmer_id, lender_type, lender_name, principal_tzs, interest_rate_pct, issued_on, loan_code)
  values (tests.get('pf1'), 'sacco', 'Kilosa SACCO', 100000, 10, '2026-02-01', '') returning id)
select tests.set('pl1', id::text) from i;
insert into public.loan_repayments (loan_id, paid_on, amount_tzs) values (tests.get('pl1'), '2026-07-01', 55000);

select tests.set('pr', public.finance_pnl_report()::text);
select tests.ok((current_setting('tests.pr')::jsonb #>> '{totals,revenue}')::numeric = 320000, 'revenue is the value of sales');
select tests.ok((current_setting('tests.pr')::jsonb #>> '{totals,received}')::numeric = 200000
  and (current_setting('tests.pr')::jsonb #>> '{totals,owed}')::numeric = 120000, 'received and owed are shown apart');
select tests.ok((current_setting('tests.pr')::jsonb #>> '{totals,expenses}')::numeric = 175000
  and (current_setting('tests.pr')::jsonb #>> '{totals,interest}')::numeric = 5000, 'expenses include loan interest but not the loan itself');
select tests.ok((current_setting('tests.pr')::jsonb #>> '{totals,net}')::numeric = 145000, 'profit is revenue minus expenses');
select tests.ok((current_setting('tests.pr')::jsonb #>> '{totals,net}')::numeric =
  (select sum(amount_tzs) from public.harvest_sales where deleted_at is null)
  - (select sum(amount_tzs) from public.farm_expenses where deleted_at is null) - 5000, 'figures match the underlying sales and expenses');
select tests.ok((current_setting('tests.pr')::jsonb #>> '{totals,unsold_kg}')::numeric = 600, 'unsold stock is reported in kg, not as revenue');

-- Whole-farm expenses are not split across crops or plots.
select tests.ok(exists (select 1 from jsonb_array_elements(current_setting('tests.pr')::jsonb -> 'breakdown') b
  where b ->> 'dim' = 'crop' and b ->> 'key' = 'whole' and (b ->> 'expenses')::numeric = 50000), 'whole-farm expenses form their own line by crop');
select tests.ok(exists (select 1 from jsonb_array_elements(current_setting('tests.pr')::jsonb -> 'breakdown') b
  where b ->> 'dim' = 'crop' and b ->> 'key' = 'maize' and (b ->> 'expenses')::numeric = 100000 and (b ->> 'revenue')::numeric = 320000),
  'the crop line holds only its own expenses and sales');
select tests.ok(exists (select 1 from jsonb_array_elements(current_setting('tests.pr')::jsonb -> 'breakdown') b
  where b ->> 'dim' = 'farm' and b ->> 'key' = tests.get('pp1')::text and (b ->> 'expenses')::numeric = 150000), 'the farm line holds plot and whole-farm expenses');
select tests.ok(exists (select 1 from jsonb_array_elements(current_setting('tests.pr')::jsonb -> 'breakdown') b
  where b ->> 'dim' = 'farm' and b ->> 'key' = 'none' and (b ->> 'expenses')::numeric = 25000), 'interest and farm-less expenses are not for one farm');

-- Date range and filters.
select tests.ok((public.finance_pnl_report('2026-03-01', '2026-03-31') #>> '{totals,expenses}')::numeric = 170000
  and (public.finance_pnl_report('2026-03-01', '2026-03-31') #>> '{totals,revenue}')::numeric = 0, 'the date range limits every figure');
select tests.ok((public.finance_pnl_report(p_farm => tests.get('pp1')::uuid) #>> '{totals,expenses}')::numeric = 150000, 'a farm filter leaves out farmer-level costs');
select tests.ok(jsonb_array_length(public.finance_pnl_report() -> 'months') = 3, 'the trend has one point per month with activity');

select tests.login(tests.get('pfm2'));
select tests.ok((public.finance_pnl_report() #>> '{totals,revenue}')::numeric = 0
  and (public.finance_pnl_report() #>> '{totals,expenses}')::numeric = 0, 'another farmer sees none of it');
select tests.logout();
