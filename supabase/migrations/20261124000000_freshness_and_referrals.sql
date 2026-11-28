-- PRD v1.6: profile freshness (stale profiles leave the deck) and partner referral tracking (REF-1, REF-2).
-- Apply after 20261123000000_cofounder_match_contacts.sql.

-- 1. Profile freshness -------------------------------------------------------------------------

alter table public.startups
  add column if not exists last_confirmed_at timestamptz default now(),
  add column if not exists is_stale boolean not null default false;

alter table public.cofounder_profiles
  add column if not exists last_confirmed_at timestamptz default now(),
  add column if not exists is_stale boolean not null default false;

-- A verified startup is locked against edits by its owner (guard_startup). Confirming that a profile
-- is still active is not an edit, so an update that only touches the freshness columns is let through.
create or replace function public.guard_startup()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  freshness_columns text[] := array['last_confirmed_at', 'is_stale', 'active_raise_confirmed_at', 'updated_at'];
begin
  if (select auth.role()) is distinct from 'authenticated' or public.is_operator() then
    return new;
  end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - freshness_columns) = (to_jsonb(old) - freshness_columns) then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.verification_status = 'verified' then
    raise exception 'A verified startup can only be changed by an operator.' using errcode = '42501';
  end if;
  if new.verification_status not in ('draft', 'pending_review') then
    raise exception 'Only an operator can set verification_status to "%".', new.verification_status using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    new.owner_user_id := old.owner_user_id;
    new.funding_scope := old.funding_scope;
    new.verified_at := old.verified_at;
    new.readiness_score := old.readiness_score;
    new.reviewer_notes := old.reviewer_notes;
    new.reviewer_id := old.reviewer_id;
  else
    new.funding_scope := 'pending_review';
    new.verified_at := null;
    new.readiness_score := 0;
    new.reviewer_notes := null;
    new.reviewer_id := null;
  end if;
  return new;
end;
$$;

-- Marks profiles nobody has reconfirmed for `p_days` days as stale. Operators call it from the
-- console; a scheduled job (pg_cron / Supabase cron) running as the service role can call it too.
create or replace function public.mark_stale_profiles(p_days integer default 30)
returns table (startups_marked integer, cofounders_marked integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  cutoff timestamptz := now() - make_interval(days => greatest(p_days, 1));
  s integer;
  c integer;
begin
  if (select auth.role()) is distinct from 'service_role' and not public.is_operator() then
    raise exception 'Operator access is required.' using errcode = '42501';
  end if;
  update public.startups set is_stale = true where is_stale = false and coalesce(last_confirmed_at, created_at) < cutoff;
  get diagnostics s = row_count;
  update public.cofounder_profiles set is_stale = true where is_stale = false and coalesce(last_confirmed_at, created_at) < cutoff;
  get diagnostics c = row_count;
  return query select s, c;
end;
$$;

revoke all on function public.mark_stale_profiles(integer) from public, anon;
grant execute on function public.mark_stale_profiles(integer) to authenticated, service_role;

-- Stale startups no longer appear in the investor deal deck. Columns are unchanged.
create or replace view public.startup_teasers
with (security_invoker = false)
as
select
  id,
  name,
  one_liner,
  sectors,
  stage,
  location,
  funding_sought,
  traction_signal,
  readiness_score,
  verified_at,
  funding_scope
from public.startups
where verified_at is not null
  and verification_status = 'verified'
  and funding_scope in ('student_funds_only', 'all_investors')
  and is_stale = false;

revoke all on public.startup_teasers from public, anon, authenticated;
grant select on public.startup_teasers to anon, authenticated;

-- 2. Referrals (REF-1, REF-2) ------------------------------------------------------------------

create table if not exists public.referrals (
  id text primary key check (id ~ '^ref_[a-z0-9]{6,12}$'),
  creator_user_id uuid references public.profiles (id) on delete set null,
  source_label text not null check (char_length(source_label) between 1 and 60),
  visits_count integer not null default 0 check (visits_count >= 0),
  signups_count integer not null default 0 check (signups_count >= 0),
  created_at timestamptz not null default now()
);

create index if not exists referrals_creator_idx on public.referrals (creator_user_id);

alter table public.profiles add column if not exists referred_by_referral_id text references public.referrals (id) on delete set null;
alter table public.waitlist add column if not exists referred_by_referral_id text references public.referrals (id) on delete set null;

alter table public.referrals enable row level security;

-- Operators read and manage everything; users manage only the links they created. Counters are
-- only ever changed by the security definer functions below, never directly.
revoke all on public.referrals from anon, authenticated;
grant select, insert, delete on public.referrals to authenticated;
grant update (source_label) on public.referrals to authenticated;

drop policy if exists "Operators manage referrals" on public.referrals;
create policy "Operators manage referrals" on public.referrals
  for all to authenticated using ((select public.is_operator())) with check ((select public.is_operator()));

drop policy if exists "Users read own referrals" on public.referrals;
create policy "Users read own referrals" on public.referrals
  for select to authenticated using (creator_user_id = (select auth.uid()));

drop policy if exists "Users create own referrals" on public.referrals;
create policy "Users create own referrals" on public.referrals
  for insert to authenticated
  with check (creator_user_id = (select auth.uid()) and visits_count = 0 and signups_count = 0);

drop policy if exists "Users update own referrals" on public.referrals;
create policy "Users update own referrals" on public.referrals
  for update to authenticated using (creator_user_id = (select auth.uid())) with check (creator_user_id = (select auth.uid()));

drop policy if exists "Users delete own referrals" on public.referrals;
create policy "Users delete own referrals" on public.referrals
  for delete to authenticated using (creator_user_id = (select auth.uid()));

-- A visitor arriving with ?ref= counts as one visit. Returns whether the id exists, and leaks nothing else.
create or replace function public.record_referral_visit(p_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.referrals set visits_count = visits_count + 1 where id = p_id;
  return found;
end;
$$;

revoke all on function public.record_referral_visit(text) from public;
grant execute on function public.record_referral_visit(text) to anon, authenticated;

-- Sign-ups are counted by triggers so the number cannot drift from the rows that carry the id.
-- An unknown id is dropped rather than failing the sign-up.
create or replace function public.count_referral_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.referred_by_referral_id is null then
    return new;
  end if;
  if tg_table_name = 'profiles' and tg_op = 'UPDATE' and old.referred_by_referral_id is not distinct from new.referred_by_referral_id then
    return new;
  end if;
  if not exists (select 1 from public.referrals where id = new.referred_by_referral_id) then
    new.referred_by_referral_id := null;
    return new;
  end if;
  -- Someone who joined the waitlist and then signed in through the same link is one sign-up, not two.
  if tg_table_name = 'profiles' and exists (
    select 1 from public.waitlist w
    where lower(w.email) = lower(new.email) and w.referred_by_referral_id = new.referred_by_referral_id
  ) then
    return new;
  end if;
  update public.referrals set signups_count = signups_count + 1 where id = new.referred_by_referral_id;
  return new;
end;
$$;

drop trigger if exists waitlist_count_referral on public.waitlist;
create trigger waitlist_count_referral before insert on public.waitlist
  for each row execute function public.count_referral_signup();

drop trigger if exists profiles_count_referral on public.profiles;
create trigger profiles_count_referral before insert or update of referred_by_referral_id on public.profiles
  for each row execute function public.count_referral_signup();
