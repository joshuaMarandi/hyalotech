------------------------------------------------------------------------------
-- 0028: save a fertilizer programme (header, requirements, steps) in one go.
-- Runs as the caller, so the crop_requirements permissions and RLS apply.
------------------------------------------------------------------------------
create or replace function public.save_crop_programme(p_programme jsonb, p_requirements jsonb, p_steps jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(p_programme ->> 'id', '')::uuid;
begin
  if jsonb_typeof(p_requirements) <> 'array' or jsonb_typeof(p_steps) <> 'array' then
    raise exception 'Requirements and steps must be lists' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.crop_programmes (crop, name, yield_goal_t_acre, soil_volume_m3_acre, notes, is_active)
    values (p_programme ->> 'crop', p_programme ->> 'name', (p_programme ->> 'yield_goal_t_acre')::numeric,
            coalesce((p_programme ->> 'soil_volume_m3_acre')::numeric, 735), nullif(p_programme ->> 'notes', ''),
            coalesce((p_programme ->> 'is_active')::boolean, true))
    returning id into v_id;
  else
    update public.crop_programmes
       set crop = p_programme ->> 'crop',
           name = p_programme ->> 'name',
           yield_goal_t_acre = (p_programme ->> 'yield_goal_t_acre')::numeric,
           soil_volume_m3_acre = coalesce((p_programme ->> 'soil_volume_m3_acre')::numeric, 735),
           notes = nullif(p_programme ->> 'notes', ''),
           is_active = coalesce((p_programme ->> 'is_active')::boolean, true)
     where id = v_id and deleted_at is null;
    if not found then
      raise exception 'Programme not found or not editable' using errcode = '42501';
    end if;
  end if;

  delete from public.programme_requirements where programme_id = v_id;
  insert into public.programme_requirements (programme_id, nutrient, per_t_yield, constant, soil_parameter, soil_factor)
  select v_id, r.nutrient, coalesce(r.per_t_yield, 0), coalesce(r.constant, 0), nullif(r.soil_parameter, ''), coalesce(r.soil_factor, 1)
    from jsonb_to_recordset(p_requirements)
      as r (nutrient text, per_t_yield numeric, constant numeric, soil_parameter text, soil_factor numeric);

  delete from public.programme_steps where programme_id = v_id;
  insert into public.programme_steps (programme_id, position, stage, timing, dap_from, dap_to, product_id, method, nutrient,
                                      share, fixed_rate, decimals, calc_order, in_balance, how_to_apply)
  select v_id, e.ord, s.stage, nullif(s.timing, ''), s.dap_from, s.dap_to, s.product_id, s.method, nullif(s.nutrient, ''),
         s.share, s.fixed_rate, coalesce(s.decimals, 0), coalesce(s.calc_order, 0), coalesce(s.in_balance, true), nullif(s.how_to_apply, '')
    from jsonb_array_elements(p_steps) with ordinality as e (step, ord)
    cross join lateral jsonb_to_record(e.step)
      as s (stage text, timing text, dap_from integer, dap_to integer, product_id uuid, method text, nutrient text, share numeric,
            fixed_rate numeric, decimals smallint, calc_order smallint, in_balance boolean, how_to_apply text);

  return v_id;
end
$$;

revoke all on function public.save_crop_programme(jsonb, jsonb, jsonb) from public;
grant execute on function public.save_crop_programme(jsonb, jsonb, jsonb) to authenticated;
