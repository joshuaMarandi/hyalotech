-- 0010 Field operations: questionnaires, assignments, responses, sync log.
--
-- A survey has versions. The draft version (published_at null) is edited by
-- the builder; publishing freezes it. Responses point at the exact version
-- they were filled against, so later edits never change old answers' meaning.
-- The questionnaire itself is a JSON definition (D-023):
--   {"sections": [{"id", "title", "title_sw", "questions": [{"id", "type",
--     "label", "label_sw", "help", "required", "options": [{"value", "label",
--     "label_sw"}], "min", "max", "show_if": {"question", "op", "value"}}]}]}
-- Answers are a JSON object keyed by question id. Validation of answers
-- against the definition runs in the API (web/src/lib/survey/logic.ts).

------------------------------------------------------------------------------
-- Surveys and versions
------------------------------------------------------------------------------
create table public.surveys (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (length(trim(title)) between 2 and 160),
  title_sw           text check (title_sw is null or length(title_sw) <= 160),
  description        text check (description is null or length(description) <= 2000),
  status             text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  current_version_id uuid, -- latest published version; FK below
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid references auth.users (id) default auth.uid(),
  deleted_at         timestamptz
);

create table public.survey_versions (
  id           uuid primary key default gen_random_uuid(),
  survey_id    uuid not null references public.surveys (id) on delete cascade,
  version      integer not null check (version > 0),
  definition   jsonb not null default '{"sections": []}'::jsonb
               check (jsonb_typeof(definition -> 'sections') = 'array'),
  published_at timestamptz,
  published_by uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  unique (survey_id, version)
);

-- At most one draft per survey.
create unique index survey_versions_one_draft on public.survey_versions (survey_id) where published_at is null;

alter table public.surveys
  add constraint surveys_current_version_fk foreign key (current_version_id) references public.survey_versions (id);

create trigger surveys_set_updated_at before update on public.surveys
  for each row execute function public.set_updated_at();
create trigger survey_versions_set_updated_at before update on public.survey_versions
  for each row execute function public.set_updated_at();

-- Status and current version follow publish_survey(); editors may close and
-- reopen a published survey, and archive it with the delete permission.
create or replace function public.surveys_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.current_version_id := null;
    return new;
  end if;
  if current_setting('hyalotech.publishing', true) is distinct from 'on' then
    if new.current_version_id is distinct from old.current_version_id then
      raise exception 'Use the publish action' using errcode = '42501';
    end if;
    if new.status <> old.status and (old.status = 'draft' or new.status = 'draft') then
      raise exception 'Use the publish action' using errcode = '42501';
    end if;
  end if;
  if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null
     and not public.has_permission('surveys', 'delete') then
    raise exception 'Not allowed to archive surveys' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger surveys_guard before insert or update on public.surveys
  for each row execute function public.surveys_guard();

-- A new survey starts with an empty draft, version 1.
create or replace function public.surveys_create_draft()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.survey_versions (survey_id, version, created_by) values (new.id, 1, auth.uid());
  return new;
end;
$$;

create trigger surveys_create_draft after insert on public.surveys
  for each row execute function public.surveys_create_draft();

-- Published versions are frozen.
create or replace function public.survey_versions_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null then
      raise exception 'A published version cannot be deleted' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.published_at is not null then
    raise exception 'A published version cannot be changed' using errcode = '42501';
  end if;
  if new.published_at is not null and current_setting('hyalotech.publishing', true) is distinct from 'on' then
    raise exception 'Use the publish action' using errcode = '42501';
  end if;
  if new.survey_id <> old.survey_id or new.version <> old.version then
    raise exception 'Survey and version number cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger survey_versions_guard before update or delete on public.survey_versions
  for each row execute function public.survey_versions_guard();

-- Structural checks done at publish time (types and ids). The builder runs the
-- full validation before calling this.
create or replace function public.survey_definition_errors(p_definition jsonb)
returns text[]
language plpgsql
immutable
as $$
declare
  v_errors text[] := '{}';
  v_ids text[] := '{}';
  v_section jsonb;
  v_question jsonb;
  v_count integer := 0;
