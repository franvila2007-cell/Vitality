-- Vitality plan pages: fuller workouts, what they paid for food, dishes they
-- loved or didn't, and water. Run after 0060 and before the code that uses it.
-- Safe to run twice. RLS stays as it is: on, no policies, server only.

-- lifts now holds every set: [{ name, sets: [{ kg, reps }] }]. Older rows keep
-- their shape and are still read (src/lib/clientPlan/training.ts).
alter table public.meal_plan_training
  -- { title, km, effort, note }
  add column if not exists details jsonb not null default '{}';

alter table public.meal_plan_links
  -- their own saved workouts: [{ name, lifts: [names] }]
  add column if not exists routines jsonb not null default '[]',
  -- by dish name: { v: 'love' | 'no', day, run }
  add column if not exists ratings jsonb not null default '{}';

-- What they typed that they paid. The whole receipt is the row named 'receipt'.
alter table public.meal_plan_shopping
  add column if not exists paid_cents integer check (paid_cents between 1 and 200000);

-- Glasses of water, on the day's 'extra' row.
alter table public.meal_plan_client_meals
  add column if not exists water smallint check (water between 0 and 30);
