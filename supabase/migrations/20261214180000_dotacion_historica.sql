-- Evolución de la dotación: nóminas mensuales de SAP (una foto por mes) y la
-- dotación pedida del consolidado (CECO x mes). Solo RRHH lee y escribe las
-- tablas; Dirección (lectores) ve totales sin nombres con dotacion_resumen().

create table if not exists public.nomina_mensual (
  id bigint generated always as identity primary key,
  mes date not null,
  posicion text,
  posicion_desc text,
  funcion text,
  ceco text,
  gerencia text,
  operacion text,
  agrupacion text,
  wc_bc text,
  aprobada boolean not null default false,
  ea text,
  relevo boolean,
  ocupada boolean not null default false,
  dni text,
  nro_pers text,
  nombre text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  constraint nomina_mensual_mes_ck check (extract(day from mes) = 1)
);
create index if not exists nomina_mensual_mes_idx on public.nomina_mensual (mes);
create index if not exists nomina_mensual_dni_idx on public.nomina_mensual (dni) where dni is not null;

create table if not exists public.dotacion_requerida (
  id bigint generated always as identity primary key,
  mes date not null,
  division text,
  ceco text not null,
  servicio text,
  cuadrilla text,
  diagrama text,
  turno text,
  encuadre text,
  cantidad numeric not null default 0,
  created_at timestamptz not null default now(),
  constraint dotacion_requerida_mes_ck check (extract(day from mes) = 1)
);
create index if not exists dotacion_requerida_mes_idx on public.dotacion_requerida (mes, ceco);

alter table public.nomina_mensual enable row level security;
alter table public.dotacion_requerida enable row level security;
drop policy if exists nomina_mensual_staff on public.nomina_mensual;
create policy nomina_mensual_staff on public.nomina_mensual for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists dotacion_requerida_staff on public.dotacion_requerida;
create policy dotacion_requerida_staff on public.dotacion_requerida for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.nomina_mensual, public.dotacion_requerida from anon, public;
grant select, insert, update, delete on public.nomina_mensual, public.dotacion_requerida to authenticated;

-- Totales para Dirección (y para el tablero): por mes y CECO, posiciones,
-- aprobadas y personas (una por DNI); lo pedido por mes y CECO con su división;
-- y por mes la cantidad de ingresos, bajas y rotaciones (cambio de CECO).
create or replace function public.dotacion_resumen()
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (
    select distinct on (mes, dni) mes, dni, ceco from public.nomina_mensual
    where ocupada and dni is not null order by mes, dni, id),
  meses as (select distinct mes from public.nomina_mensual),
  mv as (
    select m.mes,
      (select count(*) from p a where a.mes = m.mes and not exists (select 1 from p b where b.mes = (m.mes - interval '1 month')::date and b.dni = a.dni)) ingresos,
      (select count(*) from p b where b.mes = (m.mes - interval '1 month')::date and not exists (select 1 from p a where a.mes = m.mes and a.dni = b.dni)) bajas,
      (select count(*) from p a join p b on b.dni = a.dni and b.mes = (m.mes - interval '1 month')::date where a.mes = m.mes and a.ceco is distinct from b.ceco) rotaciones,
      exists (select 1 from meses x where x.mes = (m.mes - interval '1 month')::date) hay_anterior
    from meses m)
  select case when public.puede_leer() then jsonb_build_object(
    'cecos', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from (
      select n.mes, n.ceco, count(*) posiciones, count(*) filter (where n.aprobada) aprobadas, coalesce(max(pc.personas), 0) personas
      from public.nomina_mensual n
      left join (select mes, ceco, count(*) personas from p group by mes, ceco) pc on pc.mes = n.mes and pc.ceco is not distinct from n.ceco
      group by n.mes, n.ceco) x),
    'pedido', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from (
      select mes, ceco, division, sum(cantidad) cantidad from public.dotacion_requerida group by mes, ceco, division) x),
    'movimientos', (select coalesce(jsonb_agg(jsonb_build_object('mes', mes,
        'ingresos', case when hay_anterior then ingresos end, 'bajas', case when hay_anterior then bajas end,
        'rotaciones', case when hay_anterior then rotaciones end) order by mes), '[]'::jsonb) from mv)
  ) end
$$;
revoke execute on function public.dotacion_resumen() from public, anon;
grant execute on function public.dotacion_resumen() to authenticated;
