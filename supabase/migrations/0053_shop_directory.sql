-- A directory of supermarkets and mini markets in Malta and Gozo, for the
-- shopping list on Vitality meal plan pages. Coach only for now.
-- Run after 0052 and before deploying the code that reads these.
--
-- RLS on with no policies, as in 0052: only the server reads or writes them.

alter table public.shops
  add column if not exists kind text not null default 'supermarket' check (kind in ('supermarket', 'minimarket')),
  -- Where we are with them. "Live" isn't a status here: it's the live switch, which needs 'agreed'.
  add column if not exists status text not null default 'not_asked' check (status in ('not_asked', 'asked', 'agreed')),
  add column if not exists website text,
  -- null: we don't know
  add column if not exists online_shop boolean,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists contact_note text;

-- A shop clients can already see must have agreed.
update public.shops set status = 'agreed' where live;
alter table public.shops drop constraint if exists shops_live_agreed;
alter table public.shops add constraint shops_live_agreed check (not live or status = 'agreed');

create table if not exists public.shop_branches (
  id uuid primary key default gen_random_uuid(),
  -- The same branch keeps the same key each time the list is loaded.
  key text not null unique,
  shop_id text not null references public.shops(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  address text,
  town text not null,
  island text not null check (island in ('Malta', 'Gozo')),
  lat double precision check (lat between 35.7 and 36.2),
  lng double precision check (lng between 14.1 and 14.7),
  -- written the OpenStreetMap way, e.g. "Mo-Sa 07:00-19:00; Su 08:00-12:00"
  hours text,
  sources text[] not null default '{}',
  -- two independent sources name it
  confirmed boolean not null default false,
  checked_on date not null,
  -- some of this row comes from OpenStreetMap (ODbL): show its credit wherever the row shows
  from_osm boolean not null default false,
  hidden boolean not null default false,
  note text,
  -- the coach changed it: loading the list again leaves it alone
  edited boolean not null default false,
  updated_at timestamptz not null default now(),
  check ((lat is null) = (lng is null))
);
create index if not exists shop_branches_shop_idx on public.shop_branches (shop_id);
create index if not exists shop_branches_town_idx on public.shop_branches (town);

alter table public.shop_branches enable row level security;
revoke all on public.shop_branches from anon, authenticated;
