-- Vitality plan pages: what they really ate, snacks and drinks, what to order
-- when eating out, and training. Run after 0059 and before the code that uses
-- it. Safe to run twice. RLS stays as it is: on, no policies, server only.
alter table public.meal_plan_client_meals
  -- what was eaten and its numbers on the day it was logged, so a rebuilt plan never changes the past
  add column if not exists had jsonb,
  -- the order they picked when eating out (src/lib/clientPlan/eatingOut.ts)
  add column if not exists out_order text check (length(out_order) <= 40);
-- 'extra' is the day's snacks and drinks, in one row.
alter table public.meal_plan_client_meals drop constraint if exists meal_plan_client_meals_slot_check;
alter table public.meal_plan_client_meals add constraint meal_plan_client_meals_slot_check check (slot in ('breakfast', 'lunch', 'dinner', 'extra'));
-- 'tracked': they told us what it was.
alter table public.meal_plan_client_meals drop constraint if exists meal_plan_client_meals_other_check;
alter table public.meal_plan_client_meals add constraint meal_plan_client_meals_other_check check (other in ('same', 'bigger', 'much_bigger', 'skipped', 'tracked'));

-- How often the AI helped read a meal today, to keep its cost in check.
alter table public.meal_plan_links add column if not exists reads jsonb not null default '{}';

-- One row per kind of training a day.
create table if not exists public.meal_plan_training (
  link_id uuid not null references public.meal_plan_links(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('weights', 'cardio', 'sport', 'class', 'walk')),
  minutes integer check (minutes between 1 and 600),
  -- [{ name, kg, reps, sets }]
  lifts jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (link_id, day, kind)
);
alter table public.meal_plan_training enable row level security;
revoke all on public.meal_plan_training from anon, authenticated;
