-- Cambios de SAP con aprobación de RRHH (criterio del usuario, 15/12/2026): al subir una nómina
-- mensual de SAP, la Nómina de la app ya no se modifica sola. Cada diferencia (alta, historial,
-- baja, reingreso, CECO, POS, Nº de personal, yacimiento por CECO) queda pendiente en
-- nomina_sap_cambios hasta que RRHH la aprueba (se aplica) o la rechaza (no se vuelve a proponer
-- mientras SAP diga lo mismo). Las nóminas mensuales (dato de SAP) se siguen cargando y rotulando igual.

create table if not exists public.nomina_sap_cambios (
  id bigserial primary key,
  mes date not null,
  nomina_id uuid references public.nomina(id) on delete cascade,
  dni text not null,
  nombre text,
  tipo text not null check (tipo in ('alta', 'historial', 'baja', 'reingreso', 'ceco', 'pos', 'nro_pers', 'yacimiento')),
  actual text,
  nuevo text,
  detalle jsonb not null default '{}'::jsonb,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  created_at timestamptz not null default now(),
  resuelto_at timestamptz,
  resuelto_por uuid
);
create index if not exists nomina_sap_cambios_estado_idx on public.nomina_sap_cambios (estado, dni);
alter table public.nomina_sap_cambios enable row level security;
drop policy if exists nomina_sap_cambios_staff on public.nomina_sap_cambios;
create policy nomina_sap_cambios_staff on public.nomina_sap_cambios for select to authenticated using (public.is_staff());
revoke all on public.nomina_sap_cambios from public, anon, authenticated;
grant select on public.nomina_sap_cambios to authenticated;
revoke all on sequence public.nomina_sap_cambios_id_seq from public, anon, authenticated;

-- mover_por_ceco: ahora se puede limitar a algunas personas (las aprobadas).
drop function if exists public.mover_por_ceco();
create or replace function public.mover_por_ceco(p_ids uuid[] default null)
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
       and (p_ids is null or n.id = any(p_ids))
  loop
    if r.yacimiento is null then
      update public.nomina set yacimiento = r.yac where id = r.id;
      v_comp := v_comp + 1;
      continue;
    end if;
    select max(m.mes) into v_desde from public.nomina_mensual m
     where r.d <> '' and m.dni = r.d and m.ocupada and public.yac_de_ceco(m.ceco) is distinct from r.yac;
    select m.ceco into v_previo from public.nomina_mensual m
     where r.d <> '' and m.dni = r.d and m.ocupada and m.mes = v_desde order by m.id limit 1;
    v_desde := coalesce((select min(m.mes) from public.nomina_mensual m
                          where r.d <> '' and m.dni = r.d and m.ocupada and m.mes > coalesce(v_desde, '1900-01-01')),
                        date_trunc('month', current_date)::date);
    if exists (select 1 from public.dotacion_ajustes a where a.dni = r.d and a.campo = 'yacimiento' and a.desde >= v_desde) then
      continue;
    end if;
    if exists (select 1 from public.dotacion_ajustes a where a.dni = r.d and a.campo = 'yacimiento') then
      insert into public.dotacion_ajustes (dni, campo, desde, valor, nota, origen)
      values (r.d, 'yacimiento', v_desde, r.yac, 'Cambio de CECO en SAP', 'sap')
      on conflict (dni, campo, desde) do nothing;
    end if;
    update public.nomina set yacimiento = r.yac where id = r.id;
    update public.nov_personal p set yacimiento = r.yac
     where p.nomina_id = r.id and p.periodo >= v_desde
       and not exists (select 1 from public.nov_periodos x where x.periodo = p.periodo and x.estado = 'cerrado');
    insert into public.nov_movimientos (nomina_id, nro_pers, nombre, desde, de_yacimiento, de_sector, a_yacimiento, a_sector,
      motivo, avisar, autor_nombre)
    values (r.id, r.nro_pers, r.nombre, v_desde, r.yacimiento, r.sector, r.yac, r.sector,
      case when v_previo is not null then 'Cambio de CECO en SAP: ' || v_previo || ' → ' || r.ceco
           else 'Yacimiento según el CECO de SAP (' || r.ceco || ')' end, false, 'SAP');
    insert into public.nov_historial (nro_pers, nomina_id, nombre, periodo, fecha, tipo, detalle, origen)
    values (r.nro_pers, r.id, r.nombre, v_desde, v_desde, 'Movimiento',
      r.yacimiento || ' → ' || r.yac || ' · ' || case when v_previo is not null then 'cambio de CECO en SAP: ' || v_previo || ' → ' || r.ceco
           else 'según el CECO de SAP (' || r.ceco || ')' end, 'sap');
    v_mov := v_mov + 1;
  end loop;
  return jsonb_build_object('movidos', v_mov, 'completados', v_comp);
