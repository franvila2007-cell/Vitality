-- Free Vitality community check-in (public /community form). Same model as assessments:
-- rows are only written server-side (service role) after validation; only the coach can read.
create table public.community_checkins (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique,
  created_at timestamptz not null default now(),
  first_name text not null,
  last_name text not null,
  email text not null,
  -- the six 1-10 scores, e.g. {"nutrition":6,"sleep":4,...}
  scores jsonb not null default '{}',
  -- every answer as submitted (goal, struggle, message...)
  answers jsonb not null default '{}'
);
create index community_checkins_created_idx on public.community_checkins (created_at desc);
create index community_checkins_email_idx on public.community_checkins (lower(email));
alter table public.community_checkins enable row level security;
create policy "community_checkins_select_coach" on public.community_checkins for select using (public.is_coach());
