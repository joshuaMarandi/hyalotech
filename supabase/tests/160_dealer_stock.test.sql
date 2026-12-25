-- Dealer product stock status (Part 2).
select tests.set('sdl', tests.create_user('dealer16@hyalo.test', 'agro_dealer')::text);
select tests.set('sad', tests.create_user('admin16@hyalo.test', 'admin')::text);

select tests.login(tests.get('sad'));
with i as (insert into public.agro_dealers (business_name, owner_profile_id) values ('Stock Shop', tests.get('sdl')) returning id)
select tests.set('sd1', id::text) from i;

select tests.login(tests.get('sdl'));
with i as (insert into public.dealer_products (dealer_id, name, category, price_tzs, stock_status)
  values (tests.get('sd1'), 'DAP 50 kg', 'fertilizer', 90000, 'low_stock') returning id, in_stock)
select tests.set('sp1', id::text), tests.ok(in_stock, 'low stock still counts as in stock for ordering') from i;
with i as (insert into public.dealer_products (dealer_id, name, category, price_tzs, in_stock)
  values (tests.get('sd1'), 'Hoe', 'equipment', 15000, false) returning stock_status)
select tests.ok(stock_status = 'out_of_stock', 'an older client writing in_stock = false gets out of stock') from i;

update public.dealer_products set stock_status = 'out_of_stock' where id = tests.get('sp1')::uuid;
select tests.ok((select not in_stock from public.dealer_products where id = tests.get('sp1')::uuid), 'out of stock switches in_stock off');
update public.dealer_products set in_stock = true where id = tests.get('sp1')::uuid;
select tests.ok((select stock_status = 'in_stock' from public.dealer_products where id = tests.get('sp1')::uuid), 'switching in_stock back on gives in stock');
update public.dealer_products set stock_status = 'low_stock' where id = tests.get('sp1')::uuid;
update public.dealer_products set price_tzs = 91000 where id = tests.get('sp1')::uuid;
select tests.ok((select stock_status = 'low_stock' from public.dealer_products where id = tests.get('sp1')::uuid), 'other edits keep low stock');
select tests.throws($$update public.dealer_products set stock_status = 'plenty' where id = tests.get('sp1')::uuid$$, 'an unknown status is refused');
select tests.ok((select stock_status = 'low_stock' from public.dealer_products_list where id = tests.get('sp1')::uuid), 'the list view shows the status');
select tests.logout();
