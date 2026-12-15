-- Permiso OT: lector que audita la gestión de RRHH. Ve todo lo de RRHH (incluidos datos
-- personales y montos) en solo lectura, salvo las observaciones médicas, y pide abrir o
-- cerrar sillas y movimientos internos, que RRHH aprueba.

alter table public.lectores add column if not exists ot boolean not null default false;

create or replace function public.es_ot() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.puede_leer() and not public.is_staff() and exists (
    select 1 from auth.users u join public.lectores l on l.email = lower(u.email)
     where u.id = auth.uid() and l.ot)
$$;
revoke all on function public.es_ot() from public, anon;
grant execute on function public.es_ot() to authenticated;

create or replace function public.set_ot(p_email text, p_valor boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.lectores set ot = coalesce(p_valor, false) where email = lower(trim(p_email));
end $$;
revoke all on function public.set_ot(text, boolean) from public, anon;
grant execute on function public.set_ot(text, boolean) to authenticated;

-- OT incluye Seguimiento y Dotación
create or replace function public.es_seguimiento() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff()
      or (public.puede_leer() and exists (
            select 1 from auth.users u join public.lectores l on l.email = lower(u.email)
             where u.id = auth.uid() and (l.seguimiento or l.ot)))
$$;
create or replace function public.es_dotacion() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff()
      or (public.puede_leer() and exists (
            select 1 from auth.users u join public.lectores l on l.email = lower(u.email)
             where u.id = auth.uid() and (l.dotacion or l.ot)))
$$;

-- Lectura de las tablas de RRHH (candidates va por la vista candidates_ot, sin observaciones médicas)
do $$
declare t text;
begin
  foreach t in array array['positions','position_candidates','position_history','nomina','nomina_mensual',
    'evaluaciones','entrevistadores','postulaciones','busquedas','capacitaciones','capacitacion_cursantes',
    'dotacion_ajustes','dotacion_requerida','tabla_salarial','puestos_convenio','sap_posiciones',
    'nomina_sap_cambios','movimientos_internos','nov_movimientos','avisos','vacantes_pj','vacantes_pj_importaciones']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_ot', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.es_ot())', t || '_ot', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

do $$
declare cols text;
begin
  select string_agg(format('c.%I', column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'candidates' and column_name <> 'interconsulta_obs';
  execute 'drop view if exists public.candidates_ot';
  execute 'create view public.candidates_ot with (security_barrier) as select ' || cols
       || ' from public.candidates c where public.es_ot()';
end $$;
revoke all on public.candidates_ot from public, anon;
grant select on public.candidates_ot to authenticated;

-- CV de candidatos y de postulaciones
drop policy if exists cvs_ot_select on storage.objects;
create policy cvs_ot_select on storage.objects for select to authenticated
  using (bucket_id in ('cvs', 'postulaciones') and public.es_ot());

-- funciones de lectura que hoy solo responden a RRHH
create or replace function public.nombre_de_usuario(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when public.is_staff() or public.es_ot() then
    (select coalesce(nullif(trim(s.nombre), ''), split_part(u.email, '@', 1))
       from auth.users u left join public.staff s on lower(s.email) = lower(u.email)
      where u.id = p_uid)
  end
$$;
create or replace function public.sectores_disponibles() returns text[]
language sql stable security definer set search_path = '' as $$
  select case when public.is_staff() or public.es_entrevistador() or public.es_ot() then
    array(select distinct s from (select servicio s from public.candidates union select sector from public.positions) x
           where nullif(trim(s), '') is not null order by 1)
  end
$$;
create or replace function public.registrar_uso(p_pantalla text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rol text;
begin
  if v_uid is null or p_pantalla is null or p_pantalla !~ '^[a-z]{2,30}$' then return; end if;
  if exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.excluir_uso) then return; end if;
  v_rol := case
    when public.is_staff() then 'rrhh'
    when public.es_entrevistador() then 'supervisor'
    when public.es_facilitador() then 'facilitador'
    when public.es_ot() then 'ot'
    when public.puede_leer() then 'lectura'
  end;
  if v_rol is null then return; end if;
  if exists (select 1 from public.uso_app
              where user_id = v_uid and pantalla = p_pantalla and creado > now() - interval '10 minutes') then
    return;
  end if;
  insert into public.uso_app (user_id, rol, pantalla) values (v_uid, v_rol, p_pantalla);
end
$$;

-- Solicitudes de OT: abrir silla, cerrar silla y movimiento interno. RRHH aprueba o rechaza.
create table if not exists public.solicitudes_ot (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('abrir', 'cerrar', 'movimiento')),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada', 'anulada')),
  position_id uuid references public.positions(id) on delete set null,
  nomina_id uuid references public.nomina(id) on delete set null,
  datos jsonb not null default '{}'::jsonb,
  motivo text,
  creado_por uuid default auth.uid(),
  creado_email text default lower(auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  resuelto_por text,
  resuelto_at timestamptz,
  respuesta text,
  resultado jsonb
);
alter table public.solicitudes_ot enable row level security;
drop policy if exists solicitudes_ot_leer on public.solicitudes_ot;
create policy solicitudes_ot_leer on public.solicitudes_ot for select to authenticated
  using (public.is_staff() or public.es_ot());
revoke all on public.solicitudes_ot from public, anon, authenticated;
grant select on public.solicitudes_ot to authenticated;

create or replace function public.solicitar_ot(p_tipo text, p_position uuid, p_nomina uuid, p_datos jsonb, p_motivo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.positions; n public.nomina; v_id uuid; d jsonb := coalesce(p_datos, '{}'::jsonb);
begin
  if not public.es_ot() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Datos incompletos: motivo' using errcode = '22023'; end if;
  if p_tipo = 'abrir' then
    if nullif(btrim(d->>'puesto'), '') is null or nullif(btrim(d->>'yacimiento'), '') is null then
      raise exception 'Datos incompletos: puesto y yacimiento' using errcode = '22023';
    end if;
  elsif p_tipo = 'cerrar' then
    select * into s from public.positions where id = p_position;
    if s.id is null then raise exception 'La silla no existe' using errcode = '22023'; end if;
    d := d || jsonb_build_object('puesto', s.puesto, 'yacimiento', s.yacimiento, 'sector', s.sector, 'pos_sap', s.pos_sap,
                                 'candidato', s.candidato_nombre, 'etapa', s.stage);
  elsif p_tipo = 'movimiento' then
    select * into s from public.positions where id = p_position;
    select * into n from public.nomina where id = p_nomina and estado = 'activo';
    if s.id is null or n.id is null then raise exception 'Datos incompletos: silla y persona' using errcode = '22023'; end if;
    if s.candidate_id is not null or nullif(btrim(s.candidato_nombre), '') is not null then
      raise exception 'OCUPADA: la silla ya tiene una persona' using errcode = '22023';
    end if;
    if coalesce(d->>'decision', '') not in ('nueva_silla', 'optimiza') or nullif(d->>'fecha', '') is null then
      raise exception 'Datos incompletos: fecha y qué pasa con el puesto que deja' using errcode = '22023';
    end if;
    d := d || jsonb_build_object('silla', concat_ws(' · ', s.puesto, s.sector, s.yacimiento), 'persona', n.nombre,
                                 'deja', concat_ws(' · ', coalesce(n.puesto, n.funcion), n.sector, n.yacimiento));
  else
    raise exception 'Tipo de solicitud desconocido' using errcode = '22023';
  end if;
  if exists (select 1 from public.solicitudes_ot where estado = 'pendiente' and tipo = p_tipo and tipo <> 'abrir'
               and position_id is not distinct from p_position) then
    raise exception 'Ya hay una solicitud pendiente para esa silla' using errcode = '22023';
  end if;
  insert into public.solicitudes_ot (tipo, position_id, nomina_id, datos, motivo)
  values (p_tipo, p_position, p_nomina, d, btrim(p_motivo)) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.solicitar_ot(text, uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.solicitar_ot(text, uuid, uuid, jsonb, text) to authenticated;

-- quien pidió puede anular su solicitud mientras está pendiente
create or replace function public.anular_solicitud_ot(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.solicitudes_ot set estado = 'anulada', resuelto_at = now(), resuelto_por = 'Quien la pidió'
   where id = p_id and estado = 'pendiente' and creado_por = auth.uid();
  if not found then raise exception 'No se puede anular' using errcode = '22023'; end if;
end $$;
revoke all on function public.anular_solicitud_ot(uuid) from public, anon;
grant execute on function public.anular_solicitud_ot(uuid) to authenticated;

-- RRHH aprueba (con los datos que haya corregido) o rechaza
create or replace function public.resolver_solicitud_ot(p_id uuid, p_aprobar boolean, p_datos jsonb default null, p_respuesta text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.solicitudes_ot; d jsonb; v_res jsonb; v_pos text; v_obs text; v_id uuid; v_quien text;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  select * into r from public.solicitudes_ot where id = p_id for update;
  if r.id is null or r.estado <> 'pendiente' then raise exception 'La solicitud ya fue resuelta' using errcode = '22023'; end if;
  d := r.datos || coalesce(p_datos, '{}'::jsonb);
  v_quien := coalesce(public.nombre_de_usuario(auth.uid()), 'RRHH');
  if p_aprobar then
    if r.tipo = 'abrir' then
      v_pos := nullif(btrim(d->>'pos_sap'), '');
      v_obs := concat_ws(E'\n', nullif(btrim(d->>'observaciones'), ''), 'Abierta a pedido de OT: ' || r.motivo);
      if v_pos is not null and exists (select 1 from public.positions x where btrim(x.pos_sap) = v_pos) then
        v_obs := v_obs || E'\nPOS SAP ' || v_pos || ': figura en otra silla.';
        v_pos := null;
      end if;
      insert into public.positions (puesto, yacimiento, sector, ceco, pos_sap, diagrama, turno, encuadre, jefe_directo,
        fecha_inicio, fecha_objetivo, observaciones, stage, tipo_cobertura)
      values (btrim(d->>'puesto'), btrim(d->>'yacimiento'), nullif(btrim(d->>'sector'), ''), nullif(btrim(d->>'ceco'), ''), v_pos,
        nullif(btrim(d->>'diagrama'), ''), nullif(btrim(d->>'turno'), ''), coalesce(nullif(btrim(d->>'encuadre'), ''), 'PP'),
        nullif(btrim(d->>'jefe_directo'), ''), coalesce(nullif(d->>'fecha_inicio', '')::date, current_date),
        nullif(d->>'fecha_objetivo', '')::date, v_obs, 'sin_candidato', coalesce(nullif(btrim(d->>'tipo_cobertura'), ''), 'Búsqueda externa'))
      returning id into v_id;
      v_res := jsonb_build_object('silla', v_id);
    elsif r.tipo = 'cerrar' then
      if r.position_id is null then raise exception 'La silla ya no existe' using errcode = '22023'; end if;
      delete from public.positions where id = r.position_id;
      v_res := jsonb_build_object('cerrada', true);
    else
      v_res := public.cubrir_con_movimiento(r.position_id, r.nomina_id, (d->>'fecha')::date, d->>'decision',
        case when d->>'decision' = 'nueva_silla' then d->'nueva' end,
        concat_ws(' · ', 'Propuesto por OT: ' || r.motivo, nullif(btrim(p_respuesta), '')));
    end if;
  end if;
  update public.solicitudes_ot set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
         datos = d, resuelto_por = v_quien, resuelto_at = now(), respuesta = nullif(btrim(p_respuesta), ''), resultado = v_res
   where id = r.id;
  return coalesce(v_res, '{}'::jsonb);
end $$;
revoke all on function public.resolver_solicitud_ot(uuid, boolean, jsonb, text) from public, anon;
grant execute on function public.resolver_solicitud_ot(uuid, boolean, jsonb, text) to authenticated;
