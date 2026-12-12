-- Phase 6: trainings (FR-KNW-01), learning centre (FR-KNW-02), support
-- tickets (FR-KNW-03) and news (FR-KNW-04).

------------------------------------------------------------------------------
-- Trainings
create table public.trainings (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(trim(title)) between 3 and 160),
  topic        text not null check (topic in ('soil_fertility', 'crop_protection', 'irrigation', 'post_harvest',
                                              'finance', 'marketing', 'climate', 'livestock', 'other')),
  description  text check (description is null or length(description) <= 2000),
  venue        text not null check (length(trim(venue)) between 2 and 160),
  region_id    smallint references public.regions (id),
  district_id  integer references public.districts (id),
  lat          numeric(9, 6) check (lat between -12.5 and -0.5),
  lng          numeric(9, 6) check (lng between 29 and 41),
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  trainer      text check (trainer is null or length(trainer) <= 120),
  capacity     integer check (capacity is null or capacity between 1 and 10000),
  status       text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  deleted_at   timestamptz,
  check (ends_at is null or ends_at >= starts_at)
);

create index trainings_starts_idx on public.trainings (starts_at desc) where deleted_at is null;

create table public.training_attendance (
  id           uuid primary key default gen_random_uuid(),
  training_id  uuid not null references public.trainings (id) on delete cascade,
  farmer_id    uuid not null references public.farmers (id),
  attended     boolean not null default false,
  notes        text check (notes is null or length(notes) <= 300),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  unique (training_id, farmer_id)
);

create index training_attendance_farmer_idx on public.training_attendance (farmer_id);

create table public.training_materials (
  id            uuid primary key default gen_random_uuid(),
  training_id   uuid not null references public.trainings (id) on delete cascade,
  name          text not null check (length(name) between 1 and 200),
  storage_path  text not null unique,
  mime_type     text,
  size_bytes    integer,
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) default auth.uid()
);

create or replace function public.training_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.district_id is not null then
    select region_id into new.region_id from public.districts where id = new.district_id;
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger trainings_prepare before insert or update on public.trainings
  for each row execute function public.training_prepare();

-- Trainings are open to everyone who can view the module; "region" limits
-- them to the user's region (or trainings with no region).
create or replace function public.can_see_training(p_region_id smallint, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case public.permission_scope('trainings', p_action)
    when 'all' then true
    when 'own' then p_action = 'view'
    when 'assigned' then p_action = 'view'
    when 'region' then p_region_id is null or p_region_id = public.current_region_id()
    else false
  end;
$$;

------------------------------------------------------------------------------
-- Learning centre
create table public.learning_resources (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('article', 'video', 'photo', 'document')),
  category      text not null check (category in ('soil_fertility', 'crop_protection', 'irrigation', 'post_harvest',
                                                  'finance', 'marketing', 'climate', 'livestock', 'other')),
  title_en      text not null check (length(trim(title_en)) between 3 and 160),
  title_sw      text check (title_sw is null or length(title_sw) <= 160),
  summary_en    text check (summary_en is null or length(summary_en) <= 400),
  summary_sw    text check (summary_sw is null or length(summary_sw) <= 400),
  body_en       text check (body_en is null or length(body_en) <= 20000),
  body_sw       text check (body_sw is null or length(body_sw) <= 20000),
  video_url     text check (video_url is null or video_url ~ '^https://'),
  storage_path  text,
  crops         text[] not null default '{}',
  published     boolean not null default false,
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) default auth.uid(),
  deleted_at    timestamptz,
  check (kind <> 'video' or video_url is not null or storage_path is not null)
);

create index learning_resources_pub_idx on public.learning_resources (published, category) where deleted_at is null;

------------------------------------------------------------------------------
-- Support tickets
create sequence public.ticket_code_seq;

create table public.support_tickets (
  id           uuid primary key default gen_random_uuid(),
  client_uuid  uuid unique,
  ticket_code  text not null unique,
  subject      text not null check (length(trim(subject)) between 3 and 160),
  body         text not null check (length(trim(body)) between 3 and 4000),
  category     text not null default 'general' check (category in ('general', 'account', 'soil', 'crop_protection',
                                                                    'marketplace', 'finance', 'app', 'other')),
  priority     text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status       text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  farmer_id    uuid references public.farmers (id),
  raised_by    uuid not null references public.profiles (id) default auth.uid(),
  assigned_to  uuid references public.profiles (id),
  resolved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz
);

