-- Meal plans without Gamma: the app makes the PDF itself, the coach ticks
-- each plan on a review screen, and every Tuesday the ticked plans go into
-- Gmail drafts to the gym (one draft per location, one PDF per plan).

-- The coach's tick, and which Tuesday draft the plan went into.
alter table public.meal_plans
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists pdf_path text,
  add column if not exists drafted_at timestamptz,
  add column if not exists draft_id uuid;

-- Photos the coach approved or rejected, so the app learns:
-- approved photos are reused for the same dish, rejected ones never come back
-- for that dish (dish_key) or that protein + carb combination (food_key).
create table if not exists public.meal_photo_library (
  id uuid primary key default gen_random_uuid(),
  dish_key text not null,
  food_key text not null,
  recipe_name text not null,
  url text not null,
  source text not null,
  source_id text not null,
  verdict text not null check (verdict in ('approved', 'rejected')),
  created_at timestamptz not null default now(),
  unique (dish_key, source, source_id)
);
create index if not exists meal_photo_library_food on public.meal_photo_library (food_key, verdict);
alter table public.meal_photo_library enable row level security;
create policy meal_photo_library_coach on public.meal_photo_library
  for all using (public.is_coach()) with check (public.is_coach());

-- The Tuesday drafts (one per location per week).
create table if not exists public.meal_plan_drafts (
  id uuid primary key default gen_random_uuid(),
  partner text not null default 'ironbodyfit',
  location text not null,
  week_of date not null,
  gmail_draft_id text,
  plan_ids uuid[] not null default '{}',
  status text not null default 'drafted' check (status in ('drafted', 'sent', 'deleted', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.meal_plan_drafts enable row level security;
create policy meal_plan_drafts_coach_read on public.meal_plan_drafts
  for select using (public.is_coach());

-- The coach's Gmail connection (one account). Only the server reads it:
-- RLS on with no policies, so the refresh token never reaches a browser.
create table if not exists public.gmail_connection (
  id smallint primary key default 1 check (id = 1),
  email text not null,
  refresh_token text not null,
  connected_at timestamptz not null default now()
);
alter table public.gmail_connection enable row level security;

-- Finished PDFs, private (the app hands out short signed links).
insert into storage.buckets (id, name, public)
values ('meal-plan-pdfs', 'meal-plan-pdfs', false)
on conflict (id) do nothing;
