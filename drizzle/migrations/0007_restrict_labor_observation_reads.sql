DROP POLICY IF EXISTS "Signed-in users read labor data" ON public.labor_observations;
REVOKE SELECT ON TABLE public.labor_observations FROM authenticated;