create index support_tickets_status_idx on public.support_tickets (status, created_at desc) where deleted_at is null;
create index support_tickets_raised_idx on public.support_tickets (raised_by);

create table public.ticket_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.support_tickets (id) on delete cascade,
  body        text not null check (length(trim(body)) between 1 and 4000),
  author_id   uuid not null references public.profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);

create index ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);

create or replace function public.can_access_ticket(p_ticket_id uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.scope_allows_owner(public.permission_scope('support_tickets', p_action), t.raised_by,
                                     (select f.region_id from public.farmers f where f.id = t.farmer_id))
        or (t.assigned_to = auth.uid() and public.permission_scope('support_tickets', p_action) <> 'none')
    from public.support_tickets t where t.id = p_ticket_id and t.deleted_at is null
  ), false);
$$;

create or replace function public.ticket_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.ticket_code := 'HF-T-' || lpad(nextval('public.ticket_code_seq')::text, 6, '0');
    new.raised_by := coalesce(auth.uid(), new.raised_by);
    new.status := 'open';
    -- A farmer's ticket is linked to their own farmer record.
    if new.farmer_id is null then
      select id into new.farmer_id from public.farmers where profile_id = new.raised_by and deleted_at is null limit 1;
    end if;
    return new;
  end if;

  new.ticket_code := old.ticket_code;
  new.raised_by := old.raised_by;
  new.created_at := old.created_at;
  if new.status is distinct from old.status then
    new.resolved_at := case when new.status = 'resolved' then now() end;
  end if;
  -- The person who raised it, unless they may handle tickets, can only edit
  -- an open ticket's subject and body.
  if auth.uid() is not null and coalesce(public.permission_scope('support_tickets', 'edit'), 'none') in ('own', 'none')
     and (new.status, new.assigned_to, new.priority, new.deleted_at)
         is distinct from (old.status, old.assigned_to, old.priority, old.deleted_at) then
    raise exception 'Only support staff can change the status, priority or assignment' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger support_tickets_prepare before insert or update on public.support_tickets
  for each row execute function public.ticket_prepare();

-- A reply from staff moves an open ticket to in progress.
create or replace function public.ticket_message_after()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.support_tickets t
     set status = 'in_progress'
   where t.id = new.ticket_id and t.status = 'open' and t.raised_by <> new.author_id;
  update public.support_tickets set updated_at = now() where id = new.ticket_id;
  return null;
end;
$$;

create trigger ticket_messages_after after insert on public.ticket_messages
  for each row execute function public.ticket_message_after();

-- People a ticket can be given to: users whose role may edit every ticket.
create or replace function public.support_agents()
returns table (id uuid, full_name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name
  from public.profiles p
  join public.roles r on r.id = p.role_id
  where p.is_active and p.deleted_at is null
    and public.permission_scope('support_tickets', 'edit') in ('all', 'region')
    and (r.key in ('super_admin', 'admin') or exists (
      select 1 from public.role_permissions rp join public.permissions pm on pm.id = rp.permission_id
      where rp.role_id = r.id and pm.module = 'support_tickets' and pm.action = 'edit' and rp.scope in ('all', 'region')))
  order by p.full_name;
$$;

grant execute on function public.support_agents() to authenticated;

------------------------------------------------------------------------------
-- News
create table public.news_posts (
  id            uuid primary key default gen_random_uuid(),
  title_en      text not null check (length(trim(title_en)) between 3 and 160),
  title_sw      text check (title_sw is null or length(title_sw) <= 160),
  body_en       text not null check (length(trim(body_en)) between 3 and 10000),
  body_sw       text check (body_sw is null or length(body_sw) <= 10000),
  -- Empty means every role.
  audience      text[] not null default '{}',
  pinned        boolean not null default false,
  published     boolean not null default false,
  published_at  timestamptz,
  expires_on    date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) default auth.uid(),
  deleted_at    timestamptz
);

create index news_posts_pub_idx on public.news_posts (published, published_at desc) where deleted_at is null;

-- Publishing stamps the time; un-publishing clears it.
create or replace function public.publish_stamp()
returns trigger
language plpgsql
as $$
begin
  if new.published and (tg_op = 'INSERT' or not old.published) then
    new.published_at := coalesce(new.published_at, now());
  elsif not new.published then
    new.published_at := null;
  end if;
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger learning_resources_publish before insert or update on public.learning_resources
  for each row execute function public.publish_stamp();
create trigger news_posts_publish before insert or update on public.news_posts
  for each row execute function public.publish_stamp();

