-- Pantalla Impacto: totales de uso y postulaciones desde una fecha.
-- Solo números agregados (sin nombres ni datos personales); la ven RRHH y Dirección (puede_leer()).
create or replace function public.impacto_resumen(p_desde date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.puede_leer() then jsonb_build_object(
    'consultas', (select coalesce(jsonb_object_agg(rol, n), '{}'::jsonb) from (
        select rol, count(*) n from public.uso_app where rol <> 'rrhh' and dia >= p_desde group by rol) x),
    'personas', (select count(distinct user_id) from public.uso_app where rol <> 'rrhh' and dia >= p_desde),
    'postulaciones', (select count(*) from public.postulaciones where creada >= p_desde),
    'a_candidato', (select count(*) from public.postulaciones where creada >= p_desde and estado = 'candidato')
  ) end
$$;
revoke execute on function public.impacto_resumen(date) from public, anon;
grant execute on function public.impacto_resumen(date) to authenticated;
