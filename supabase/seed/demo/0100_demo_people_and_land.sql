-- DEMO DATA ONLY. Do not load into production.
-- Wards with approximate centre points in seven farming districts, common
-- village names, 120 farmers and their farms with boundary polygons.
-- Below district level the names are illustrative until the official
-- NBS list is imported (docs/decisions.md D-006). Deterministic: re-running
-- the file skips rows that already exist.

create temporary table demo_wards (district text, ward text, lat numeric, lng numeric, crops text[]) on commit drop;
insert into demo_wards values
  ('Kilolo',  'Ilula',          -7.680, 36.030, '{tomato,onion,maize,beans}'),
  ('Kilolo',  'Ruaha Mbuyuni',  -7.440, 36.330, '{tomato,onion,maize}'),
  ('Kilolo',  'Dabaga',         -7.950, 35.850, '{maize,beans,irish_potato}'),
  ('Mbarali', 'Rujewa',         -8.630, 34.380, '{rice,maize}'),
  ('Mbarali', 'Igurusi',        -8.860, 33.900, '{rice,maize,beans}'),
  ('Mbarali', 'Ubaruku',        -8.580, 34.200, '{rice}'),
  ('Mbarali', 'Chimala',        -8.850, 34.020, '{rice,maize,sunflower}'),
  ('Mvomero', 'Dakawa',         -6.430, 37.530, '{rice,maize}'),
  ('Mvomero', 'Mzumbe',         -6.930, 37.570, '{maize,beans,cassava}'),
  ('Mvomero', 'Turiani',        -6.130, 37.580, '{rice,maize,banana}'),
  ('Kilosa',  'Mikumi',         -7.400, 36.980, '{maize,sesame,sunflower}'),
  ('Kilosa',  'Kimamba',        -6.790, 37.130, '{maize,rice,sesame}'),
  ('Babati',  'Magugu',         -4.000, 35.770, '{rice,maize,onion}'),
  ('Babati',  'Dareda',         -4.220, 35.550, '{maize,beans,sunflower}'),
  ('Babati',  'Bashnet',        -4.270, 35.430, '{maize,beans,irish_potato}'),
  ('Hai',     'Masama',         -3.230, 37.180, '{maize,beans,coffee,banana}'),
  ('Hai',     'Machame',        -3.180, 37.250, '{coffee,banana,tomato,beans}');

insert into public.wards (district_id, name)
select d.id, w.ward from demo_wards w join public.districts d on d.name = w.district
on conflict (district_id, name) do nothing;

insert into public.villages (ward_id, name)
select wd.id, v.name
from demo_wards w
join public.districts d on d.name = w.district
join public.wards wd on wd.district_id = d.id and wd.name = w.ward
cross join (values ('Majengo'), ('Mtakuja'), ('Kilimahewa'), ('Mwembeni')) v(name)
on conflict (ward_id, name) do nothing;

select setseed(0.2026);

create temporary table demo_people on commit drop as
with
  female(n, name) as (select row_number() over (), x from unnest(array[
    'Neema','Rehema','Asha','Mwanaidi','Zawadi','Upendo','Grace','Agnes','Halima','Elizabeth',
    'Joyce','Esther','Mariam','Tumaini','Happiness','Sabina','Witness','Faraja','Pendo','Rose']) x),
  male(n, name) as (select row_number() over (), x from unnest(array[
    'Juma','Baraka','Mussa','Emmanuel','Hamisi','Joseph','Daudi','Salum','Peter','Yohana',
    'Rashidi','Elia','Godfrey','Abdallah','Paulo','Amani','Frank','Ibrahimu','Lucas','Shabani']) x),
  surname(n, name) as (select row_number() over (), x from unnest(array[
    'Mwakalinga','Kisanga','Mollel','Mushi','Massawe','Mwamba','Kimaro','Mrema','Lyimo','Nyirenda',
    'Sanga','Mbwambo','Swai','Mfinanga','Mwakyusa','Chaula','Kihwele','Mtweve','Ngowi','Shirima',
    'Temba','Urio','Kweka','Mbilinyi','Haule','Komba','Mapunda','Ndunguru','Kapinga','Mhagama']) x),
  wards as (select row_number() over (order by district, ward) as n, * from demo_wards)