end $$;
revoke all on function public.mover_por_ceco(uuid[]) from public, anon;
grant execute on function public.mover_por_ceco(uuid[]) to authenticated;

-- Detecta las diferencias entre la nómina SAP de un mes (por defecto, la última) y la Nómina de la app.
-- No modifica la Nómina: reemplaza los pendientes por los detectados ahora.
create or replace function public.detectar_cambios_sap(p_mes date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_mes date; v_min date; v_ultimo boolean; v_res jsonb;
begin
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_mes := coalesce(p_mes, (select max(mes) from public.nomina_mensual));
  if v_mes is null then return jsonb_build_object('mes', null, 'total', 0); end if;
  v_ultimo := v_mes = (select max(mes) from public.nomina_mensual);
  v_min := (select min(mes) from public.nomina_mensual);
  drop table if exists _sap, _nro, _per, _app, _c;

  create temp table _sap on commit drop as
    select distinct on (dni) dni, nombre, upper(trim(ceco)) ceco, posicion, funcion
      from public.nomina_mensual where mes = v_mes and ocupada and dni is not null order by dni, id;
  create temp table _nro on commit drop as
    select distinct on (dni) dni, nro_pers from public.nomina_mensual
     where nro_pers is not null and nro_pers <> '' and dni is not null order by dni, mes desc, id;
  create temp table _per on commit drop as
    select distinct on (m.dni) m.dni, m.nombre, m.ceco, m.posicion, m.funcion, m.yacimiento, m.sector, m.encuadre, m.mes ultimo,
           min(m.mes) over (partition by m.dni) primero
      from public.nomina_mensual m where m.ocupada and m.dni is not null and nullif(trim(m.nombre), '') is not null
     order by m.dni, m.mes desc, m.id;
  create temp table _app on commit drop as
    select n.*, regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') d from public.nomina n;
  create temp table _c (nomina_id uuid, dni text, nombre text, tipo text, actual text, nuevo text, detalle jsonb) on commit drop;

  -- CECO (con el yacimiento que implica, si el CECO lo define)
  insert into _c select a.id, a.d, a.nombre, 'ceco', a.ceco, s.ceco,
         jsonb_build_object('yac_actual', a.yacimiento, 'yac_nuevo', coalesce(public.yac_de_ceco(s.ceco), a.yacimiento))
    from _app a join _sap s on s.dni = a.d
   where a.estado = 'activo' and s.ceco is not null and upper(trim(coalesce(a.ceco, ''))) is distinct from s.ceco;
  -- POS y Nº de personal
  insert into _c select a.id, a.d, a.nombre, 'pos', a.pos, s.posicion, '{}'::jsonb
    from _app a join _sap s on s.dni = a.d
   where a.estado = 'activo' and nullif(s.posicion, '') is not null
     and regexp_replace(coalesce(a.pos, ''), '\D', '', 'g') is distinct from regexp_replace(s.posicion, '\D', '', 'g');
  insert into _c select a.id, a.d, a.nombre, 'nro_pers', null, r.nro_pers, '{}'::jsonb
    from _app a join _nro r on r.dni = a.d where coalesce(a.nro_pers, '') = '';
  -- yacimiento según el CECO actual (sin cambio de CECO), salvo que el yacimiento se haya cargado a mano
  insert into _c select a.id, a.d, a.nombre, 'yacimiento', a.yacimiento, public.yac_de_ceco(a.ceco), jsonb_build_object('ceco', a.ceco)
    from _app a
   where a.estado = 'activo' and public.yac_de_ceco(a.ceco) is not null and a.yacimiento is distinct from public.yac_de_ceco(a.ceco)
     and not exists (select 1 from _c c where c.nomina_id = a.id and c.tipo = 'ceco')
     and not exists (select 1 from public.dotacion_ajustes j where j.dni = a.d and j.campo = 'yacimiento' and j.origen <> 'sap' and j.valor = a.yacimiento);
  -- altas: en SAP este mes y no en la app
  insert into _c select null, s.dni, s.nombre, 'alta', null, 'activo',
         jsonb_build_object('nro_pers', r.nro_pers, 'ceco', s.ceco, 'pos', s.posicion, 'funcion', s.funcion,
           'yacimiento', p.yacimiento, 'sector', p.sector, 'encuadre', p.encuadre,
           'fecha_ingreso', case when p.primero > v_min then p.primero end, 'primero', p.primero,
           'notas', 'Alta desde la nómina SAP ' || to_char(v_mes, 'MM-YYYY') || ' (figura en SAP desde ' || to_char(p.primero, 'MM-YYYY')
             || case when p.primero > v_min then '; fecha de ingreso estimada' else '' end || '). Completar los datos que falten.')
    from _sap s join _per p on p.dni = s.dni left join _nro r on r.dni = s.dni
   where nullif(trim(s.nombre), '') is not null and not exists (select 1 from _app a where a.d = s.dni);

  if v_ultimo then
    insert into _c select null, p.dni, p.nombre, 'historial', null, 'baja',
           jsonb_build_object('nro_pers', r.nro_pers, 'ceco', p.ceco, 'pos', p.posicion, 'funcion', p.funcion,
             'yacimiento', p.yacimiento, 'sector', p.sector, 'encuadre', p.encuadre,
             'fecha_ingreso', case when p.primero > v_min then p.primero end, 'primero', p.primero, 'ultimo', p.ultimo,
             'fecha_baja', (p.ultimo + interval '1 month' - interval '1 day')::date,
             'notas', 'Historial desde la nómina SAP: figuró de ' || to_char(p.primero, 'MM-YYYY') || ' a ' || to_char(p.ultimo, 'MM-YYYY')
               || case when p.primero > v_min then ' (fecha de ingreso estimada)' else '' end || '.')
      from _per p left join _nro r on r.dni = p.dni
     where p.ultimo < v_mes and not exists (select 1 from _app a where a.d = p.dni);
    insert into _c select a.id, a.d, a.nombre, 'baja', 'activo', to_char((p.ultimo + interval '1 month' - interval '1 day')::date, 'YYYY-MM-DD'),
           jsonb_build_object('ultimo', p.ultimo, 'fecha_baja', (p.ultimo + interval '1 month' - interval '1 day')::date,
             'yacimiento', a.yacimiento, 'ceco', a.ceco)
      from _app a join _per p on p.dni = a.d
     where a.estado = 'activo' and p.ultimo < v_mes
       and (a.fecha_ingreso is null or a.fecha_ingreso <= (p.ultimo + interval '1 month' - interval '1 day')::date);
    insert into _c select a.id, a.d, a.nombre, 'reingreso', 'baja', 'activo',
           jsonb_build_object('fecha_baja', a.fecha_baja, 'mes', v_mes, 'ceco', s.ceco, 'yacimiento', coalesce(public.yac_de_ceco(s.ceco), a.yacimiento))
      from _app a join _sap s on s.dni = a.d
     where a.estado = 'baja' and a.fecha_baja is not null and a.fecha_baja < v_mes;
  end if;

  delete from public.nomina_sap_cambios where estado = 'pendiente';
  insert into public.nomina_sap_cambios (mes, nomina_id, dni, nombre, tipo, actual, nuevo, detalle)
  select v_mes, c.nomina_id, c.dni, c.nombre, c.tipo, c.actual, c.nuevo, coalesce(c.detalle, '{}'::jsonb)
    from _c c
   where not exists (select 1 from public.nomina_sap_cambios r where r.estado = 'rechazado' and r.dni = c.dni
                       and r.tipo = c.tipo and r.nuevo is not distinct from c.nuevo);

  perform set_config('reclutapp.sync', '1', true);
  perform public._rotular_nomina_mensual(null);
  perform set_config('reclutapp.sync', '', true);

  select jsonb_build_object('mes', v_mes,
           'total', (select count(*) from public.nomina_sap_cambios where estado = 'pendiente'),
           'tipos', coalesce((select jsonb_object_agg(tipo, n) from (select tipo, count(*) n from public.nomina_sap_cambios
                               where estado = 'pendiente' group by tipo) t), '{}'::jsonb))
    into v_res;
  return v_res;
end $$;
revoke all on function public.detectar_cambios_sap(date) from public, anon;
grant execute on function public.detectar_cambios_sap(date) to authenticated;

-- Aplica los cambios aprobados por RRHH.
create or replace function public.aplicar_cambios_sap(p_ids bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c record; v_n int := 0; v_mover uuid[] := '{}'; d jsonb;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  perform set_config('reclutapp.sync', '1', true);
  for c in
    select * from public.nomina_sap_cambios where id = any(p_ids) and estado = 'pendiente'
     order by array_position(array['alta', 'historial', 'reingreso', 'baja', 'nro_pers', 'pos', 'ceco', 'yacimiento'], tipo), id
  loop
    d := c.detalle;
    if c.tipo in ('alta', 'historial') then
      if not exists (select 1 from public.nomina n where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = c.dni) then
        insert into public.nomina (nombre, dni, nro_pers, ceco, pos, funcion, yacimiento, sector, encuadre, fecha_ingreso,
                                   estado, fecha_baja, motivo_baja, origen, notas)
        values (c.nombre, c.dni, d->>'nro_pers', d->>'ceco', d->>'pos', d->>'funcion', d->>'yacimiento', d->>'sector', d->>'encuadre',
                (d->>'fecha_ingreso')::date, case when c.tipo = 'alta' then 'activo' else 'baja' end,
                case when c.tipo = 'historial' then (d->>'fecha_baja')::date end,
                case when c.tipo = 'historial' then 'Salida según la nómina SAP' end, 'planilla', d->>'notas');
      end if;
    elsif c.tipo = 'baja' then
      update public.nomina n set estado = 'baja', fecha_baja = (d->>'fecha_baja')::date,
             motivo_baja = coalesce(nullif(n.motivo_baja, ''), 'Salida según la nómina SAP')
       where n.id = c.nomina_id and n.estado = 'activo';
    elsif c.tipo = 'reingreso' then
      update public.nomina n set estado = 'activo', fecha_baja = null, motivo_baja = null,
             notas = concat_ws(' ', nullif(n.notas, ''), 'Reingreso según la nómina SAP ' || to_char((d->>'mes')::date, 'MM-YYYY')
               || ' (baja anterior: ' || to_char(n.fecha_baja, 'DD/MM/YYYY') || ').')
       where n.id = c.nomina_id and n.estado = 'baja';
    elsif c.tipo = 'nro_pers' then
      update public.nomina set nro_pers = c.nuevo where id = c.nomina_id and coalesce(nro_pers, '') = '';
    elsif c.tipo = 'pos' then
      update public.nomina set pos = c.nuevo where id = c.nomina_id;
    elsif c.tipo = 'ceco' then
      update public.nomina set ceco = c.nuevo where id = c.nomina_id;
      v_mover := v_mover || c.nomina_id;
    elsif c.tipo = 'yacimiento' then
      v_mover := v_mover || c.nomina_id;
    end if;
    update public.nomina_sap_cambios set estado = 'aprobado', resuelto_at = now(), resuelto_por = auth.uid() where id = c.id;
    v_n := v_n + 1;
  end loop;
  if cardinality(v_mover) > 0 then perform public.mover_por_ceco(v_mover); end if;
  perform public._rotular_nomina_mensual(null);
  perform set_config('reclutapp.sync', '', true);
  return jsonb_build_object('aplicados', v_n);
end $$;
revoke all on function public.aplicar_cambios_sap(bigint[]) from public, anon;
grant execute on function public.aplicar_cambios_sap(bigint[]) to authenticated;

create or replace function public.rechazar_cambios_sap(p_ids bigint[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.nomina_sap_cambios set estado = 'rechazado', resuelto_at = now(), resuelto_por = auth.uid()
   where id = any(p_ids) and estado = 'pendiente';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.rechazar_cambios_sap(bigint[]) from public, anon;
grant execute on function public.rechazar_cambios_sap(bigint[]) to authenticated;

-- La sincronización vieja ahora solo detecta (nada se aplica sin el OK de RRHH).
create or replace function public.sincronizar_nomina_sap(p_mes date default null)
returns jsonb language sql security definer set search_path = '' as $$ select public.detectar_cambios_sap(p_mes) $$;
revoke all on function public.sincronizar_nomina_sap(date) from public, anon;
grant execute on function public.sincronizar_nomina_sap(date) to authenticated;

select public.detectar_cambios_sap();
