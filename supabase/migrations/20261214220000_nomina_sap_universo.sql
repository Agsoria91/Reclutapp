-- Un mismo universo: nóminas mensuales de SAP + Nómina de la app.
-- 1) sincronizar_nomina_sap(mes): con la última nómina de SAP (SAP manda) completa o corrige
--    en la Nómina el CECO, la POS y el Nº de personal, y da de alta a quien está en SAP y no en la app
--    (con nota para completar fecha de ingreso, sector y encuadre). No da bajas: quien está activo en la
--    app y no figura en SAP queda para revisar.
-- 2) Cada fila mensual lleva yacimiento, sector y encuadre de la app (los de la persona si sigue en ese
--    CECO; si no, los más comunes del CECO), para filtrar la Evolución igual que la Nómina.
-- Respaldo previo: respaldo.nomina_sap_20261214.

alter table public.nomina_mensual add column if not exists yacimiento text;
alter table public.nomina_mensual add column if not exists sector text;
alter table public.nomina_mensual add column if not exists encuadre text;

create or replace function public.sincronizar_nomina_sap(p_mes date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mes date; v_ceco int; v_pos int; v_nro int; v_alta int;
begin
  -- desde la API solo RRHH; desde la consola de la base (migraciones) también
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_mes := coalesce(p_mes, (select max(mes) from public.nomina_mensual));
  if v_mes is null then return jsonb_build_object('mes', null); end if;

  create temp table _sap on commit drop as
    select distinct on (dni) dni, nombre, ceco, posicion, funcion
      from public.nomina_mensual where mes = v_mes and ocupada and dni is not null order by dni, id;
  create temp table _nro on commit drop as
    select distinct on (dni) dni, nro_pers from public.nomina_mensual
     where nro_pers is not null and nro_pers <> '' and dni is not null order by dni, mes desc, id;

  update public.nomina n set ceco = s.ceco from _sap s
   where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni
     and s.ceco is not null and upper(trim(coalesce(n.ceco, ''))) is distinct from s.ceco;
  get diagnostics v_ceco = row_count;

  update public.nomina n set pos = s.posicion from _sap s
   where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni
     and nullif(s.posicion, '') is not null
     and regexp_replace(coalesce(n.pos, ''), '\D', '', 'g') is distinct from regexp_replace(s.posicion, '\D', '', 'g');
  get diagnostics v_pos = row_count;

  update public.nomina n set nro_pers = r.nro_pers from _nro r
   where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = r.dni and coalesce(n.nro_pers, '') = '';
  get diagnostics v_nro = row_count;

  insert into public.nomina (nombre, dni, nro_pers, ceco, pos, funcion, estado, origen, notas)
  select s.nombre, s.dni, r.nro_pers, s.ceco, s.posicion, s.funcion, 'activo', 'planilla',
         'Alta desde la nómina SAP ' || to_char(v_mes, 'MM-YYYY') || ' (figura en SAP desde '
           || to_char((select min(m.mes) from public.nomina_mensual m where m.dni = s.dni and m.ocupada), 'MM-YYYY')
           || '). Completar fecha de ingreso, yacimiento, sector y encuadre.'
    from _sap s left join _nro r on r.dni = s.dni
   where nullif(trim(s.nombre), '') is not null
     and not exists (select 1 from public.nomina n where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni);
  get diagnostics v_alta = row_count;

  perform public.rotular_nomina_mensual();

  return jsonb_build_object('mes', v_mes, 'ceco', v_ceco, 'pos', v_pos, 'nro_pers', v_nro, 'altas', v_alta);
end $$;
revoke all on function public.sincronizar_nomina_sap(date) from public, anon;
grant execute on function public.sincronizar_nomina_sap(date) to authenticated;

-- Yacimiento, sector y encuadre de cada fila mensual, tomados de la Nómina de la app.
create or replace function public.rotular_nomina_mensual()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  with app as (
    select regexp_replace(coalesce(dni, ''), '\D', '', 'g') d, upper(trim(ceco)) ceco, yacimiento, sector, encuadre, estado
      from public.nomina where regexp_replace(coalesce(dni, ''), '\D', '', 'g') <> ''),
  moda as (
    select ceco,
      mode() within group (order by yacimiento) filter (where yacimiento is not null) yac,
      mode() within group (order by sector) filter (where sector is not null) sec,
      mode() within group (order by encuadre) filter (where encuadre is not null) enc
      from app where ceco is not null and estado = 'activo' group by ceco)
  update public.nomina_mensual m set
    yacimiento = coalesce(case when a.ceco = m.ceco then a.yacimiento end, o.yac, a.yacimiento),
    sector     = coalesce(case when a.ceco = m.ceco then a.sector end, o.sec, a.sector),
    encuadre   = coalesce(a.encuadre, o.enc)
  from public.nomina_mensual x
  left join app a on a.d = x.dni
  left join moda o on o.ceco = x.ceco
  where x.id = m.id
    and (m.yacimiento, m.sector, m.encuadre) is distinct from
        (coalesce(case when a.ceco = x.ceco then a.yacimiento end, o.yac, a.yacimiento),
         coalesce(case when a.ceco = x.ceco then a.sector end, o.sec, a.sector),
         coalesce(a.encuadre, o.enc));
end $$;
revoke all on function public.rotular_nomina_mensual() from public, anon;
grant execute on function public.rotular_nomina_mensual() to authenticated;

-- Vista del lector con permiso Dotación: suma yacimiento, sector y encuadre.
drop view if exists public.nomina_mensual_dotacion;
create view public.nomina_mensual_dotacion with (security_barrier) as
select m.id, m.mes, m.posicion, m.posicion_desc, m.funcion, m.ceco, m.gerencia, m.operacion, m.agrupacion,
       m.wc_bc, m.aprobada, m.relevo, m.ocupada, m.nombre, m.yacimiento, m.sector, m.encuadre,
       case when m.dni is not null then md5((select s.sal from public.dotacion_sal s) || m.dni) end as clave
  from public.nomina_mensual m
 where public.es_dotacion();
revoke all on public.nomina_mensual_dotacion from public, anon;
grant select on public.nomina_mensual_dotacion to authenticated;

-- Resumen para todos los lectores: por mes, CECO, yacimiento, sector, encuadre y gerencia.
create or replace function public.dotacion_resumen()
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (
    select distinct on (mes, dni) mes, dni, ceco, yacimiento, sector, encuadre, gerencia from public.nomina_mensual
    where ocupada and dni is not null order by mes, dni, id),
  meses as (select distinct mes from public.nomina_mensual),
  mv as (
    select m.mes,
      (select count(*) from p a where a.mes = m.mes and not exists (select 1 from p b where b.mes = (m.mes - interval '1 month')::date and b.dni = a.dni)) ingresos,
      (select count(*) from p b where b.mes = (m.mes - interval '1 month')::date and not exists (select 1 from p a where a.mes = m.mes and a.dni = b.dni)) bajas,
      (select count(*) from p a join p b on b.dni = a.dni and b.mes = (m.mes - interval '1 month')::date where a.mes = m.mes and a.ceco is distinct from b.ceco) rotaciones,
      exists (select 1 from meses x where x.mes = (m.mes - interval '1 month')::date) hay_anterior
    from meses m),
  pos as (
    select mes, ceco, yacimiento, sector, encuadre, gerencia, count(*) posiciones, count(*) filter (where aprobada) aprobadas
      from public.nomina_mensual group by 1, 2, 3, 4, 5, 6),
  per as (select mes, ceco, yacimiento, sector, encuadre, gerencia, count(*) personas from p group by 1, 2, 3, 4, 5, 6)
  select case when public.puede_leer() then jsonb_build_object(
    'cecos', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from (
      select coalesce(a.mes, b.mes) mes, coalesce(a.ceco, b.ceco) ceco, coalesce(a.yacimiento, b.yacimiento) yacimiento,
             coalesce(a.sector, b.sector) sector, coalesce(a.encuadre, b.encuadre) encuadre, coalesce(a.gerencia, b.gerencia) gerencia,
             coalesce(a.posiciones, 0) posiciones, coalesce(a.aprobadas, 0) aprobadas, coalesce(b.personas, 0) personas
        from pos a full join per b on b.mes = a.mes and b.ceco is not distinct from a.ceco
         and b.yacimiento is not distinct from a.yacimiento and b.sector is not distinct from a.sector
         and b.encuadre is not distinct from a.encuadre and b.gerencia is not distinct from a.gerencia) x),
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

-- Para revisar (solo RRHH): activos en la app que no figuran en la última nómina de SAP,
-- activos sin DNI y altas desde SAP que todavía no tienen fecha de ingreso.
create or replace function public.revisar_nomina_sap()
returns jsonb language sql stable security definer set search_path = '' as $$
  with u as (select max(mes) mes from public.nomina_mensual),
  sap as (select distinct dni from public.nomina_mensual, u where nomina_mensual.mes = u.mes and ocupada and dni is not null),
  hist as (select dni, max(mes) ultimo from public.nomina_mensual where ocupada and dni is not null group by dni)
  select case when public.is_staff() then jsonb_build_object(
    'mes', (select mes from u),
    'no_en_sap', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'nombre', n.nombre, 'yacimiento', n.yacimiento, 'sector', n.sector,
        'fecha_ingreso', n.fecha_ingreso, 'ultimo_sap', h.ultimo) order by n.nombre), '[]'::jsonb)
      from public.nomina n left join hist h on h.dni = regexp_replace(coalesce(n.dni, ''), '\D', '', 'g')
      where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') <> ''
        and not exists (select 1 from sap s where s.dni = regexp_replace(coalesce(n.dni, ''), '\D', '', 'g'))),
    'sin_dni', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'nombre', n.nombre, 'yacimiento', n.yacimiento) order by n.nombre), '[]'::jsonb)
      from public.nomina n where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = ''),
    'altas_sap', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'nombre', n.nombre, 'ceco', n.ceco) order by n.nombre), '[]'::jsonb)
      from public.nomina n where n.estado = 'activo' and n.fecha_ingreso is null and n.notas like 'Alta desde la nómina SAP%')
  ) end
$$;
revoke all on function public.revisar_nomina_sap() from public, anon;
grant execute on function public.revisar_nomina_sap() to authenticated;

select public.sincronizar_nomina_sap();
