-- Revisión de seguridad 10/12/2026.
-- El usuario anónimo (formulario público) solo necesita las funciones de postulación.
-- Las tablas ya estaban protegidas por RLS; esto quita permisos que sobraban
-- (defensa en profundidad) para que un error futuro en una política no exponga datos.

-- 1) Tablas y vistas del esquema public: sin permisos para anon.
revoke all on all tables in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;

-- 2) Funciones de rol que el anónimo no usa (devolvían vacío, pero no tienen por qué estar expuestas).
revoke execute on function public.es_facilitador() from public, anon;
revoke execute on function public.is_liquidador() from public, anon;
revoke execute on function public.mi_facilitador() from public, anon;
revoke execute on function public.nov_en_mi_alcance(uuid) from public, anon;
grant execute on function public.es_facilitador() to authenticated;
grant execute on function public.is_liquidador() to authenticated;
grant execute on function public.mi_facilitador() to authenticated;
grant execute on function public.nov_en_mi_alcance(uuid) to authenticated;

-- 3) TRUNCATE (vaciar tabla) no respeta RLS: nadie lo usa desde la app.
revoke truncate on all tables in schema public from authenticated;
