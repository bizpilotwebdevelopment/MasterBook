-- MASTER BOOK: optional platform administrator setup
-- Run this once in Supabase SQL Editor after the main database scripts.
-- It creates an administrator allow-list. Users cannot add themselves.

CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_admins
    WHERE user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

DROP POLICY IF EXISTS "Admins can view admin list" ON public.platform_admins;
CREATE POLICY "Admins can view admin list"
ON public.platform_admins FOR SELECT
TO authenticated
USING (public.is_platform_admin());

-- Admin read access to platform records.
DROP POLICY IF EXISTS "Platform admins can view all profiles" ON public.profiles;
CREATE POLICY "Platform admins can view all profiles"
ON public.profiles FOR SELECT TO authenticated
USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Platform admins can view all businesses" ON public.businesses;
CREATE POLICY "Platform admins can view all businesses"
ON public.businesses FOR SELECT TO authenticated
USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Platform admins can view all services" ON public.services;
CREATE POLICY "Platform admins can view all services"
ON public.services FOR SELECT TO authenticated
USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Platform admins can view all appointments" ON public.appointments;
CREATE POLICY "Platform admins can view all appointments"
ON public.appointments FOR SELECT TO authenticated
USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Platform admins can view all business hours" ON public.business_hours;
CREATE POLICY "Platform admins can view all business hours"
ON public.business_hours FOR SELECT TO authenticated
USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Platform admins can view all time off" ON public.business_time_off;
CREATE POLICY "Platform admins can view all time off"
ON public.business_time_off FOR SELECT TO authenticated
USING (public.is_platform_admin());

-- IMPORTANT: After creating your own account through the website,
-- replace YOUR-LOGIN-EMAIL@example.com below with your exact login email
-- and run this INSERT separately in SQL Editor to grant yourself admin access.
-- Never expose the admin table to public insert/update/delete.
--
-- INSERT INTO public.platform_admins (user_id)
-- SELECT id FROM auth.users
-- WHERE email = 'YOUR-LOGIN-EMAIL@example.com'
-- ON CONFLICT (user_id) DO NOTHING;
