-- DEMO DATA ONLY. Do not load into production.
-- One published, bilingual questionnaire so the builder, assignments and the
-- Android app have something to show. Re-running the file changes nothing.

insert into public.surveys (id, title, title_sw, description)
values ('5e1d0000-0000-4000-8000-000000000001',
        'Baseline household survey 2026/27',
        'Dodoso la msingi la kaya 2026/27',
        'Household, land and input use at the start of the 2026/27 season.')
on conflict (id) do nothing;

do $$
declare
  v_survey constant uuid := '5e1d0000-0000-4000-8000-000000000001';
  v_version public.survey_versions;
begin
  select * into v_version from public.survey_versions where survey_id = v_survey and version = 1;
  if v_version.published_at is not null then
    return;
  end if;

  update public.survey_versions set definition = $json$
{"sections": [
  {"id": "s_household", "title": "Household", "title_sw": "Kaya", "questions": [
    {"id": "q_respondent", "type": "single_choice", "required": true,
     "label": "Who is answering?", "label_sw": "Nani anajibu?",
     "options": [
       {"value": "farmer", "label": "The registered farmer", "label_sw": "Mkulima aliyesajiliwa"},
       {"value": "spouse", "label": "Spouse", "label_sw": "Mwenzi"},
       {"value": "other", "label": "Other household member", "label_sw": "Mwanakaya mwingine"}]},
    {"id": "q_household_size", "type": "number", "required": true, "min": 1, "max": 40,
     "label": "How many people live in the household?", "label_sw": "Watu wangapi wanaishi katika kaya?"},
    {"id": "q_women_work", "type": "number", "min": 0, "max": 40,
     "label": "How many women work on the farm?", "label_sw": "Wanawake wangapi wanafanya kazi shambani?"}]},
  {"id": "s_land", "title": "Land and water", "title_sw": "Ardhi na maji", "questions": [
    {"id": "q_total_acres", "type": "number", "required": true, "min": 0.1, "max": 5000,
     "label": "Total land farmed this season (acres)", "label_sw": "Jumla ya ardhi inayolimwa msimu huu (ekari)",
     "help": "Include rented land.", "help_sw": "Jumuisha ardhi ya kukodi."},
    {"id": "q_irrigation", "type": "yes_no", "required": true,
     "label": "Do you irrigate any of your land?", "label_sw": "Je, unamwagilia sehemu yoyote ya ardhi yako?"},
    {"id": "q_water_source", "type": "single_choice", "required": true,
     "label": "Main source of irrigation water", "label_sw": "Chanzo kikuu cha maji ya umwagiliaji",
     "options": [
       {"value": "river", "label": "River or stream", "label_sw": "Mto au kijito"},
       {"value": "borehole", "label": "Borehole or well", "label_sw": "Kisima"},
       {"value": "scheme", "label": "Irrigation scheme canal", "label_sw": "Mfereji wa skimu"},
       {"value": "rain_harvest", "label": "Harvested rainwater", "label_sw": "Maji ya mvua yaliyovunwa"}],
     "show_if": {"question": "q_irrigation", "op": "equals", "value": true}},
    {"id": "q_pump", "type": "yes_no",
     "label": "Do you use a pump?", "label_sw": "Je, unatumia pampu?",
     "show_if": {"question": "q_irrigation", "op": "equals", "value": true}}]},
  {"id": "s_inputs", "title": "Inputs", "title_sw": "Pembejeo", "questions": [
    {"id": "q_inputs", "type": "multiple_choice",
     "label": "Which inputs did you use last season?", "label_sw": "Ulitumia pembejeo zipi msimu uliopita?",
     "options": [
       {"value": "improved_seed", "label": "Improved seed", "label_sw": "Mbegu bora"},
       {"value": "dap", "label": "DAP fertilizer", "label_sw": "Mbolea ya DAP"},
       {"value": "urea", "label": "Urea", "label_sw": "Urea"},
       {"value": "foliar", "label": "Foliar fertilizer", "label_sw": "Mbolea ya majani"},
       {"value": "manure", "label": "Manure or compost", "label_sw": "Samadi au mboji"},
       {"value": "pesticide", "label": "Pesticides", "label_sw": "Viuatilifu"}]},
    {"id": "q_fertilizer_bags", "type": "number", "min": 0, "max": 2000,
     "label": "Bags of fertilizer used (50 kg)", "label_sw": "Mifuko ya mbolea iliyotumika (kilo 50)",
     "show_if": {"question": "q_inputs", "op": "answered"}},
    {"id": "q_soil_test", "type": "yes_no", "required": true,
     "label": "Has your soil ever been tested?", "label_sw": "Je, udongo wako umewahi kupimwa?"},
    {"id": "q_season_rating", "type": "rating", "max": 5,
     "label": "How good was last season's harvest?", "label_sw": "Mavuno ya msimu uliopita yalikuwa mazuri kiasi gani?"}]},
  {"id": "s_confirm", "title": "Confirmation", "title_sw": "Uthibitisho", "questions": [
    {"id": "q_homestead", "type": "gps",
     "label": "Homestead location", "label_sw": "Mahali pa makazi"},
    {"id": "q_farm_photo", "type": "photo",
     "label": "Photo of the main field", "label_sw": "Picha ya shamba kuu"},
    {"id": "q_consent", "type": "signature", "required": true,
     "label": "Farmer signature (consent to store this information)",
     "label_sw": "Sahihi ya mkulima (ridhaa ya kuhifadhi taarifa hizi)"}]}
]}
$json$::jsonb
  where id = v_version.id;

  -- Same transition publish_survey() makes, without a signed-in user.
  perform set_config('hyalotech.publishing', 'on', true);
  update public.survey_versions set published_at = now() where id = v_version.id;
  update public.surveys set status = 'published', current_version_id = v_version.id where id = v_survey;
  perform set_config('hyalotech.publishing', 'off', true);
end
$$;
