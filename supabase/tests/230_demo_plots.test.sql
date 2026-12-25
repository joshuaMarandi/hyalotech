-- Part 9: demo plot from registration to closure; nothing recorded before approval.
select tests.set('dfo', tests.create_user('officer91@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('dfo2', tests.create_user('officer92@hyalo.test', 'field_officer', 'Iringa')::text);
select tests.set('dag', tests.create_user('agro91@hyalo.test', 'agronomist')::text);

select tests.login(tests.get('dfo'));
with i as (insert into public.demo_plots (name, crop, site_owner, lat, lng, area_m2, boundary_ref, consent_type, products)
  values ('Kilolo maize demo', 'maize', 'farmer', -7.8, 35.9, 2000, 'Polygon KIL-01', 'written', '{hortiplus}') returning id, plot_code, status)
select tests.set('dp', id::text) from i;
select tests.ok((select plot_code ~ ('^HDP-' || to_char(now(), 'YYYY') || '-\d{4}$') and status = 'draft' and officer_id = tests.get('dfo') from public.demo_plots where id = tests.get('dp')),
  'a new demo plot gets an HDP-YYYY-0001 code, is a draft and belongs to its officer');
insert into public.demo_plot_blocks (plot_id, code, name, kind, practice, area_m2) values
  (tests.get('dp'), 'B1', 'Product block', 'product', 'Hyalofert HortiPlus', 1000),
  (tests.get('dp'), 'B2', 'Farmer practice', 'control', 'Urea only', 1000);
select tests.set('b1', (select id::text from public.demo_plot_blocks where plot_id = tests.get('dp') and code = 'B1'));
select tests.set('b2', (select id::text from public.demo_plot_blocks where plot_id = tests.get('dp') and code = 'B2'));

-- Before approval
select tests.throws($$insert into public.demo_plot_logs (plot_id, kind, done_on, activity) values (tests.get('dp'), 'land_preparation', current_date, 'ploughing')$$,
  'no land preparation before approval');
select tests.throws($$insert into public.demo_plot_visits (plot_id, visited_at, lat, lng) values (tests.get('dp'), now(), -7.8, 35.9)$$,
  'no monitoring visit before approval');
select tests.throws($$update public.demo_plots set planted_on = current_date where id = tests.get('dp')$$, 'no planting before approval');
select tests.throws($$update public.demo_plots set status = 'approved' where id = tests.get('dp')$$, 'the officer cannot approve by editing the status');
select tests.throws($$select public.submit_demo_registration(tests.get('dp'))$$, 'submission needs four site photos with GPS and time');
insert into public.demo_plot_photos (plot_id, kind, storage_path, lat, lng, taken_at)
select tests.get('dp'), 'site', tests.get('dp') || '/site-' || g || '.jpg', -7.8, 35.9, now() from generate_series(1, 4) g;
select public.submit_demo_registration(tests.get('dp'));
select tests.ok((select submitted_at is not null and status = 'draft' and awaiting_registration_review from public.demo_plots_list where id = tests.get('dp')),
  'a submitted registration waits for the agronomist');
select tests.logout();

select tests.login(tests.get('dfo2'));
select tests.ok((select count(*) = 0 from public.demo_plots where id = tests.get('dp')), 'another officer does not see the plot');
select tests.logout();

-- B. Returned, corrected, approved
select tests.login(tests.get('dag'));
select tests.throws($$select public.review_demo_registration(tests.get('dp'), 'returned', 'corrections', '')$$, 'returning needs a comment');
select public.review_demo_registration(tests.get('dp'), 'returned', 'corrections', 'Add the directions to the site');
select tests.ok((select status = 'draft' and submitted_at is null from public.demo_plots where id = tests.get('dp')), 'returned goes back to draft');
select tests.logout();
select tests.login(tests.get('dfo'));
update public.demo_plots set directions = 'From Ilula take the road to Kilolo' where id = tests.get('dp');
select public.submit_demo_registration(tests.get('dp'));
select tests.logout();
select tests.login(tests.get('dag'));
select public.review_demo_registration(tests.get('dp'), 'approved', 'complete', null);
select tests.ok((select status = 'approved' and approved_by = tests.get('dag') from public.demo_plots where id = tests.get('dp')), 'the agronomist approves');
select tests.logout();

-- Field records
select tests.login(tests.get('dfo'));
select tests.throws($$update public.demo_plots set area_m2 = 5000 where id = tests.get('dp')$$, 'the approved registration is locked for the officer');
insert into public.demo_plot_logs (plot_id, kind, done_on, activity, workers, days, cost_tzs)
  values (tests.get('dp'), 'land_preparation', current_date - 30, 'ploughing', 3, 1, 60000);
update public.demo_plots set planted_on = current_date - 28 where id = tests.get('dp');
select tests.ok((select status = 'established' from public.demo_plots where id = tests.get('dp')), 'recording the planting date establishes the plot');
insert into public.demo_plot_applications (plot_id, block_id, product, dap, status, cost_tzs)
  values (tests.get('dp'), tests.get('b1'), 'Hyalofert HortiPlus', 14, 'planned', 40000);
select tests.ok((select planned_on = current_date - 14 from public.demo_plot_applications_list where plot_id = tests.get('dp')),
  'the planned date is the planting date plus the days after planting');
select tests.ok((select status = 'in_progress' from public.demo_plots where id = tests.get('dp')), 'field work moves the plot to in progress');
select tests.throws($$insert into public.demo_plot_visits (plot_id, visited_at) values (tests.get('dp'), now())$$, 'a visit needs its GPS position');
insert into public.demo_plot_visits (plot_id, visited_at, lat, lng, vigour) values (tests.get('dp'), now(), -7.8, 35.9, 4);
select tests.ok((select visit_no = 1 from public.demo_plot_visits where plot_id = tests.get('dp')), 'visits are numbered');
insert into public.demo_plot_expenses (plot_id, spent_on, category, description, amount_tzs) values (tests.get('dp'), current_date, 'transport', 'Transport of inputs', 20000);
select tests.ok((select count(*) = 3 and sum(amount_tzs) = 120000 from public.demo_plot_costs where plot_id = tests.get('dp')),
  'costs from land preparation, applications and expenses appear once each');
insert into public.demo_plot_harvests (plot_id, block_id, harvested_on, fresh_kg, marketable_kg, price_tzs_per_kg) values
  (tests.get('dp'), tests.get('b1'), current_date, 650, 600, 800),
  (tests.get('dp'), tests.get('b2'), current_date, 450, 400, 800);
select tests.ok((select status = 'harvested' from public.demo_plots where id = tests.get('dp')), 'a harvest moves the plot to harvested');
-- B1: 600 kg on 1000 m2 = 6000 kg/ha; B2 4000 kg/ha; change +50%.
-- Costs: shared 60000 + 20000 split by area, application 40000 on B1 = 80000 on B1, 40000 on B2.
select tests.ok((select yield_kg_per_ha = 6000 and yield_change_pct = 50 and cost_tzs = 80000 and revenue_tzs = 480000 and gross_margin_tzs = 400000
                 from public.demo_plot_block_results where block_id = tests.get('b1')),
  'per block yield per hectare, change against control, cost, revenue and gross margin');
select tests.ok((select round(yield_kg_per_acre) = round(400 / (1000 / 4046.856)) and cost_tzs = 40000 from public.demo_plot_block_results where block_id = tests.get('b2')),
  'the control block results');
select tests.throws($$select public.submit_demo_results(tests.get('dp'))$$, 'results need a conclusion');
update public.demo_plots set conclusion = 'The product block yielded half as much again.' where id = tests.get('dp');
select public.submit_demo_results(tests.get('dp'));
select tests.logout();

select tests.login(tests.get('dag'));
select public.review_demo_results(tests.get('dp'), 'approved', null);
select tests.ok((select status = 'closed' and (public.demo_plot_checklist(id) ->> 'final_review')::boolean from public.demo_plots where id = tests.get('dp')),
  'approving the results closes the plot');
select tests.ok((select count(*) = 6 from public.demo_plot_reviews where plot_id = tests.get('dp')), 'every submission and decision is in the history');
select tests.logout();

select tests.login(tests.get('dfo'));
select tests.throws($$insert into public.demo_plot_expenses (plot_id, spent_on, category, description, amount_tzs) values (tests.get('dp'), current_date, 'other', 'Late', 1000)$$,
  'a closed plot takes no more records');
select tests.ok((select count(*) = 0 from public.farm_expenses where description = 'Transport of inputs'), 'demo plot money stays out of farmer expenses');
select tests.logout();
