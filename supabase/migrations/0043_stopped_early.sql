-- A client who stops part-way through a package: when, why, and what the package was worth before
-- (package_price is cut down to what they actually kept, so revenue everywhere deducts it automatically).
alter table public.crm_contacts
  add column if not exists stopped_on date,
  add column if not exists stopped_reason text,
  add column if not exists price_before_stop numeric(10, 2);
