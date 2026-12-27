-- Opening an invite link confirms the email AND gives the account a random hidden
-- password, so neither proves the person finished. The set-password page now saves
-- password_chosen on the account; accounts confirmed before that existed count as done.
create or replace function public.account_has_password(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((
  select u.raw_user_meta_data->>'password_chosen' = 'true'
      or u.email_confirmed_at < timestamptz '2026-12-27 19:30:00+00'
  from auth.users u where u.id = p_user), false) $$;
