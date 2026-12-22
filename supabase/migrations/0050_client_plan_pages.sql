-- The client's private plan page (/plan/<token>, src/lib/clientPlan).
--
-- One link per meal-plan request, not per plan version: when the coach
-- rebuilds a plan, the client's link shows the new one once it's approved.
-- Turning a link off is final for that address: switching it back on writes a
-- new token, and the client's saved days stay.
create table if not exists public.meal_plan_links (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.meal_plan_requests(id) on delete cascade,
  -- 32 random bytes, base64url
  token text not null unique check (length(token) >= 43),
  enabled boolean not null default true,
  -- the client's last answer to "When are you training today?"
  training text check (training in ('morning', 'midday', 'evening', 'rest')),
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What the client changed: a row only exists for a meal they swapped or ticked.
create table if not exists public.meal_plan_client_meals (
  link_id uuid not null references public.meal_plan_links(id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('breakfast', 'lunch', 'dinner')),
  -- a recipe id from the approved plan, or 'out' for eating out; null = as planned
  choice text,
  -- the plan the swap was made on: swaps from an older version are ignored
  choice_plan_id uuid references public.meal_plans(id) on delete set null,
  eaten boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (link_id, day, slot)
);
create index if not exists meal_plan_client_meals_plan_idx on public.meal_plan_client_meals (choice_plan_id);

-- Only the server touches these, after checking the link: RLS on with no
-- policies, so no browser (signed in or not) can read or write them.
alter table public.meal_plan_links enable row level security;
alter table public.meal_plan_client_meals enable row level security;
revoke all on public.meal_plan_links, public.meal_plan_client_meals from anon, authenticated;