begin
  for v_section in select * from jsonb_array_elements(coalesce(p_definition -> 'sections', '[]'::jsonb)) loop
    if coalesce(trim(v_section ->> 'title'), '') = '' then
      v_errors := array_append(v_errors, 'section_title');
    end if;
    for v_question in select * from jsonb_array_elements(coalesce(v_section -> 'questions', '[]'::jsonb)) loop
      v_count := v_count + 1;
      if coalesce(v_question ->> 'id', '') = '' or (v_question ->> 'id') = any (v_ids) then
        v_errors := array_append(v_errors, 'question_id');
      end if;
      v_ids := array_append(v_ids, v_question ->> 'id');
      if coalesce(trim(v_question ->> 'label'), '') = '' then
        v_errors := array_append(v_errors, 'question_label');
      end if;
      if (v_question ->> 'type') is null or (v_question ->> 'type') not in
         ('text', 'number', 'single_choice', 'multiple_choice', 'date', 'gps', 'photo', 'signature', 'yes_no', 'rating') then
        v_errors := array_append(v_errors, 'question_type');
      end if;
      if (v_question ->> 'type') in ('single_choice', 'multiple_choice')
         and jsonb_array_length(coalesce(v_question -> 'options', '[]'::jsonb)) < 2 then
        v_errors := array_append(v_errors, 'question_options');
      end if;
    end loop;
  end loop;
  if v_count = 0 then
    v_errors := array_append(v_errors, 'no_questions');
  end if;
  return (select coalesce(array_agg(distinct e), '{}') from unnest(v_errors) e);
end;
$$;

-- Freeze the draft and make it the current version.
create or replace function public.publish_survey(p_survey_id uuid)
returns public.survey_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draft public.survey_versions;
  v_errors text[];
begin
  if not public.has_permission('surveys', 'edit') then
    raise exception 'Not allowed to publish surveys' using errcode = '42501';
  end if;
  select * into v_draft from public.survey_versions where survey_id = p_survey_id and published_at is null;
  if v_draft.id is null then
    raise exception 'This survey has no unpublished changes' using errcode = 'P0002';
  end if;
  v_errors := public.survey_definition_errors(v_draft.definition);
  if cardinality(v_errors) > 0 then
    raise exception 'The questionnaire is not complete: %', array_to_string(v_errors, ', ')
      using errcode = '22023', detail = array_to_string(v_errors, ',');
  end if;

  -- The guards on survey_versions and surveys allow this one transition.
  perform set_config('hyalotech.publishing', 'on', true);
  update public.survey_versions set published_at = now(), published_by = auth.uid()
   where id = v_draft.id returning * into v_draft;
  update public.surveys set status = 'published', current_version_id = v_draft.id where id = p_survey_id;
  perform set_config('hyalotech.publishing', 'off', true);
  perform public.audit_decision('survey_versions', v_draft.id::text, 'APPROVE',
    jsonb_build_object('survey_id', p_survey_id, 'version', v_draft.version));
  return v_draft;
end;
$$;

-- Return the draft version, creating it from the current version if needed.
create or replace function public.survey_draft(p_survey_id uuid)
returns public.survey_versions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draft public.survey_versions;
  v_current jsonb;
begin
  if not public.has_permission('surveys', 'edit') then
    raise exception 'Not allowed to edit surveys' using errcode = '42501';
  end if;
  select * into v_draft from public.survey_versions where survey_id = p_survey_id and published_at is null;
  if v_draft.id is not null then
    return v_draft;
  end if;
  select sv.definition into v_current
    from public.surveys s join public.survey_versions sv on sv.id = s.current_version_id
   where s.id = p_survey_id;
  insert into public.survey_versions (survey_id, version, definition, created_by)
  values (p_survey_id,
          (select coalesce(max(version), 0) + 1 from public.survey_versions where survey_id = p_survey_id),
          coalesce(v_current, '{"sections": []}'::jsonb),
          auth.uid())
  returning * into v_draft;
  return v_draft;
end;
$$;

revoke all on function public.publish_survey(uuid) from public, anon;
revoke all on function public.survey_draft(uuid) from public, anon;
grant execute on function public.publish_survey(uuid) to authenticated;
grant execute on function public.survey_draft(uuid) to authenticated;

alter table public.surveys enable row level security;
alter table public.survey_versions enable row level security;

-- Field staff and response readers see published surveys (archived ones too,
-- so old responses stay readable); editors also see drafts.
create policy surveys_select on public.surveys for select to authenticated
  using (
    (status <> 'draft' and (public.has_permission('surveys', 'view') or public.has_permission('survey_responses', 'view')))
    or public.has_permission('surveys', 'edit')
  );
