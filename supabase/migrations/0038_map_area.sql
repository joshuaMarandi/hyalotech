-- Farm registration and maps (client changes, December 2026).
--   * Regions, districts and wards keep a centre point, so the map can move
--     to the area the user picks. Points are looked up once (server side) and
--     kept here; staff with settings edit can correct them.
--   * Farm area is also kept in square metres. size_ha stays the stored input
--     (the Android app and older reports read it); area_m2 follows it.

alter table public.regions
  add column centre_lat numeric(9, 6) check (centre_lat between -90 and 90),
  add column centre_lng numeric(9, 6) check (centre_lng between -180 and 180);
alter table public.districts
  add column centre_lat numeric(9, 6) check (centre_lat between -90 and 90),
  add column centre_lng numeric(9, 6) check (centre_lng between -180 and 180);
alter table public.wards
  add column centre_lat numeric(9, 6) check (centre_lat between -90 and 90),
  add column centre_lng numeric(9, 6) check (centre_lng between -180 and 180);

alter table public.farm_plots
  add column area_m2 numeric(14, 2) generated always as (round(size_ha * 10000, 2)) stored;
