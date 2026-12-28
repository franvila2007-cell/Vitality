-- Service-role only: has this account chosen a password yet? "Email confirmed" is not
-- enough: opening the invite link confirms the email before a password is set.
create or replace function public.account_has_password(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select coalesce(u.encrypted_password, '') <> '' from auth.users u where u.id = p_user), false) $$;
revoke all on function public.account_has_password(uuid) from public, anon, authenticated;
grant execute on function public.account_has_password(uuid) to service_role;
