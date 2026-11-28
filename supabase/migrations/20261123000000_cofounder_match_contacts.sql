-- Co-founder discovery: let both sides of an ACCEPTED match see each other's email.
-- `profiles` is only readable by its owner, so this goes through a SECURITY DEFINER function that
-- returns the OTHER person's email for the caller's own accepted matches, and nothing else.

create or replace function public.cofounder_match_contacts()
returns table (match_id uuid, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, p.email
  from public.cofounder_interests i
  join public.profiles p
    on p.id = case when i.from_user_id = (select auth.uid()) then i.to_user_id else i.from_user_id end
  where i.status = 'accepted'
    and (select auth.uid()) in (i.from_user_id, i.to_user_id);
$$;

revoke all on function public.cofounder_match_contacts() from public, anon;
grant execute on function public.cofounder_match_contacts() to authenticated;
