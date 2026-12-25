-- Part 2: a stock status on each dealer product (in stock, low, out of stock).
-- in_stock stays for older app versions and for ordering; a trigger keeps the
-- two in step, whichever one a client writes.

alter table public.dealer_products
  add column stock_status text not null default 'in_stock'
    check (stock_status in ('in_stock', 'low_stock', 'out_of_stock'));

update public.dealer_products set stock_status = 'out_of_stock' where not in_stock;

create or replace function public.dealer_products_sync_stock()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if not new.in_stock and new.stock_status = 'in_stock' then
      new.stock_status := 'out_of_stock';
    end if;
  elsif new.stock_status is distinct from old.stock_status then
    null; -- the status was written; in_stock follows below
  elsif new.in_stock is distinct from old.in_stock then
    -- An older client switched in_stock only.
    new.stock_status := case
      when not new.in_stock then 'out_of_stock'
      when old.stock_status = 'out_of_stock' then 'in_stock'
      else old.stock_status end;
  end if;
  new.in_stock := new.stock_status <> 'out_of_stock';
  return new;
end;
$$;

create trigger dealer_products_sync_stock
before insert or update on public.dealer_products
for each row execute function public.dealer_products_sync_stock();

-- The list view expands p.* at creation, so it is rebuilt to include the column.
drop view public.dealer_products_list;
create view public.dealer_products_list with (security_invoker = true) as
select p.*, d.dealer_code, d.business_name as dealer_name, d.region_id, r.name as region_name, d.status as dealer_status
from public.dealer_products p
join public.agro_dealers d on d.id = p.dealer_id
left join public.regions r on r.id = d.region_id;

revoke all on public.dealer_products_list from anon;
grant select on public.dealer_products_list to authenticated;