------------------------------------------------------------------------------
-- Policies
alter table public.trainings enable row level security;
alter table public.training_attendance enable row level security;
alter table public.training_materials enable row level security;
alter table public.learning_resources enable row level security;
alter table public.support_tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.news_posts enable row level security;

create policy trainings_select on public.trainings for select to authenticated
  using ((deleted_at is null and public.can_see_training(region_id, 'view'))
         or (deleted_at is not null and public.permission_scope('trainings', 'delete') = 'all'));
create policy trainings_insert on public.trainings for insert to authenticated
  with check (public.permission_scope('trainings', 'create') in ('all', 'region') and public.can_see_training(region_id, 'create'));
create policy trainings_update on public.trainings for update to authenticated
  using (public.permission_scope('trainings', 'edit') in ('all', 'region') and public.can_see_training(region_id, 'edit')
         or public.permission_scope('trainings', 'delete') = 'all')
  with check (public.permission_scope('trainings', 'edit') in ('all', 'region') and public.can_see_training(region_id, 'edit')
              or public.permission_scope('trainings', 'delete') = 'all');

create policy training_attendance_select on public.training_attendance for select to authenticated
  using (public.can_access_farmer(farmer_id, 'view', 'farmers')
         or public.permission_scope('trainings', 'edit') in ('all', 'region'));
create policy training_attendance_write on public.training_attendance for all to authenticated
  using (public.permission_scope('trainings', 'edit') in ('all', 'region'))
  with check (public.permission_scope('trainings', 'edit') in ('all', 'region'));

create policy training_materials_select on public.training_materials for select to authenticated
  using (exists (select 1 from public.trainings t where t.id = training_id));
create policy training_materials_write on public.training_materials for all to authenticated
  using (public.permission_scope('trainings', 'edit') in ('all', 'region'))
  with check (public.permission_scope('trainings', 'edit') in ('all', 'region'));

create policy learning_resources_select on public.learning_resources for select to authenticated
  using ((deleted_at is null and (published or public.permission_scope('learning_resources', 'edit') <> 'none')
          and public.permission_scope('learning_resources', 'view') <> 'none')
         or (deleted_at is not null and public.permission_scope('learning_resources', 'delete') = 'all'));
create policy learning_resources_insert on public.learning_resources for insert to authenticated
  with check (public.permission_scope('learning_resources', 'create') <> 'none');
create policy learning_resources_update on public.learning_resources for update to authenticated
  using (public.permission_scope('learning_resources', 'edit') <> 'none' or public.permission_scope('learning_resources', 'delete') = 'all')
  with check (public.permission_scope('learning_resources', 'edit') <> 'none' or public.permission_scope('learning_resources', 'delete') = 'all');

create policy support_tickets_select on public.support_tickets for select to authenticated
  using ((deleted_at is null and (
            public.scope_allows_owner(public.permission_scope('support_tickets', 'view'), raised_by,
                                      (select f.region_id from public.farmers f where f.id = farmer_id))
            or assigned_to = auth.uid()))
         or (deleted_at is not null and public.permission_scope('support_tickets', 'delete') = 'all'));
create policy support_tickets_insert on public.support_tickets for insert to authenticated
  with check (public.permission_scope('support_tickets', 'create') <> 'none');
create policy support_tickets_update on public.support_tickets for update to authenticated
  using (public.can_access_ticket(id, 'edit') or public.permission_scope('support_tickets', 'delete') = 'all'
         or (raised_by = auth.uid() and status = 'open'))
  with check (public.can_access_ticket(id, 'edit') or public.permission_scope('support_tickets', 'delete') = 'all'
              or raised_by = auth.uid());

create policy ticket_messages_select on public.ticket_messages for select to authenticated
  using (public.can_access_ticket(ticket_id, 'view'));
create policy ticket_messages_insert on public.ticket_messages for insert to authenticated
  with check (author_id = auth.uid() and (public.can_access_ticket(ticket_id, 'edit')
              or exists (select 1 from public.support_tickets t where t.id = ticket_id and t.raised_by = auth.uid()
                         and t.status <> 'resolved')));

create policy news_posts_select on public.news_posts for select to authenticated
  using ((deleted_at is null and public.permission_scope('news', 'view') <> 'none'
          and ((published and (expires_on is null or expires_on >= current_date)
                and (cardinality(audience) = 0 or public.current_role_key() = any (audience)))
               or public.permission_scope('news', 'edit') = 'all'))
         or (deleted_at is not null and public.permission_scope('news', 'delete') = 'all'));
