-- Part 7: surveys
-- * Agronomists create questionnaires and assign them to field officers.
-- * A "table" question: the author defines typed columns, the officer adds rows.
-- * Supporting documents and photos attached to a response.

------------------------------------------------------------------------------
-- Agronomists author and assign surveys (admin rights unchanged)
------------------------------------------------------------------------------
insert into public.role_permissions (role_id, permission_id, scope, admin_editable)
select r.id, pm.id, 'all', true
from public.roles r
join public.permissions pm on pm.submodule = ''
 and ((pm.module = 'surveys' and pm.action in ('view', 'create', 'edit', 'delete', 'export'))
   or (pm.module = 'survey_assignments' and pm.action in ('view', 'create', 'edit', 'delete', 'export'))
   or (pm.module = 'survey_responses' and pm.action in ('view', 'approve', 'export')))
where r.key = 'agronomist'
on conflict (role_id, permission_id) do update set scope = excluded.scope;

------------------------------------------------------------------------------
-- Table questions in the publish-time structural check
------------------------------------------------------------------------------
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
  v_column jsonb;
  v_col_ids text[];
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
         ('text', 'number', 'single_choice', 'multiple_choice', 'date', 'gps', 'photo', 'signature', 'yes_no', 'rating', 'table') then
        v_errors := array_append(v_errors, 'question_type');
      end if;
      if (v_question ->> 'type') in ('single_choice', 'multiple_choice')
         and jsonb_array_length(coalesce(v_question -> 'options', '[]'::jsonb)) < 2 then
        v_errors := array_append(v_errors, 'question_options');
      end if;
      if (v_question ->> 'type') = 'table' then
        if jsonb_typeof(v_question -> 'columns') is distinct from 'array'
           or jsonb_array_length(v_question -> 'columns') not between 1 and 12 then
          v_errors := array_append(v_errors, 'table_columns');
        else
          v_col_ids := '{}';
          for v_column in select * from jsonb_array_elements(v_question -> 'columns') loop
            if coalesce(v_column ->> 'id', '') = '' or (v_column ->> 'id') = any (v_col_ids) then
              v_errors := array_append(v_errors, 'question_id');
            end if;
            v_col_ids := array_append(v_col_ids, v_column ->> 'id');
            if coalesce(trim(v_column ->> 'label'), '') = '' then
              v_errors := array_append(v_errors, 'column_label');
            end if;
            if (v_column ->> 'type') is null or (v_column ->> 'type') not in ('text', 'number', 'date', 'yes_no', 'single_choice') then
              v_errors := array_append(v_errors, 'question_type');
            end if;
            if (v_column ->> 'type') = 'single_choice'
               and jsonb_array_length(coalesce(v_column -> 'options', '[]'::jsonb)) < 2 then
              v_errors := array_append(v_errors, 'question_options');
            end if;
          end loop;
        end if;
      end if;
    end loop;
  end loop;
  if v_count = 0 then
    v_errors := array_append(v_errors, 'no_questions');
  end if;
  return (select coalesce(array_agg(distinct e), '{}') from unnest(v_errors) e);
end;
$$;

------------------------------------------------------------------------------
-- Attachments on a response
-- A list on the response itself, so the Android app sends it with the answers
-- and uploads the files later through its offline queue. Every file lives in
-- the response's own folder: <client_uuid>/<name>.
------------------------------------------------------------------------------
alter table public.survey_responses
  add column attachments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 20);

create or replace function public.survey_responses_attachments_check()
returns trigger
language plpgsql
as $$
declare
  v_item jsonb;
  v_paths text[] := '{}';
begin
  for v_item in select * from jsonb_array_elements(new.attachments) loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'path', '') not like new.client_uuid::text || '/%'
       or (v_item ->> 'path') like '%..%'
       or coalesce(trim(v_item ->> 'name'), '') = ''
       or length(v_item ->> 'name') > 200
       or length(coalesce(v_item ->> 'caption', '')) > 300 then
      raise exception 'Attachment is not valid for this response' using errcode = '22023';
    end if;
    if (v_item ->> 'path') = any (v_paths) then
      raise exception 'The same attachment is listed twice' using errcode = '22023';
    end if;
    v_paths := array_append(v_paths, v_item ->> 'path');
  end loop;
  return new;
end;
$$;

create trigger survey_responses_attachments_check before insert or update of attachments on public.survey_responses
  for each row execute function public.survey_responses_attachments_check();

-- The submitter and staff with edit rights may change the list until the response is validated.
create or replace function public.set_response_attachments(p_response uuid, p_attachments jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.survey_responses;
begin
  select * into v_row from public.survey_responses where id = p_response and deleted_at is null;
  if v_row.id is null then
    raise exception 'Response not found' using errcode = 'P0002';
  end if;
  if v_row.validation_status = 'valid' then
    raise exception 'A validated response cannot be edited' using errcode = '42501';
  end if;
  if not (v_row.submitted_by = auth.uid()
          or public.scope_allows_response(public.permission_scope('survey_responses', 'edit'),
                                          v_row.farmer_id, v_row.region_id, v_row.submitted_by)) then
    raise exception 'Not allowed to change attachments of this response' using errcode = '42501';
  end if;
  update public.survey_responses set attachments = coalesce(p_attachments, '[]'::jsonb) where id = p_response;
end;
$$;
revoke all on function public.set_response_attachments(uuid, jsonb) from public, anon;
grant execute on function public.set_response_attachments(uuid, jsonb) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('survey-attachments', 'survey-attachments', false, 10485760, array[
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

-- Who may upload or remove files: the same people as set_response_attachments.
create or replace function public.can_write_response_files(p_client_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select r.validation_status <> 'valid'
       and (r.submitted_by = auth.uid()
            or public.scope_allows_response(public.permission_scope('survey_responses', 'edit'), r.farmer_id, r.region_id, r.submitted_by))
    from public.survey_responses r
    where r.client_uuid = p_client_uuid and r.deleted_at is null
  ), false);
$$;
revoke all on function public.can_write_response_files(uuid) from public, anon;
grant execute on function public.can_write_response_files(uuid) to authenticated;

create policy survey_attachments_select on storage.objects for select to authenticated
  using (bucket_id = 'survey-attachments'
         and public.can_access_response_media(public.safe_uuid((storage.foldername(name))[1]), false));
create policy survey_attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'survey-attachments'
              and public.can_write_response_files(public.safe_uuid((storage.foldername(name))[1])));
create policy survey_attachments_update on storage.objects for update to authenticated
  using (bucket_id = 'survey-attachments'
         and public.can_write_response_files(public.safe_uuid((storage.foldername(name))[1])));
create policy survey_attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'survey-attachments'
         and public.can_write_response_files(public.safe_uuid((storage.foldername(name))[1])));

------------------------------------------------------------------------------
-- The list view gains the attachments and the assignment's officer
------------------------------------------------------------------------------
create or replace view public.survey_responses_list with (security_invoker = true) as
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
  coalesce(nullif(rv.full_name, ''), rv.email::text) as reviewed_by_name,
  sr.attachments,
  jsonb_array_length(sr.attachments) as attachment_count
from public.survey_responses sr
join public.surveys s on s.id = sr.survey_id
join public.survey_versions sv on sv.id = sr.version_id
left join public.farmers f on f.id = sr.farmer_id
left join public.farm_plots fp on fp.id = sr.farm_id
left join public.regions r on r.id = sr.region_id
left join public.profiles p on p.id = sr.submitted_by
left join public.profiles rv on rv.id = sr.reviewed_by;
