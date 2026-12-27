-- Reinvention Programme: when a coach first opened each onboarding form and
-- weekly check-in. Null = new, and counted in the red number on the menu.
-- The coach's existing select/update policies cover the new columns.
alter table public.p2027_members add column if not exists seen_at timestamptz;
alter table public.p2027_checkins add column if not exists seen_at timestamptz;
