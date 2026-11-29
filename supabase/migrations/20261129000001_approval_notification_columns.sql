-- `founder_notifications` was first created for investor contacts (20261120000000). The later
-- `create table if not exists` in 20261126000000 therefore did nothing, so approval notifications
-- had no `kind` or `message` columns and every insert failed. This adds them to the existing table.
-- Safe to run more than once.
alter table public.founder_notifications
  add column if not exists kind text,
  add column if not exists message text;

-- Approval notifications have no startup or contact type.
alter table public.founder_notifications
  alter column type drop not null,
  alter column startup_id drop not null;

alter table public.founder_notifications drop constraint if exists founder_notifications_approval_check;
alter table public.founder_notifications add constraint founder_notifications_approval_check check (
  (kind is null or kind in ('profile_approved', 'startup_approved', 'investor_verified'))
  and (message is null or char_length(message) between 1 and 500)
  -- Every row is either an investor contact or an approval.
  and (type is not null or (kind is not null and message is not null))
);
