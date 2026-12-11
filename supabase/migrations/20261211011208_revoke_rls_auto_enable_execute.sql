-- The project ships public.rls_auto_enable() (an event trigger function); nobody needs to call it over the API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