select
  g as seq,
  case when g % 2 = 0
       then (select name from female where n = 1 + (g * 7) % 20)
       else (select name from male where n = 1 + (g * 11) % 20) end
    || ' ' || (select name from surname where n = 1 + (g * 13) % 30) as full_name,
  case when g % 2 = 0 then 'female' else 'male' end as gender,
  1955 + (g * 17) % 50 as birth_year,
  '+2557' || (array['54','13','65','15','68','45','62','86'])[1 + g % 8] || lpad(((g * 104729) % 1000000)::text, 6, '0') as phone,
  w.*
from generate_series(1, 120) g
join wards w on w.n = 1 + (g % 17);

insert into public.farmers (full_name, gender, birth_year, phone, village_id, crops, language, created_at)
select p.full_name, p.gender, p.birth_year, p.phone, v.id,
       p.crops[1:1 + (p.seq % array_length(p.crops, 1))],
       case when p.seq % 7 = 0 then 'en' else 'sw' end,
       timestamptz '2026-06-01' + (p.seq * interval '36 hours')
from demo_people p
join public.districts d on d.name = p.district
join public.wards wd on wd.district_id = d.id and wd.name = p.ward
join public.villages v on v.ward_id = wd.id
  and v.name = (array['Majengo','Mtakuja','Kilimahewa','Mwembeni'])[1 + p.seq % 4]
where not exists (select 1 from public.farmers f where f.full_name = p.full_name and f.phone = p.phone);

-- One to three farms per farmer, each a small rotated-free rectangle whose
-- area matches size_ha, scattered around the ward centre.
insert into public.farm_plots (farmer_id, name, crop, size_ha, lat, lng, gps_accuracy_m, boundary, ownership, created_at)
select f.id,
       'Shamba ' || k,
       f.crops[1 + (k - 1) % array_length(f.crops, 1)],
       s.size_ha,
       c.lat, c.lng,
       3 + (k * 2) % 6,
       jsonb_build_object('type', 'Polygon', 'coordinates', jsonb_build_array(jsonb_build_array(
         jsonb_build_array(round(c.lng - s.dx, 6), round(c.lat - s.dy, 6)),
         jsonb_build_array(round(c.lng + s.dx, 6), round(c.lat - s.dy, 6)),
         jsonb_build_array(round(c.lng + s.dx, 6), round(c.lat + s.dy, 6)),
         jsonb_build_array(round(c.lng - s.dx, 6), round(c.lat + s.dy, 6)),
         jsonb_build_array(round(c.lng - s.dx, 6), round(c.lat - s.dy, 6))))),
       (array['owned','owned','owned','family','leased','communal'])[1 + (k + p.seq) % 6],
       f.created_at + interval '2 days'
from demo_people p
join public.farmers f on f.full_name = p.full_name and f.phone = p.phone
cross join lateral generate_series(1, 1 + p.seq % 3) k
cross join lateral (
  select round((p.lat + ((p.seq * 37 + k * 11) % 100 - 50) * 0.0006)::numeric, 6) as lat,
         round((p.lng + ((p.seq * 53 + k * 29) % 100 - 50) * 0.0006)::numeric, 6) as lng
) c
cross join lateral (
  select round((0.4 + ((p.seq * 31 + k * 7) % 46) / 10.0)::numeric, 2) as size_ha
) s0
cross join lateral (
  select s0.size_ha,
         -- half side in degrees for a square of size_ha
         ((sqrt(s0.size_ha * 10000) / 2) / 111320.0)::numeric as dy,
         ((sqrt(s0.size_ha * 10000) / 2) / (111320.0 * cos(radians(c.lat::double precision))))::numeric as dx
) s
where not exists (select 1 from public.farm_plots fp where fp.farmer_id = f.id);
