-- Closes two findings of the Supabase security advisor about SECURITY DEFINER functions that an API role
-- can call through /rest/v1/rpc. PostgreSQL gives EXECUTE on a new function to PUBLIC, and the platform
-- gives it to anon and authenticated by name, so each statement names all three.

-- 1. handle_new_user_profile is only the trigger function of auth.users. A trigger runs it with no
--    EXECUTE check on the role that writes the row, so sign-up and sign-in do not need these grants.
revoke all on function public.handle_new_user_profile() from public, anon, authenticated;

-- 2. get_brand_funnel_stats has one caller: the web route GET /api/events, with the service role.
--    The route checks the session itself. No browser and no Edge Function calls the function.
revoke all on function public.get_brand_funnel_stats() from public, anon, authenticated;
grant execute on function public.get_brand_funnel_stats() to service_role;
