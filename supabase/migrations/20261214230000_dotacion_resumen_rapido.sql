-- dotacion_resumen() tardaba más de 8 s (límite de la API) con las 24 nóminas cargadas:
-- los ingresos, bajas y rotaciones se contaban persona contra persona y el cruce de
-- posiciones con personas no podía usar hash. Mismo resultado, con cruces directos.
create or replace function public.dotacion_resumen()
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as materialized (
    select distinct on (mes, dni) mes, dni, ceco, yacimiento, sector, encuadre, gerencia,
           (mes - interval '1 month')::date ant, (mes + interval '1 month')::date sig
      from public.nomina_mensual
     where ocupada and dni is not null order by mes, dni, id),
  meses as (select distinct mes from public.nomina_mensual),
  ing as (select a.mes, count(*) n from p a left join p b on b.dni = a.dni and b.mes = a.ant where b.dni is null group by a.mes),
  baj as (select b.sig mes, count(*) n from p b left join p a on a.dni = b.dni and a.mes = b.sig where a.dni is null group by b.sig),
  rot as (select a.mes, count(*) n from p a join p b on b.dni = a.dni and b.mes = a.ant where a.ceco is distinct from b.ceco group by a.mes),
  mv as (
    select m.mes, exists (select 1 from meses x where x.mes = (m.mes - interval '1 month')::date) hay_anterior,
           coalesce(i.n, 0) ingresos, coalesce(bj.n, 0) bajas, coalesce(r.n, 0) rotaciones
      from meses m left join ing i on i.mes = m.mes left join baj bj on bj.mes = m.mes left join rot r on r.mes = m.mes),
  cecos as (
    select mes, ceco, yacimiento, sector, encuadre, gerencia,
           sum(posiciones) posiciones, sum(aprobadas) aprobadas, sum(personas) personas
      from (select mes, ceco, yacimiento, sector, encuadre, gerencia, 1 posiciones, case when aprobada then 1 else 0 end aprobadas, 0 personas
              from public.nomina_mensual
            union all
            select mes, ceco, yacimiento, sector, encuadre, gerencia, 0, 0, 1 from p) t
     group by 1, 2, 3, 4, 5, 6)
  select case when public.puede_leer() then jsonb_build_object(
    'cecos', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from cecos x),
    'pedido', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from (
      select mes, ceco, division, sum(cantidad) cantidad from public.dotacion_requerida group by mes, ceco, division) x),
    'movimientos', (select coalesce(jsonb_agg(jsonb_build_object('mes', mes,
        'ingresos', case when hay_anterior then ingresos end, 'bajas', case when hay_anterior then bajas end,
        'rotaciones', case when hay_anterior then rotaciones end) order by mes), '[]'::jsonb) from mv),
    'actualizado', (select max(created_at) from public.nomina_mensual)
  ) end
$$;
revoke execute on function public.dotacion_resumen() from public, anon;
grant execute on function public.dotacion_resumen() to authenticated;
