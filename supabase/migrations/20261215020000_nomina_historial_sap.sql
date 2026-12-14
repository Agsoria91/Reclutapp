-- La Nómina es el universo de todas las personas que pasaron por las nóminas mensuales de SAP
-- (criterio del usuario, 14/12/2026): altas y bajas. Cada mes que se sube:
--  · quien figura en SAP y no en la app se da de alta (activo si está en el último mes; si no, baja
--    con fecha del último mes en que figuró);
--  · quien estaba activo en la app, figuró en SAP y ya no está en el último mes, pasa a baja
--    (fecha: fin del último mes en SAP; motivo "Salida según la nómina SAP" si no tenía);
--  · quien estaba de baja y vuelve a figurar, se reactiva.
-- La fecha de ingreso de las altas desde SAP es el primer mes en que figura (estimada; queda vacía
-- si ya figuraba en la primera nómina cargada). Respaldo previo: respaldo.nomina_historial_sap_20261214.

create table if not exists respaldo.nomina_historial_sap_20261214 as select * from public.nomina;

create or replace function public.sincronizar_nomina_sap(p_mes date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mes date; v_min date; v_ceco int; v_pos int; v_nro int; v_alta int; v_hist int := 0; v_baja int := 0; v_reing int := 0; v_yac jsonb;
  v_ultimo boolean;
begin
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_mes := coalesce(p_mes, (select max(mes) from public.nomina_mensual));
  if v_mes is null then return jsonb_build_object('mes', null); end if;
  v_ultimo := v_mes = (select max(mes) from public.nomina_mensual);
  v_min := (select min(mes) from public.nomina_mensual);
  perform set_config('reclutapp.sync', '1', true);

  create temp table _sap on commit drop as
    select distinct on (dni) dni, nombre, ceco, posicion, funcion
      from public.nomina_mensual where mes = v_mes and ocupada and dni is not null order by dni, id;
  create temp table _nro on commit drop as
    select distinct on (dni) dni, nro_pers from public.nomina_mensual
     where nro_pers is not null and nro_pers <> '' and dni is not null order by dni, mes desc, id;
  -- recorrido de cada persona en SAP: primer y último mes, y su última fila
  create temp table _per on commit drop as
    select distinct on (m.dni) m.dni, m.nombre, m.ceco, m.posicion, m.funcion, m.yacimiento, m.sector, m.encuadre, m.mes ultimo,
           min(m.mes) over (partition by m.dni) primero
      from public.nomina_mensual m where m.ocupada and m.dni is not null and nullif(trim(m.nombre), '') is not null
     order by m.dni, m.mes desc, m.id;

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

  -- altas: quien está en el mes y no en la app
  insert into public.nomina (nombre, dni, nro_pers, ceco, pos, funcion, yacimiento, sector, encuadre, fecha_ingreso, estado, origen, notas)
  select s.nombre, s.dni, r.nro_pers, s.ceco, s.posicion, s.funcion, p.yacimiento, p.sector, p.encuadre,
         case when p.primero > v_min then p.primero end, 'activo', 'planilla',
         'Alta desde la nómina SAP ' || to_char(v_mes, 'MM-YYYY') || ' (figura en SAP desde ' || to_char(p.primero, 'MM-YYYY')
           || case when p.primero > v_min then '; fecha de ingreso estimada' else '' end || '). Completar los datos que falten.'
    from _sap s join _per p on p.dni = s.dni left join _nro r on r.dni = s.dni
   where nullif(trim(s.nombre), '') is not null
     and not exists (select 1 from public.nomina n where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni);
  get diagnostics v_alta = row_count;

  if v_ultimo then
    -- historial: quien pasó por SAP, ya no está y nunca estuvo en la app
    insert into public.nomina (nombre, dni, nro_pers, ceco, pos, funcion, yacimiento, sector, encuadre, fecha_ingreso, estado, fecha_baja, motivo_baja, origen, notas)
    select p.nombre, p.dni, r.nro_pers, p.ceco, p.posicion, p.funcion, p.yacimiento, p.sector, p.encuadre,
           case when p.primero > v_min then p.primero end, 'baja', (p.ultimo + interval '1 month' - interval '1 day')::date,
           'Salida según la nómina SAP', 'planilla',
           'Historial desde la nómina SAP: figuró de ' || to_char(p.primero, 'MM-YYYY') || ' a ' || to_char(p.ultimo, 'MM-YYYY')
             || case when p.primero > v_min then ' (fecha de ingreso estimada)' else '' end || '.'
      from _per p left join _nro r on r.dni = p.dni
     where p.ultimo < v_mes
       and not exists (select 1 from public.nomina n where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = p.dni);
    get diagnostics v_hist = row_count;

    -- bajas: activos en la app que figuraron en SAP y ya no están (salvo que hayan reingresado después)
    update public.nomina n set estado = 'baja', fecha_baja = (p.ultimo + interval '1 month' - interval '1 day')::date,
           motivo_baja = coalesce(nullif(n.motivo_baja, ''), 'Salida según la nómina SAP')
      from _per p
     where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = p.dni and p.ultimo < v_mes
       and (n.fecha_ingreso is null or n.fecha_ingreso <= (p.ultimo + interval '1 month' - interval '1 day')::date);
    get diagnostics v_baja = row_count;

    -- reingresos: de baja en la app y de vuelta en SAP después de la baja
    update public.nomina n set estado = 'activo', fecha_baja = null, motivo_baja = null,
           notas = concat_ws(' ', nullif(n.notas, ''), 'Reingreso según la nómina SAP ' || to_char(v_mes, 'MM-YYYY')
             || ' (baja anterior: ' || to_char(n.fecha_baja, 'DD/MM/YYYY') || ').')
      from _sap s
     where n.estado = 'baja' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni
       and n.fecha_baja is not null and n.fecha_baja < v_mes;
    get diagnostics v_reing = row_count;
  end if;

  v_yac := public.mover_por_ceco();
  perform public._rotular_nomina_mensual(null);
  perform set_config('reclutapp.sync', '', true);

  return jsonb_build_object('mes', v_mes, 'ceco', v_ceco, 'pos', v_pos, 'nro_pers', v_nro, 'altas', v_alta,
    'historial', v_hist, 'bajas', v_baja, 'reingresos', v_reing,
    'movidos', v_yac->'movidos', 'yac_completado', v_yac->'completados');
end $$;
revoke all on function public.sincronizar_nomina_sap(date) from public, anon;
grant execute on function public.sincronizar_nomina_sap(date) to authenticated;

-- Primera corrida: suma el historial de SAP a la Nómina.
select public.sincronizar_nomina_sap();
