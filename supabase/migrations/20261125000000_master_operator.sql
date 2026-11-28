-- 1. Ensure beatscy1926@gmail.com is permanently invited in the waitlist
INSERT INTO public.waitlist (email, role, status, invited_at)
VALUES ('beatscy1926@gmail.com', 'founder', 'invited', now())
ON CONFLICT (email) DO UPDATE SET status = 'invited', invited_at = now();

-- 2. Auto-promote beatscy1926@gmail.com to 'operator' every time it signs up/updates
CREATE OR REPLACE FUNCTION public.auto_assign_master_operator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF lower(NEW.email) = 'beatscy1926@gmail.com' THEN
    NEW.role := 'operator';
    NEW.age_confirmed_at := COALESCE(NEW.age_confirmed_at, now());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_master_operator ON public.profiles;
CREATE TRIGGER trg_auto_master_operator
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.auto_assign_master_operator();

-- 3. Immediately promote beatscy1926@gmail.com if the profile row already exists
UPDATE public.profiles
SET role = 'operator'
WHERE lower(email) = 'beatscy1926@gmail.com';