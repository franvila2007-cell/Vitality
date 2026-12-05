-- Meal plans are now made as PDFs by the app (see 0045). The hourly cloud
-- task no longer makes Gammas: it only files plans in the Drive library,
-- marks plans sent from the coach's Sent mail, and refreshes the boss's sheet.

-- Nothing is handed to Gamma any more (kept so an old copy of the task does nothing).
create or replace function public.claim_meal_plans_for_gamma(max_plans integer default 5)
returns table(id uuid, request_id uuid, gamma_title text, gamma_prompt text)
language sql security definer set search_path to 'public'
as $$ select null::uuid, null::uuid, null::text, null::text where false $$;

-- Drive library: ticked app plans as well as older Gamma plans. The link in
-- the Doc goes to the plan's review page (or the Gamma, for older plans).
create or replace function public.list_meal_plans_for_library(max_plans integer default 10)
returns table(id uuid, title text, html text)
language sql security definer set search_path to 'public'
as $$
  select p.id,
    r.full_name
      || coalesce(' (' || nullif(replace(r.answers->>'ibf_location', 'IronBodyFit ', ''), '') || ')', '')
      || ' – IronBodyFit Meal Plan – ' || to_char(p.created_at at time zone 'Europe/Malta', 'FMDD Mon YYYY'),
    replace(p.library_html, '{{GAMMA_URL}}', coalesce(p.gamma_url, 'https://vitality-one-zeta.vercel.app/coach/meal-plans/review/' || p.id))
  from meal_plans p join meal_plan_requests r on r.id = p.request_id
  where p.library_html is not null and p.library_doc_url is null
    and ((p.status = 'generated' and p.gamma_url is not null) or p.approved_at is not null)
  order by p.created_at
  limit max_plans;
$$;

-- The boss's list: a plan counts as made once it's in Gamma (older plans) or ticked.
create or replace function public.list_meal_plan_register()
returns table(n bigint, full_name text, location text, made_on date, sent boolean, saved_copy text, gamma_url text)
language sql stable security definer set search_path to 'public'
as $$
  with made as (
    select r.id as request_id, r.full_name, r.answers->>'ibf_location' as loc, p.created_at as made_at, p.library_doc_url, p.gamma_url
    from meal_plan_requests r join meal_plans p on p.request_id = r.id
    where r.source = 'ironbodyfit' and not r.is_test and (p.gamma_url is not null or p.approved_at is not null)
    union all
    select r.id, r.full_name, r.answers->>'ibf_location', r.created_at, null, null
    from meal_plan_requests r
    where r.source = 'ironbodyfit' and not r.is_test and r.status = 'sent'
      and not exists (select 1 from meal_plans p where p.request_id = r.id and (p.gamma_url is not null or p.approved_at is not null))
  ),
  people as (
    select distinct on (lower(regexp_replace(trim(full_name), '\s+', ' ', 'g')))
      lower(regexp_replace(trim(full_name), '\s+', ' ', 'g')) as k, full_name, made_at, library_doc_url, gamma_url,
      (select m2.loc from made m2 where lower(regexp_replace(trim(m2.full_name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(m.full_name), '\s+', ' ', 'g')) and m2.loc is not null limit 1) as loc
    from made m
    order by lower(regexp_replace(trim(full_name), '\s+', ' ', 'g')), made_at
  )
  select row_number() over (order by made_at), full_name,
    coalesce(replace(loc, 'IronBodyFit ', ''), 'Not asked'), (made_at at time zone 'Europe/Malta')::date,
    exists (select 1 from meal_plan_requests r where r.source = 'ironbodyfit' and r.status = 'sent' and lower(regexp_replace(trim(r.full_name), '\s+', ' ', 'g')) = people.k),
    library_doc_url, gamma_url
  from people
  order by made_at;
$$;

-- Tuesday drafts: 07:00 UTC = 08:00 (winter) / 09:00 (summer) in Malta.
select cron.schedule('meal-plan-drafts', '0 7 * * 2',
  $$select net.http_post(url := 'https://vitality-one-zeta.vercel.app/api/meal-plans/drafts', timeout_milliseconds := 5000)$$);
