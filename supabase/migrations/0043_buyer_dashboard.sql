-- Buyer / distributor dashboard (client change list, section 8): what is available by crop,
-- the buyer's own volumes by month and crop, and how many verified aggregators are registered.
-- Aggregators registered by staff are created through the web API (service key) and start verified.

create or replace function public.buyer_dashboard()
returns jsonb language sql stable security definer set search_path = public as $$
  with live as (
    select l.id, l.region_id, l.crop, public.listing_available_kg(l.id) as kg
    from public.produce_listings l
    where l.status = 'published' and l.deleted_at is null
  ),
  mine as (
    select o.quantity_kg, o.total_tzs, o.status, o.created_at, l.crop
    from public.produce_orders o
    join public.produce_listings l on l.id = o.listing_id
    where o.buyer_id = auth.uid() and o.status not in ('declined', 'cancelled')
  )
  select case when not public.has_permission('produce_listings', 'view') then null else jsonb_build_object(
    'listings', (select count(*) from live where kg > 0),
    'available_kg', (select coalesce(sum(kg), 0) from live where kg > 0),
    'verified_farmers', (select count(*) from public.farmers where verified_at is not null and deleted_at is null),
    'regions', (select count(distinct region_id) from live where kg > 0 and region_id is not null),
    'open_requests', (select count(*) from public.purchase_requests where buyer_id = auth.uid() and status = 'open' and deleted_at is null),
    'orders_in_progress', (select count(*) from public.produce_orders where buyer_id = auth.uid() and status in ('confirmed', 'in_transit', 'delivered')),
    'completed', (select count(*) from public.produce_orders where buyer_id = auth.uid() and status = 'completed'),
    'procurement_tzs', (select coalesce(sum(total_tzs), 0) from public.produce_orders where buyer_id = auth.uid() and status = 'completed'),
    'aggregators', (select count(*) from public.buyer_profiles b
                      join public.profiles p on p.id = b.profile_id
                      join public.roles r on r.id = p.role_id
                     where r.key = 'aggregator' and b.verified_at is not null and p.is_active and p.deleted_at is null),
    'ordered_kg', (select coalesce(sum(quantity_kg), 0) from mine),
    'completed_kg', (select coalesce(sum(quantity_kg), 0) from mine where status = 'completed'),
    'available_by_crop', (select coalesce(jsonb_agg(jsonb_build_object('crop', x.crop, 'name_en', c.name_en, 'name_sw', c.name_sw,
                                                                       'kg', x.kg, 'listings', x.n) order by x.kg desc), '[]'::jsonb)
                            from (select crop, sum(kg) as kg, count(*) as n from live where kg > 0 group by crop) x
                            left join public.crops c on c.code = x.crop),
    'my_by_crop', (select coalesce(jsonb_agg(jsonb_build_object('crop', x.crop, 'name_en', c.name_en, 'name_sw', c.name_sw,
                                                                'kg', x.kg, 'tzs', x.tzs) order by x.kg desc), '[]'::jsonb)
                     from (select crop, sum(quantity_kg) as kg, sum(total_tzs) as tzs from mine group by crop) x
                     left join public.crops c on c.code = x.crop),
    'monthly', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'kg', coalesce(v.kg, 0), 'tzs', coalesce(v.tzs, 0))
                                          order by m.month), '[]'::jsonb)
                  from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') as m(month)
                  left join (select date_trunc('month', created_at) as month, sum(quantity_kg) as kg, sum(total_tzs) as tzs
                               from mine group by 1) v on v.month = m.month)
  ) end;
$$;
revoke all on function public.buyer_dashboard() from public, anon;
grant execute on function public.buyer_dashboard() to authenticated;