create policy surveys_insert on public.surveys for insert to authenticated
  with check (public.has_permission('surveys', 'create'));
create policy surveys_update on public.surveys for update to authenticated
  using (public.has_permission('surveys', 'edit') or public.has_permission('surveys', 'delete'))
  with check (public.has_permission('surveys', 'edit') or public.has_permission('surveys', 'delete'));

create policy survey_versions_select on public.survey_versions for select to authenticated
  using (
    (published_at is not null and (public.has_permission('surveys', 'view') or public.has_permission('survey_responses', 'view')))
    or public.has_permission('surveys', 'edit')
  );
create policy survey_versions_insert on public.survey_versions for insert to authenticated
  with check (published_at is null and public.has_permission('surveys', 'edit'));
create policy survey_versions_update on public.survey_versions for update to authenticated
  using (published_at is null and public.has_permission('surveys', 'edit'))
  with check (published_at is null and public.has_permission('surveys', 'edit'));
create policy survey_versions_delete on public.survey_versions for delete to authenticated
  using (published_at is null and public.has_permission('surveys', 'edit'));

------------------------------------------------------------------------------
-- Assignments: surveys and visits given to field officers
------------------------------------------------------------------------------
create table public.survey_assignments (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'survey' check (kind in ('survey', 'visit')),
  survey_id    uuid references public.surveys (id),
  officer_id   uuid not null references public.field_officers (id),
  region_id    smallint references public.regions (id),
  farmer_id    uuid references public.farmers (id),
  target_count integer check (target_count is null or target_count between 1 and 100000),
  due_on       date,
  status       text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'cancelled')),
  notes        text check (notes is null or length(notes) <= 1000),
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) default auth.uid(),
  check (kind = 'visit' or survey_id is not null),
  check (kind = 'survey' or farmer_id is not null)
);

create index survey_assignments_officer_idx on public.survey_assignments (officer_id, status);
create index survey_assignments_survey_idx on public.survey_assignments (survey_id);
create index survey_assignments_region_idx on public.survey_assignments (region_id);
create index survey_assignments_updated_idx on public.survey_assignments (updated_at);

create trigger survey_assignments_set_updated_at before update on public.survey_assignments
  for each row execute function public.set_updated_at();

create or replace function public.survey_assignments_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.region_id is null then
    select region_id into new.region_id from public.field_officers where id = new.officer_id;
  end if;
  if new.survey_id is not null and not exists (
       select 1 from public.surveys where id = new.survey_id and status = 'published' and deleted_at is null) then
    raise exception 'Only published surveys can be assigned' using errcode = '22023';
  end if;
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger survey_assignments_before_write before insert or update of survey_id, officer_id, region_id, status
  on public.survey_assignments for each row execute function public.survey_assignments_before_write();

