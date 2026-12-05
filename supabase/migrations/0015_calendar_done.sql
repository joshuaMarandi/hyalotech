-- Farmers (and officers on their behalf) tick off calendar tasks from the
-- phone. They may only view the plan, so this runs as definer and checks that
-- the caller can see the approved recommendation.

create or replace function public.set_calendar_done(p_entry_id uuid, p_done boolean, p_at timestamptz default null)
returns public.application_calendar
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.application_calendar;
  v_status text;
  v_prev text := current_setting('hyalotech.rec_decision', true);
begin
  select c.* into e from public.application_calendar c where c.id = p_entry_id for update;
  if e.id is null or not public.can_access_recommendation(e.recommendation_id, 'view') then
    raise exception 'Calendar entry not found' using errcode = 'P0002';
  end if;
  select status into v_status from public.recommendations where id = e.recommendation_id;
  if v_status <> 'approved' then
    raise exception 'Only approved plans can be updated' using errcode = '22023';
  end if;
  update public.application_calendar
     set done_at = case when p_done then least(coalesce(p_at, now()), now()) else null end
   where id = e.id
  returning * into e;
  -- Touch the plan so the next pull sends it again (only updated_at changes).
  perform set_config('hyalotech.rec_decision', 'on', true);
  update public.recommendations set updated_at = now() where id = e.recommendation_id;
  perform set_config('hyalotech.rec_decision', coalesce(v_prev, ''), true);
  return e;
end;
$$;

revoke all on function public.set_calendar_done(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.set_calendar_done(uuid, boolean, timestamptz) to authenticated;
