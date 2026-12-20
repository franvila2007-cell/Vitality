-- Project 2027: each member also gets a Vitality app account and an email with
-- the link to set it up. These record what happened, for the coach page.
alter table public.p2027_members
  add column client_id uuid references public.profiles(id) on delete set null,
  add column app_invite_sent_at timestamptz,
  add column app_invite_note text;
