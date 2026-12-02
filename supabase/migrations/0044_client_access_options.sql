-- Per-client app access the coach can set: booking calls (on/off, and optionally capped at 1 or 2 calls
-- counted from when the cap was set) and the Academy (on/off). A null means "automatic" (decided by the
-- client's package), so a row can now exist for just one of them.
alter table public.client_booking_access alter column allowed drop not null;
alter table public.client_booking_access
  add column if not exists academy_allowed boolean,
  add column if not exists call_limit smallint check (call_limit between 1 and 99),
  add column if not exists call_limit_since timestamptz;
