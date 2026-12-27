-- Smart shopping on Vitality plan pages: the client's town and food budget, and
-- how much each food usually costs. Only the town is kept, never a position.
alter table public.meal_plan_links
  add column if not exists town text check (length(town) between 2 and 40),
  add column if not exists budget text check (budget in ('low', 'medium', 'high', 'any')),
  -- euro a week for one person, when they typed an amount
  add column if not exists budget_euro integer check (budget_euro between 1 and 1000);

-- The coach's changes to the starting list in src/lib/clientPlan/foodCosts.ts. Never a price.
create table if not exists public.food_costs (
  ingredient_id text primary key,
  band text not null check (band in ('low', 'medium', 'high')),
  updated_at timestamptz not null default now()
);
alter table public.food_costs enable row level security;
revoke all on public.food_costs from anon, authenticated;

-- Small or specialist food stores: not where someone does their weekly shop.
update public.shops set kind = 'minimarket' where id in ('wenzhou', 'asia-food-store', 'little-india-grocery', 'namaste-nepal-mini-market', 'happy-soul-mini-market');