create policy news_posts_insert on public.news_posts for insert to authenticated
  with check (public.permission_scope('news', 'create') = 'all');
create policy news_posts_update on public.news_posts for update to authenticated
  using (public.permission_scope('news', 'edit') = 'all' or public.permission_scope('news', 'delete') = 'all')
  with check (public.permission_scope('news', 'edit') = 'all' or public.permission_scope('news', 'delete') = 'all');

grant select, insert, update on public.trainings, public.learning_resources, public.support_tickets, public.news_posts to authenticated;
grant select, insert, update, delete on public.training_attendance, public.training_materials to authenticated;
grant select, insert on public.ticket_messages to authenticated;

do $$
declare t text;
begin
  foreach t in array array['trainings', 'training_attendance', 'training_materials', 'learning_resources',
                           'support_tickets', 'ticket_messages', 'news_posts'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
  foreach t in array array['trainings', 'learning_resources', 'support_tickets', 'news_posts'] loop
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s
                      for each row execute function public.set_updated_at()', t);
  end loop;
end
$$;

------------------------------------------------------------------------------
-- Storage: training-materials/<training_id>/..., learning/<resource_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('training-materials', 'training-materials', false, 20971520,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
         'application/vnd.openxmlformats-officedocument.presentationml.presentation',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('learning', 'learning', false, 52428800,
   array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do nothing;

create policy training_materials_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'training-materials' and exists (
    select 1 from public.trainings t where t.id = public.safe_uuid((storage.foldername(name))[1])));
create policy training_materials_obj_write on storage.objects for insert to authenticated
  with check (bucket_id = 'training-materials' and public.permission_scope('trainings', 'edit') in ('all', 'region'));
create policy training_materials_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'training-materials' and public.permission_scope('trainings', 'edit') in ('all', 'region'));

create policy learning_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'learning' and exists (
    select 1 from public.learning_resources lr where lr.id = public.safe_uuid((storage.foldername(name))[1])));
create policy learning_obj_write on storage.objects for insert to authenticated
  with check (bucket_id = 'learning' and public.permission_scope('learning_resources', 'edit') <> 'none');
create policy learning_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'learning' and public.permission_scope('learning_resources', 'edit') <> 'none');

------------------------------------------------------------------------------
-- Views
create view public.trainings_list with (security_invoker = true) as
select t.*, r.name as region_name, d.name as district_name,
       (select count(*)::integer from public.training_attendance a where a.training_id = t.id) as registered_count,
       (select count(*)::integer from public.training_attendance a where a.training_id = t.id and a.attended) as attended_count,
       (select count(*)::integer from public.training_materials m where m.training_id = t.id) as material_count
from public.trainings t
left join public.regions r on r.id = t.region_id
left join public.districts d on d.id = t.district_id;

create view public.support_tickets_list with (security_invoker = true) as
select t.*, rb.full_name as raised_by_name, ro.key as raised_by_role, ag.full_name as assigned_to_name,
       f.farmer_code, f.region_id, r.name as region_name,
       (select count(*)::integer from public.ticket_messages m where m.ticket_id = t.id) as message_count,
       (select max(m.created_at) from public.ticket_messages m where m.ticket_id = t.id) as last_message_at
from public.support_tickets t
join public.profiles rb on rb.id = t.raised_by
join public.roles ro on ro.id = rb.role_id
left join public.profiles ag on ag.id = t.assigned_to
left join public.farmers f on f.id = t.farmer_id
left join public.regions r on r.id = f.region_id;

grant select on public.trainings_list, public.support_tickets_list to authenticated;

------------------------------------------------------------------------------
-- Default access for the new modules where the matrix still says "no
-- access": every role reads news, and every role can raise its own support
-- tickets. Cells someone already set are left alone.
update public.role_permissions rp
   set scope = 'all'
  from public.roles r, public.permissions pm
 where r.id = rp.role_id and pm.id = rp.permission_id and rp.scope is null
   and pm.module = 'news' and pm.action = 'view' and pm.submodule = ''
   and r.key in ('agronomist', 'lab_technician', 'field_officer', 'agro_dealer', 'service_provider', 'financial_provider');

update public.role_permissions rp
   set scope = 'own'
  from public.roles r, public.permissions pm
 where r.id = rp.role_id and pm.id = rp.permission_id and rp.scope is null
   and pm.module = 'support_tickets' and pm.action in ('view', 'create') and pm.submodule = ''
   and r.key in ('lab_technician', 'field_officer', 'agro_dealer', 'service_provider', 'financial_provider');