-- 'own' and 'assigned': the officer's own assignments; 'region': user's region.
create or replace function public.scope_allows_assignment(p_scope text, p_officer_id uuid, p_region_id smallint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_scope
    when 'all' then true
    when 'region' then p_region_id is not null and p_region_id = public.current_region_id()
    when 'assigned' then p_officer_id = public.current_officer_id()
    when 'own' then p_officer_id = public.current_officer_id()
    else false
  end;
$$;

alter table public.survey_assignments enable row level security;

create policy survey_assignments_select on public.survey_assignments for select to authenticated
  using (
    public.scope_allows_assignment(public.permission_scope('survey_assignments', 'view'), officer_id, region_id)
    or officer_id = public.current_officer_id()
  );
-- Creating or changing assignments needs region-wide or company-wide scope.
create policy survey_assignments_insert on public.survey_assignments for insert to authenticated
  with check (
    public.permission_scope('survey_assignments', 'create') in ('region', 'all')
    -- region_id is filled from the officer by the BEFORE trigger, which runs first.
    and public.scope_allows_assignment(public.permission_scope('survey_assignments', 'create'), officer_id, region_id)
  );
create policy survey_assignments_update on public.survey_assignments for update to authenticated
  using (
    public.permission_scope('survey_assignments', 'edit') in ('region', 'all')
    and public.scope_allows_assignment(public.permission_scope('survey_assignments', 'edit'), officer_id, region_id)
  )
  with check (
    public.permission_scope('survey_assignments', 'edit') in ('region', 'all')
    and public.scope_allows_assignment(public.permission_scope('survey_assignments', 'edit'), officer_id, region_id)
  );
create policy survey_assignments_delete on public.survey_assignments for delete to authenticated
  using (
    status = 'pending'
    and public.permission_scope('survey_assignments', 'delete') in ('region', 'all')
    and public.scope_allows_assignment(public.permission_scope('survey_assignments', 'delete'), officer_id, region_id)
  );

-- The officer moves their own assignment along (started, done).
create or replace function public.set_assignment_status(p_assignment_id uuid, p_status text)
returns public.survey_assignments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.survey_assignments;
begin
  select * into v_row from public.survey_assignments where id = p_assignment_id;
  if v_row.id is null then
    raise exception 'Assignment not found' using errcode = 'P0002';
  end if;
  if v_row.officer_id is distinct from public.current_officer_id()
     and not (public.permission_scope('survey_assignments', 'edit') in ('region', 'all')
              and public.scope_allows_assignment(public.permission_scope('survey_assignments', 'edit'), v_row.officer_id, v_row.region_id)) then
    raise exception 'Not allowed to change this assignment' using errcode = '42501';
  end if;
  if v_row.officer_id = public.current_officer_id() and p_status not in ('in_progress', 'completed') then
    raise exception 'Officers can only start or complete assignments' using errcode = '42501';
  end if;
  if v_row.status = 'cancelled' then
    raise exception 'This assignment was cancelled' using errcode = '22023';
  end if;
  update public.survey_assignments set status = p_status where id = p_assignment_id returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.set_assignment_status(uuid, text) from public, anon;
grant execute on function public.set_assignment_status(uuid, text) to authenticated;

------------------------------------------------------------------------------
-- Responses
------------------------------------------------------------------------------
create table public.survey_responses (
  id                uuid primary key default gen_random_uuid(),
  client_uuid       uuid not null unique,
  survey_id         uuid not null references public.surveys (id),
  version_id        uuid not null references public.survey_versions (id),
  assignment_id     uuid references public.survey_assignments (id),
  farmer_id         uuid references public.farmers (id),
  farm_id           uuid references public.farm_plots (id),
  region_id         smallint references public.regions (id),
  answers           jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  lat               numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng               numeric(9, 6) check (lng is null or lng between -180 and 180),
  gps_accuracy_m    numeric(7, 2),
  started_at        timestamptz,
  submitted_at      timestamptz not null default now(),
  submitted_by      uuid not null references auth.users (id) default auth.uid(),
  validation_status text not null default 'pending' check (validation_status in ('pending', 'valid', 'needs_correction')),
  review_note       text check (review_note is null or length(review_note) <= 1000),
  reviewed_by       uuid references auth.users (id),
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

create index survey_responses_survey_idx on public.survey_responses (survey_id, submitted_at desc);
create index survey_responses_assignment_idx on public.survey_responses (assignment_id);
create index survey_responses_farmer_idx on public.survey_responses (farmer_id);
create index survey_responses_submitter_idx on public.survey_responses (submitted_by);
create index survey_responses_updated_idx on public.survey_responses (updated_at);

create trigger survey_responses_set_updated_at before update on public.survey_responses
  for each row execute function public.set_updated_at();

create or replace function public.survey_responses_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_version public.survey_versions;
  v_assignment public.survey_assignments;
begin
  if tg_op = 'INSERT' then
    new.submitted_by := coalesce(auth.uid(), new.submitted_by);
    new.validation_status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.review_note := null;

    select * into v_version from public.survey_versions where id = new.version_id;
    if v_version.id is null or v_version.published_at is null then
      raise exception 'Responses must use a published survey version' using errcode = '22023';
    end if;
    new.survey_id := v_version.survey_id;
    if exists (select 1 from public.surveys where id = new.survey_id and status = 'closed') then
      raise exception 'This survey is closed' using errcode = '22023';
    end if;

    if new.assignment_id is not null then
      select * into v_assignment from public.survey_assignments where id = new.assignment_id;
      if v_assignment.id is null or v_assignment.officer_id is distinct from public.current_officer_id() then
        raise exception 'Assignment does not belong to you' using errcode = '42501';
      end if;
      if v_assignment.status = 'cancelled' then
        raise exception 'This assignment was cancelled' using errcode = '22023';
      end if;
      new.farmer_id := coalesce(new.farmer_id, v_assignment.farmer_id);
    end if;
  else
    if new.client_uuid <> old.client_uuid or new.survey_id <> old.survey_id or new.version_id <> old.version_id
       or new.submitted_by <> old.submitted_by then
      raise exception 'Survey, version and submitter cannot be changed' using errcode = '42501';
    end if;
    -- Review fields change only through review_response().
    if current_setting('hyalotech.reviewing', true) is distinct from 'on'
       and (new.validation_status is distinct from old.validation_status
            or new.review_note is distinct from old.review_note
            or new.reviewed_by is distinct from old.reviewed_by
            or new.reviewed_at is distinct from old.reviewed_at) then
      raise exception 'Use the review action to change validation status' using errcode = '42501';
    end if;
    if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null
       and not public.has_permission('survey_responses', 'delete') then
      raise exception 'Not allowed to archive responses' using errcode = '42501';
    end if;
    if current_setting('hyalotech.reviewing', true) is distinct from 'on' then
      if old.validation_status = 'valid' then
        raise exception 'A validated response cannot be edited' using errcode = '42501';
      end if;
      -- A corrected response goes back for review.
      if new.answers is distinct from old.answers and old.validation_status = 'needs_correction' then
        new.validation_status := 'pending';
      end if;
    end if;
  end if;

  if new.farm_id is not null then
    select farmer_id into strict new.farmer_id from public.farm_plots where id = new.farm_id;
  end if;
  if new.farmer_id is not null then
    select region_id into new.region_id from public.farmers where id = new.farmer_id;
  end if;
  if new.region_id is null then
    select coalesce(fo.region_id, p.region_id) into new.region_id
      from public.profiles p left join public.field_officers fo on fo.profile_id = p.id
     where p.id = new.submitted_by;
  end if;
  return new;
end;
$$;

create trigger survey_responses_before_write before insert or update on public.survey_responses
  for each row execute function public.survey_responses_before_write();

-- A response moves its assignment along: a visit (one farmer) is done, a
-- survey assignment is in progress until its target is reached.
create or replace function public.survey_responses_progress()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.survey_assignments;
  v_done integer;
begin
  if new.assignment_id is null then
    return new;
  end if;
  select * into v_assignment from public.survey_assignments where id = new.assignment_id;
  if v_assignment.status in ('completed', 'cancelled') then
    return new;
  end if;
  select count(*) into v_done from public.survey_responses
   where assignment_id = new.assignment_id and deleted_at is null;
  update public.survey_assignments
     set status = case
           when v_assignment.farmer_id is not null then 'completed'
           when v_assignment.target_count is not null and v_done >= v_assignment.target_count then 'completed'
           else 'in_progress'
         end
   where id = new.assignment_id;
  return new;
end;
$$;

create trigger survey_responses_progress after insert on public.survey_responses
  for each row execute function public.survey_responses_progress();

-- 'own': responses the user submitted. 'assigned': those plus responses about
-- farmers assigned to the officer. 'region': responses in the user's region.
create or replace function public.scope_allows_response(
  p_scope text, p_farmer_id uuid, p_region_id smallint, p_submitted_by uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_scope
    when 'all' then true
    when 'region' then p_region_id is not null and p_region_id = public.current_region_id()
    when 'assigned' then p_submitted_by = auth.uid()
      or (p_farmer_id is not null and public.scope_allows_farmer('assigned', p_farmer_id, null, null, null))
    when 'own' then p_submitted_by = auth.uid()
    else false
  end;
$$;

alter table public.survey_responses enable row level security;

create policy survey_responses_select on public.survey_responses for select to authenticated
  using (
    (deleted_at is null and public.scope_allows_response(public.permission_scope('survey_responses', 'view'), farmer_id, region_id, submitted_by))
    or (deleted_at is not null and public.permission_scope('survey_responses', 'delete') = 'all')
  );
create policy survey_responses_insert on public.survey_responses for insert to authenticated
  with check (
    public.has_permission('survey_responses', 'create')
    and submitted_by = auth.uid()
    and (farmer_id is null or public.can_access_farmer(farmer_id, 'view'))
  );
create policy survey_responses_update on public.survey_responses for update to authenticated
  using (
    public.scope_allows_response(public.permission_scope('survey_responses', 'edit'), farmer_id, region_id, submitted_by)
    or public.scope_allows_response(public.permission_scope('survey_responses', 'delete'), farmer_id, region_id, submitted_by)
  )
  with check (
    public.scope_allows_response(public.permission_scope('survey_responses', 'edit'), farmer_id, region_id, submitted_by)
    or public.scope_allows_response(public.permission_scope('survey_responses', 'delete'), farmer_id, region_id, submitted_by)
  );
-- No DELETE policy: responses are archived (deleted_at).

-- Mark a response Valid or Needs correction (approve permission in scope).
create or replace function public.review_response(p_response_id uuid, p_status text, p_note text default null)
returns public.survey_responses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.survey_responses;
begin
  if p_status not in ('valid', 'needs_correction', 'pending') then
    raise exception 'Unknown status %', p_status using errcode = '22023';
  end if;
  select * into v_row from public.survey_responses where id = p_response_id and deleted_at is null;
  if v_row.id is null then
    raise exception 'Response not found' using errcode = 'P0002';
  end if;
  if not public.scope_allows_response(public.permission_scope('survey_responses', 'approve'),
                                       v_row.farmer_id, v_row.region_id, v_row.submitted_by) then
    raise exception 'Not allowed to review this response' using errcode = '42501';
  end if;
  if p_status = 'needs_correction' and coalesce(trim(p_note), '') = '' then
    raise exception 'Say what needs correcting' using errcode = '22023';
  end if;

  perform set_config('hyalotech.reviewing', 'on', true);
  update public.survey_responses
     set validation_status = p_status,
         review_note = nullif(trim(coalesce(p_note, '')), ''),
         reviewed_by = case when p_status = 'pending' then null else auth.uid() end,
         reviewed_at = case when p_status = 'pending' then null else now() end
   where id = p_response_id
  returning * into v_row;
  perform set_config('hyalotech.reviewing', 'off', true);

  perform public.audit_decision('survey_responses', p_response_id::text,
    case when p_status = 'valid' then 'APPROVE' else 'REJECT' end,
    jsonb_build_object('validation_status', p_status, 'note', p_note));
  return v_row;
end;
$$;

revoke all on function public.review_response(uuid, text, text) from public, anon;
grant execute on function public.review_response(uuid, text, text) to authenticated;

------------------------------------------------------------------------------
-- Photos and signatures: survey-media/<response client_uuid>/<file>
-- The path is known offline, so the answer holds it before the upload.
------------------------------------------------------------------------------
create or replace function public.can_access_response_media(p_client_uuid uuid, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
      when p_write then r.submitted_by = auth.uid() and r.validation_status <> 'valid'
      else public.scope_allows_response(public.permission_scope('survey_responses', 'view'),
                                         r.farmer_id, r.region_id, r.submitted_by)
    end
    from public.survey_responses r
    where r.client_uuid = p_client_uuid and r.deleted_at is null
  ), false);
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('survey-media', 'survey-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy survey_media_select on storage.objects for select to authenticated
  using (bucket_id = 'survey-media'
         and public.can_access_response_media(public.safe_uuid((storage.foldername(name))[1]), false));
create policy survey_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'survey-media'
              and public.can_access_response_media(public.safe_uuid((storage.foldername(name))[1]), true));
create policy survey_media_update on storage.objects for update to authenticated
  using (bucket_id = 'survey-media'
         and public.can_access_response_media(public.safe_uuid((storage.foldername(name))[1]), true));

------------------------------------------------------------------------------
-- Sync log: one row per item the Android app pushed
------------------------------------------------------------------------------
create table public.sync_events (
  id          bigint generated always as identity primary key,
  profile_id  uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  device_id   text not null check (length(device_id) between 1 and 100),
  table_name  text not null,
  client_uuid uuid,
  operation   text not null check (operation in ('insert', 'update', 'status')),
  result      text not null check (result in ('applied', 'duplicate', 'conflict', 'rejected')),
  error_code  text,
  conflict    jsonb,
  client_ts   timestamptz,
  created_at  timestamptz not null default now()
);

create index sync_events_profile_idx on public.sync_events (profile_id, created_at desc);
create index sync_events_client_uuid_idx on public.sync_events (client_uuid);

alter table public.sync_events enable row level security;
create policy sync_events_select on public.sync_events for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('audit_log', 'view'));
create policy sync_events_insert on public.sync_events for insert to authenticated
  with check (profile_id = auth.uid());
revoke update, delete on public.sync_events from authenticated, anon;

------------------------------------------------------------------------------
-- Default permissions for the new workflows
------------------------------------------------------------------------------
-- Field officers may record an assignment's progress through set_assignment_status();
-- reviewers need survey_responses.approve (Admin has it already).
-- Agronomists may review responses about farms (company-wide).
update public.role_permissions rp set scope = 'all'
  from public.roles r, public.permissions pm
 where rp.role_id = r.id and rp.permission_id = pm.id
   and r.key = 'agronomist' and pm.module = 'survey_responses' and pm.submodule = '' and pm.action = 'approve';

------------------------------------------------------------------------------
-- List views
------------------------------------------------------------------------------
create view public.surveys_list with (security_invoker = true) as
select
  s.id, s.title, s.title_sw, s.description, s.status, s.current_version_id,
  s.created_at, s.updated_at, s.created_by, s.deleted_at,
  cv.version as current_version,
  cv.published_at,
  (select coalesce(sum(jsonb_array_length(coalesce(sec -> 'questions', '[]'::jsonb))), 0)::integer
     from jsonb_array_elements(cv.definition -> 'sections') sec) as question_count,
  exists (select 1 from public.survey_versions d where d.survey_id = s.id and d.published_at is null
          and (cv.id is null or d.definition is distinct from cv.definition)) as has_draft,
  (select count(*)::integer from public.survey_responses r where r.survey_id = s.id and r.deleted_at is null) as response_count,
  (select count(*)::integer from public.survey_assignments a where a.survey_id = s.id and a.status in ('pending', 'in_progress')) as open_assignments
from public.surveys s
left join public.survey_versions cv on cv.id = s.current_version_id;

create view public.survey_assignments_list with (security_invoker = true) as
select
  a.id, a.kind, a.survey_id, a.officer_id, a.region_id, a.farmer_id, a.target_count, a.due_on,
  a.status, a.notes, a.completed_at, a.created_at, a.updated_at, a.created_by,
  s.title as survey_title, s.title_sw as survey_title_sw,
  coalesce(nullif(p.full_name, ''), p.email::text) as officer_name,
  r.name as region_name,
  f.farmer_code, f.full_name as farmer_name,
  (select count(*)::integer from public.survey_responses sr where sr.assignment_id = a.id and sr.deleted_at is null) as response_count,
  (a.due_on is not null and a.due_on < current_date and a.status in ('pending', 'in_progress')) as overdue
from public.survey_assignments a
left join public.surveys s on s.id = a.survey_id
left join public.field_officers fo on fo.id = a.officer_id
left join public.profiles p on p.id = fo.profile_id
left join public.regions r on r.id = a.region_id
left join public.farmers f on f.id = a.farmer_id;

create view public.survey_responses_list with (security_invoker = true) as
select
  sr.id, sr.client_uuid, sr.survey_id, sr.version_id, sr.assignment_id, sr.farmer_id, sr.farm_id,
  sr.region_id, sr.answers, sr.lat, sr.lng, sr.gps_accuracy_m, sr.started_at, sr.submitted_at,
  sr.submitted_by, sr.validation_status, sr.review_note, sr.reviewed_by, sr.reviewed_at,
  sr.created_at, sr.updated_at, sr.deleted_at,
  s.title as survey_title, s.title_sw as survey_title_sw,
  sv.version,
  f.farmer_code, f.full_name as farmer_name,
  fp.farm_code,
  r.name as region_name,
  coalesce(nullif(p.full_name, ''), p.email::text) as submitted_by_name,
  coalesce(nullif(rv.full_name, ''), rv.email::text) as reviewed_by_name
from public.survey_responses sr
join public.surveys s on s.id = sr.survey_id
join public.survey_versions sv on sv.id = sr.version_id
left join public.farmers f on f.id = sr.farmer_id
left join public.farm_plots fp on fp.id = sr.farm_id
left join public.regions r on r.id = sr.region_id
left join public.profiles p on p.id = sr.submitted_by
left join public.profiles rv on rv.id = sr.reviewed_by;

grant select on public.surveys_list, public.survey_assignments_list, public.survey_responses_list to authenticated;

------------------------------------------------------------------------------
-- Audit
------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['surveys', 'survey_versions', 'survey_assignments', 'survey_responses'] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row_change()', t);
  end loop;
end
$$;
