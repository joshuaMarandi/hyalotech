-- Expenses, harvests, sales, loans and profit and loss.
select tests.set('nfm', tests.create_user('farmer31@hyalo.test', 'farmer')::text);
select tests.set('nfm2', tests.create_user('farmer32@hyalo.test', 'farmer')::text);
select tests.set('nmv', tests.create_user('viewer31@hyalo.test', 'management_viewer')::text);
select tests.set('nfo', tests.create_user('officer31@hyalo.test', 'field_officer', 'Morogoro')::text);

with i as (insert into public.farmers (full_name, gender, district_id, crops, profile_id)
  values ('Halima Musa', 'female', (select id from public.districts where name = 'Kilosa'), '{maize}', tests.get('nfm')) returning id)
select tests.set('nf1', id::text) from i;
with i as (insert into public.farm_plots (farmer_id, crop, size_ha) values (tests.get('nf1'), 'maize', 2) returning id)
select tests.set('np1', id::text) from i;

------------------------------------------------------------------------------
select tests.login(tests.get('nfm'));
insert into public.farm_expenses (farmer_id, farm_id, spent_on, category, amount_tzs)
values (tests.get('nf1'), tests.get('np1'), '2026-03-01', 'seed', 120000),
       (tests.get('nf1'), tests.get('np1'), '2026-03-20', 'fertilizer', 180000);
select tests.ok((select bool_and(crop = 'maize' and season = '2026') from public.farm_expenses),
  'an expense takes the crop from the farm and the season from the date');
select tests.throws($$insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs) values (tests.get('nf1'), current_date + 5, 'labour', 1000)$$,
  'an expense cannot be dated in the future');

with i as (insert into public.harvests (farmer_id, farm_id, harvested_on, quantity, unit) values (tests.get('nf1'), tests.get('np1'), '2026-07-10', 20, 'bags') returning id)
select tests.set('nh1', id::text) from i;
insert into public.harvest_sales (farmer_id, harvest_id, sold_on, quantity, unit, unit_price_tzs, buyer)
values (tests.get('nf1'), tests.get('nh1'), '2026-07-20', 15, 'bags', 45000, 'Local buyer');
select tests.ok((select farm_id = tests.get('np1') and crop = 'maize' and season = '2026' and amount_tzs = 675000 from public.harvest_sales),
  'a sale of a harvest takes its farm, crop and season, and works out the amount');
select tests.ok((select sold_quantity = 15 from public.harvests_list where id = tests.get('nh1')), 'the harvest shows how much was sold');
select tests.ok((select expense_tzs = 300000 and income_tzs = 675000 and profit_tzs = 375000 from public.finance_pnl where crop = 'maize' and season = '2026'),
  'profit and loss adds expenses and sales per crop and season');

with i as (insert into public.loans (farmer_id, lender_type, lender_name, principal_tzs, interest_rate_pct, issued_on, due_on)
  values (tests.get('nf1'), 'sacco', 'Kilosa SACCOS', 500000, 10, '2026-02-01', '2026-08-01') returning id)
select tests.set('nl1', id::text) from i;
select tests.ok((select loan_code like 'HF-L-%' and total_due_tzs = 550000 from public.loans where id = tests.get('nl1')),
  'a loan gets an ID and its total with flat interest');
insert into public.loan_repayments (loan_id, paid_on, amount_tzs) values (tests.get('nl1'), '2026-05-01', 300000);
select tests.ok((select balance_tzs = 250000 and status = 'active' from public.loans_list where id = tests.get('nl1')), 'a part payment leaves a balance');
insert into public.loan_repayments (loan_id, paid_on, amount_tzs) values (tests.get('nl1'), '2026-07-01', 250000);
select tests.ok((select status = 'repaid' from public.loans where id = tests.get('nl1')), 'paying in full marks the loan repaid');
delete from public.loan_repayments where amount_tzs = 250000;
select tests.ok((select status = 'active' from public.loans where id = tests.get('nl1')), 'removing a payment reopens the loan');

select tests.login(tests.get('nfm2'));
select tests.ok((select count(*) = 0 from public.farm_expenses) and (select count(*) = 0 from public.loans_list) and (select count(*) = 0 from public.finance_pnl),
  'another farmer sees none of it');
select tests.throws($$insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs) values (tests.get('nf1'), current_date, 'labour', 1000)$$,
  'another farmer cannot add expenses for this farmer');

select tests.login(tests.get('nfo'));
select tests.ok((select count(*) = 0 from public.harvests), 'a field officer has no finance access by default');

select tests.login(tests.get('nmv'));
select tests.ok((select count(*) = 1 from public.loans_list) and (select count(*) >= 1 from public.finance_pnl), 'management sees all finance');
select tests.throws($$insert into public.farm_expenses (farmer_id, spent_on, category, amount_tzs) values (tests.get('nf1'), current_date, 'labour', 1000)$$,
  'management cannot add records');
select tests.logout();
