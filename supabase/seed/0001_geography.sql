-- Seed: Tanzania regions (ISO 3166-2:TZ codes) and districts of the main
-- agricultural regions. Wards and villages are imported from the official
-- National Bureau of Statistics list during Phase 2 (see docs/decisions.md D-006).
-- Idempotent: safe to run more than once.

insert into public.regions (code, name) values
  ('TZ-01', 'Arusha'),
  ('TZ-02', 'Dar es Salaam'),
  ('TZ-03', 'Dodoma'),
  ('TZ-04', 'Iringa'),
  ('TZ-05', 'Kagera'),
  ('TZ-06', 'Kaskazini Pemba'),
  ('TZ-07', 'Kaskazini Unguja'),
  ('TZ-08', 'Kigoma'),
  ('TZ-09', 'Kilimanjaro'),
  ('TZ-10', 'Kusini Pemba'),
  ('TZ-11', 'Kusini Unguja'),
  ('TZ-12', 'Lindi'),
  ('TZ-13', 'Mara'),
  ('TZ-14', 'Mbeya'),
  ('TZ-15', 'Mjini Magharibi'),
  ('TZ-16', 'Morogoro'),
  ('TZ-17', 'Mtwara'),
  ('TZ-18', 'Mwanza'),
  ('TZ-19', 'Pwani'),
  ('TZ-20', 'Rukwa'),
  ('TZ-21', 'Ruvuma'),
  ('TZ-22', 'Shinyanga'),
  ('TZ-23', 'Singida'),
  ('TZ-24', 'Tabora'),
  ('TZ-25', 'Tanga'),
  ('TZ-26', 'Manyara'),
  ('TZ-27', 'Geita'),
  ('TZ-28', 'Katavi'),
  ('TZ-29', 'Njombe'),
  ('TZ-30', 'Simiyu'),
  ('TZ-31', 'Songwe')
on conflict (code) do nothing;

insert into public.districts (region_id, name)
select r.id, d.name
from (values
  ('Arusha', 'Arusha City'), ('Arusha', 'Arusha'), ('Arusha', 'Meru'), ('Arusha', 'Karatu'),
  ('Arusha', 'Monduli'), ('Arusha', 'Longido'), ('Arusha', 'Ngorongoro'),
  ('Dar es Salaam', 'Ilala'), ('Dar es Salaam', 'Kinondoni'), ('Dar es Salaam', 'Temeke'),
  ('Dar es Salaam', 'Ubungo'), ('Dar es Salaam', 'Kigamboni'),
  ('Dodoma', 'Dodoma City'), ('Dodoma', 'Bahi'), ('Dodoma', 'Chamwino'), ('Dodoma', 'Chemba'),
  ('Dodoma', 'Kondoa'), ('Dodoma', 'Kongwa'), ('Dodoma', 'Mpwapwa'),
  ('Iringa', 'Iringa Municipal'), ('Iringa', 'Iringa'), ('Iringa', 'Kilolo'),
  ('Iringa', 'Mufindi'), ('Iringa', 'Mafinga Town'),
  ('Kilimanjaro', 'Moshi Municipal'), ('Kilimanjaro', 'Moshi'), ('Kilimanjaro', 'Hai'),
  ('Kilimanjaro', 'Siha'), ('Kilimanjaro', 'Rombo'), ('Kilimanjaro', 'Mwanga'), ('Kilimanjaro', 'Same'),
  ('Manyara', 'Babati Town'), ('Manyara', 'Babati'), ('Manyara', 'Hanang'),
  ('Manyara', 'Kiteto'), ('Manyara', 'Mbulu'), ('Manyara', 'Simanjiro'),
  ('Mbeya', 'Mbeya City'), ('Mbeya', 'Mbeya'), ('Mbeya', 'Chunya'), ('Mbeya', 'Kyela'),
  ('Mbeya', 'Mbarali'), ('Mbeya', 'Rungwe'), ('Mbeya', 'Busokelo'),
  ('Morogoro', 'Morogoro Municipal'), ('Morogoro', 'Morogoro'), ('Morogoro', 'Kilosa'),
  ('Morogoro', 'Kilombero'), ('Morogoro', 'Mvomero'), ('Morogoro', 'Ulanga'),
  ('Morogoro', 'Gairo'), ('Morogoro', 'Malinyi'), ('Morogoro', 'Ifakara Town'),
  ('Mwanza', 'Nyamagana'), ('Mwanza', 'Ilemela'), ('Mwanza', 'Magu'), ('Mwanza', 'Kwimba'),
  ('Mwanza', 'Misungwi'), ('Mwanza', 'Sengerema'), ('Mwanza', 'Ukerewe'), ('Mwanza', 'Buchosa'),
  ('Njombe', 'Njombe Town'), ('Njombe', 'Njombe'), ('Njombe', 'Makambako Town'),
  ('Njombe', 'Ludewa'), ('Njombe', 'Makete'), ('Njombe', 'Wanging''ombe'),
  ('Ruvuma', 'Songea Municipal'), ('Ruvuma', 'Songea'), ('Ruvuma', 'Mbinga'),
  ('Ruvuma', 'Namtumbo'), ('Ruvuma', 'Tunduru'), ('Ruvuma', 'Nyasa'), ('Ruvuma', 'Madaba'),
  ('Singida', 'Singida Municipal'), ('Singida', 'Singida'), ('Singida', 'Iramba'),
  ('Singida', 'Manyoni'), ('Singida', 'Ikungi'), ('Singida', 'Mkalama'), ('Singida', 'Itigi'),
  ('Tanga', 'Tanga City'), ('Tanga', 'Korogwe'), ('Tanga', 'Lushoto'), ('Tanga', 'Muheza'),
  ('Tanga', 'Pangani'), ('Tanga', 'Handeni'), ('Tanga', 'Kilindi'), ('Tanga', 'Mkinga'),
  ('Tanga', 'Bumbuli')
) as d(region, name)
join public.regions r on r.name = d.region
on conflict (region_id, name) do nothing;
