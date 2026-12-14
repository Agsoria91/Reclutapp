-- El CECO está atado al yacimiento (criterio del usuario, 14/12/2026): los dos caracteres
-- que siguen al guion lo definen. 2E = LT2E, FP = FDP (Fortín), AS = ASAL, LB = LBAS, 1N = LT1N.
-- FN es genérico (criterio del usuario) y otros códigos tampoco definen yacimiento: se mantiene el de la app.
-- Si una persona cambia a un CECO de otro yacimiento, es un movimiento interno: se actualiza
-- la Nómina, el parte desde ese mes y queda en el historial y en Novedades › Movimientos.
-- Respaldo previo: respaldo.nomina_yac_ceco_20261214, respaldo.nov_personal_yac_ceco_20261214 y
-- respaldo.nomina_mensual_yac_ceco_20261214.

create or replace function public.yac_de_ceco(p_ceco text)
returns text language sql immutable set search_path = '' as $$
  select case upper(substr(split_part(trim(coalesce(p_ceco, '')), '-', 2), 1, 2))
    when '2E' then 'LT2E' when 'FP' then 'FDP' when 'AS' then 'ASAL' when 'LB' then 'LBAS' when '1N' then 'LT1N' end
$$;
revoke all on function public.yac_de_ceco(text) from public, anon;
grant execute on function public.yac_de_ceco(text) to authenticated;

-- Aplica el yacimiento del CECO a la Nómina activa. Solo la llama sincronizar_nomina_sap().
create or replace function public.mover_por_ceco()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_mov int := 0; v_comp int := 0; v_desde date; v_previo text;
begin
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  for r in
    select n.id, n.nombre, n.nro_pers, n.yacimiento, n.sector, n.ceco, public.yac_de_ceco(n.ceco) yac,
           regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') d
      from public.nomina n
     where n.estado = 'activo' and public.yac_de_ceco(n.ceco) is not null
       and n.yacimiento is distinct from public.yac_de_ceco(n.ceco)
  loop
    if r.yacimiento is null then
      update public.nomina set yacimiento = r.yac where id = r.id;
      v_comp := v_comp + 1;
      continue;
    end if;
    -- desde el primer mes en SAP con un CECO de ese yacimiento, después del último en otro
    select max(m.mes) into v_desde from public.nomina_mensual m
     where r.d <> '' and m.dni = r.d and m.ocupada and public.yac_de_ceco(m.ceco) is distinct from r.yac;
    select m.ceco into v_previo from public.nomina_mensual m
     where r.d <> '' and m.dni = r.d and m.ocupada and m.mes = v_desde order by m.id limit 1;
    v_desde := coalesce((select min(m.mes) from public.nomina_mensual m
                          where r.d <> '' and m.dni = r.d and m.ocupada and m.mes > coalesce(v_desde, '1900-01-01')),
                        date_trunc('month', current_date)::date);
    update public.nomina set yacimiento = r.yac where id = r.id;
    update public.nov_personal p set yacimiento = r.yac
     where p.nomina_id = r.id and p.periodo >= v_desde
       and not exists (select 1 from public.nov_periodos x where x.periodo = p.periodo and x.estado = 'cerrado');
    insert into public.nov_movimientos (nomina_id, nro_pers, nombre, desde, de_yacimiento, de_sector, a_yacimiento, a_sector,
      motivo, avisar, autor_nombre)
    values (r.id, r.nro_pers, r.nombre, v_desde, r.yacimiento, r.sector, r.yac, r.sector,
      case when v_previo is not null then 'Cambio de CECO en SAP: ' || v_previo || ' → ' || r.ceco
           else 'Yacimiento según el CECO de SAP (' || r.ceco || ')' end, true, 'SAP');
    insert into public.nov_historial (nro_pers, nomina_id, nombre, periodo, fecha, tipo, detalle, origen)
    values (r.nro_pers, r.id, r.nombre, v_desde, v_desde, 'Movimiento',
      r.yacimiento || ' → ' || r.yac || ' · ' || case when v_previo is not null then 'cambio de CECO en SAP: ' || v_previo || ' → ' || r.ceco
           else 'según el CECO de SAP (' || r.ceco || ')' end, 'sap');
    v_mov := v_mov + 1;
  end loop;
  return jsonb_build_object('movidos', v_mov, 'completados', v_comp);
end $$;
revoke all on function public.mover_por_ceco() from public, anon, authenticated;

-- Yacimiento, sector y encuadre de cada fila mensual: el yacimiento sale del CECO cuando lo define.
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
    yacimiento = coalesce(public.yac_de_ceco(x.ceco), case when a.ceco = x.ceco then a.yacimiento end, o.yac, a.yacimiento),
    sector     = coalesce(case when a.ceco = m.ceco then a.sector end, o.sec, a.sector),
    encuadre   = coalesce(a.encuadre, o.enc)
  from public.nomina_mensual x
  left join app a on a.d = x.dni
  left join moda o on o.ceco = x.ceco
  where x.id = m.id
    and (m.yacimiento, m.sector, m.encuadre) is distinct from
        (coalesce(public.yac_de_ceco(x.ceco), case when a.ceco = x.ceco then a.yacimiento end, o.yac, a.yacimiento),
         coalesce(case when a.ceco = x.ceco then a.sector end, o.sec, a.sector),
         coalesce(a.encuadre, o.enc));
end $$;
revoke all on function public.rotular_nomina_mensual() from public, anon;
grant execute on function public.rotular_nomina_mensual() to authenticated;

-- La sincronización con SAP también mueve de yacimiento según el CECO.
create or replace function public.sincronizar_nomina_sap(p_mes date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mes date; v_ceco int; v_pos int; v_nro int; v_alta int; v_yac jsonb;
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

  v_yac := public.mover_por_ceco();
  perform public.rotular_nomina_mensual();

  return jsonb_build_object('mes', v_mes, 'ceco', v_ceco, 'pos', v_pos, 'nro_pers', v_nro, 'altas', v_alta,
    'movidos', v_yac->'movidos', 'yac_completado', v_yac->'completados');
end $$;
revoke all on function public.sincronizar_nomina_sap(date) from public, anon;
grant execute on function public.sincronizar_nomina_sap(date) to authenticated;

-- Primera corrida (14/12/2026): aplica el yacimiento del CECO a la Nómina y a las nóminas mensuales.
select public.sincronizar_nomina_sap();
