-- Vitality plan pages: how long they have to cook, and "Progress": a weekly
-- check-in (weight, hunger, energy) and a goal weight, all optional and typed
-- by the client on their own page.
-- Run after 0058 and before the code that uses it. Safe to run twice.
alter table public.meal_plan_links
  add column if not exists cook_time text check (cook_time in ('quick', 'half', 'hour', 'any')),
  add column if not exists goal_kg numeric(4, 1) check (goal_kg between 30 and 350);

create table if not exists public.meal_plan_progress (
  link_id uuid not null references public.meal_plan_links(id) on delete cascade,
  day date not null,
  weight_kg numeric(4, 1) check (weight_kg between 30 and 350),
  hunger text check (hunger in ('hungry', 'right', 'full')),
  energy text check (energy in ('low', 'ok', 'great')),
  updated_at timestamptz not null default now(),
  primary key (link_id, day)
);

-- Like the rest of the plan page: only the server, after checking the link.
alter table public.meal_plan_progress enable row level security;
revoke all on public.meal_plan_progress from anon, authenticated;
