-- In-app approval notifications and a "has a password" marker.
-- Apply before deploying the matching app code (the app tolerates the table being absent, but no banners appear).

-- 1. Notifications written by operators when they approve a profile, startup or investor.
create table if not exists public.founder_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('profile_approved', 'startup_approved', 'investor_verified')),
  message text not null check (char_length(message) between 1 and 500),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists founder_notifications_unread_idx
  on public.founder_notifications (user_id, created_at desc) where read_at is null;

alter table public.founder_notifications enable row level security;

drop policy if exists "Users read own notifications" on public.founder_notifications;
create policy "Users read own notifications" on public.founder_notifications
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Operators create notifications" on public.founder_notifications;
create policy "Operators create notifications" on public.founder_notifications
  for insert to authenticated with check ((select public.is_operator()));

drop policy if exists "Users mark own notifications read" on public.founder_notifications;
create policy "Users mark own notifications read" on public.founder_notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Users can only ever change `read_at`; nothing is deletable or editable otherwise.
revoke all on public.founder_notifications from anon, authenticated;
grant select, insert on public.founder_notifications to authenticated;
grant update (read_at) on public.founder_notifications to authenticated;

-- 2. Whether the account has set a password (drives the "set a password" prompt only; never used for access control).
alter table public.profiles add column if not exists has_password boolean not null default false;
