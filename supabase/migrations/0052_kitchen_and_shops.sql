-- "My kitchen" (recipes from the foods a client has at home and likes), the
-- weekly shopping list, and Maltese shop prices. Vitality plan pages only.
-- Run after 0051 and before deploying the code that reads these.
--
-- As in 0050, the client tables have RLS on and no policies: only the server
-- reads or writes them, after checking the client's link.

-- What they always have and what they love, as ingredient ids, and their usual shop.
alter table public.meal_plan_links
  add column if not exists kitchen jsonb not null default '{}'::jsonb,
  add column if not exists shop_id text;

-- One press of "Make my recipes". Kept with the plan it was made for: a rebuilt
-- plan has new targets and food rules, so older kitchen recipes stop showing.
create table if not exists public.meal_plan_kitchen_runs (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.meal_plan_links(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  slot text not null check (slot in ('breakfast', 'lunch', 'dinner')),
  status text not null default 'making' check (status in ('making', 'done', 'failed')),
  recipes jsonb not null default '[]'::jsonb,
  photos jsonb not null default '{}'::jsonb,
  usage jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists meal_plan_kitchen_runs_link_idx on public.meal_plan_kitchen_runs (link_id, created_at desc);
create index if not exists meal_plan_kitchen_runs_plan_idx on public.meal_plan_kitchen_runs (plan_id);
-- One at a time per client, however fast they tap.
create unique index if not exists meal_plan_kitchen_runs_one_making on public.meal_plan_kitchen_runs (link_id) where status = 'making';

-- What's already in the basket this week.
create table if not exists public.meal_plan_shopping (
  link_id uuid not null references public.meal_plan_links(id) on delete cascade,
  week date not null,
  ingredient_id text not null,
  bought boolean not null default true,
  primary key (link_id, week, ingredient_id)
);

-- Shops and their prices. The coach fills these from files the shops send.
create table if not exists public.shops (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (length(name) between 2 and 60),
  -- Clients only see a shop once this is on: turn it on when the shop has agreed.
  live boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.shop_products (
  shop_id text not null references public.shops(id) on delete cascade,
  -- an id from the recipe ingredient library
  ingredient_id text not null,
  name text not null check (length(name) between 1 and 120),
  -- usable grams in the pack: drained for tins, without shell or stone where that's how recipes weigh it
  pack_g integer not null check (pack_g between 1 and 50000),
  price_cents integer not null check (price_cents between 1 and 100000),
  -- sold loose: they pay for the grams they take, not for whole packs
  by_weight boolean not null default false,
  checked_on date not null,
  updated_at timestamptz not null default now(),
  primary key (shop_id, ingredient_id)
);

alter table public.meal_plan_kitchen_runs enable row level security;
alter table public.meal_plan_shopping enable row level security;
alter table public.shops enable row level security;
alter table public.shop_products enable row level security;
revoke all on public.meal_plan_kitchen_runs, public.meal_plan_shopping, public.shops, public.shop_products from anon, authenticated;
