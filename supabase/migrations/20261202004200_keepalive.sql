-- Consulta mínima para mantener activo el proyecto del plan gratuito (lo llama una tarea programada de GitHub).
-- No lee ninguna tabla ni devuelve datos: solo la hora del servidor.
create or replace function public.keepalive()
returns timestamptz language sql stable security invoker set search_path = ''
as $$ select now() $$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
