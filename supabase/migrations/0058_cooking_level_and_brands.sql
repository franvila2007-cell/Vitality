-- Vitality plan pages: how much they like to cook, four new options for every
-- meal at once, and more than one brand of a food in a shop.
-- Run after 0057 and before deploying the code that reads these.
alter table public.meal_plan_links
  add column if not exists cooking text check (cooking in ('basic', 'easy', 'medium', 'chef')),
  -- the brand they chose for a food: {"shop id": {"ingredient id": "product name"}}
  add column if not exists brands jsonb not null default '{}'::jsonb;

-- What a run was asked for: the cooking level, what's on their shopping list, and dishes they turned down.
alter table public.meal_plan_kitchen_runs add column if not exists asked jsonb not null default '{}'::jsonb;

-- Breakfast, lunch and dinner can be written side by side, each one at a time.
create unique index if not exists meal_plan_kitchen_runs_one_making_slot on public.meal_plan_kitchen_runs (link_id, slot) where status = 'making';
drop index if exists public.meal_plan_kitchen_runs_one_making;

-- Several brands of one food in the same shop.
alter table public.shop_products drop constraint if exists shop_products_pkey;
alter table public.shop_products add constraint shop_products_pkey primary key (shop_id, ingredient_id, name);
