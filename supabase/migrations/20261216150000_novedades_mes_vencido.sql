-- Novedades a mes vencido (criterio del usuario, regla vigente desde marzo 2025): el período lleva el nombre
-- del mes en que se liquida y toma las novedades variables del mes calendario anterior completo
-- (Marzo 2025 = 01/02 al 28/02/2025). Reemplaza el corte 16 al 15.
create or replace function public.nov_periodo_de(p_fecha date)
returns date language sql immutable set search_path = '' as $$
  select (date_trunc('month', p_fecha) + interval '1 month')::date
$$;
revoke all on function public.nov_periodo_de(date) from public, anon;
grant execute on function public.nov_periodo_de(date) to authenticated;
