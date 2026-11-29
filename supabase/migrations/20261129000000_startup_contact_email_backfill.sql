-- Startups saved before the profile form collected a contact address have none, which disables
-- "Contact Company" for verified investors. Use the founder's sign-in e-mail for those rows.
-- Safe to run more than once. Apply after 20261126000000_notifications_and_passwords.sql.
update public.startups s
set contact_email = lower(u.email)
from auth.users u
where u.id = s.owner_user_id
  and s.contact_email is null
  and u.email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$';
