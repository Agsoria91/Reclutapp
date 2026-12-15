-- Cubrir una silla con un movimiento interno (pedido del usuario, 15/12/2026): se elige a la persona
-- de la Nómina y RRHH decide qué pasa con el puesto que deja: se abre una nueva silla (con los datos
-- de búsqueda que RRHH revisa y aprueba) o se optimiza (no se repone). En los dos casos el movimiento
-- queda registrado: movimientos_internos, Novedades › Movimientos, historial de novedades, parte y Evolución.

create table if not exists public.movimientos_internos (
  id uuid primary key default gen_random_uuid(),
  nomina_id uuid references public.nomina(id) on delete set null,
  nombre text,
  fecha date not null,
  position_id uuid references public.positions(id) on delete set null,
  de_yacimiento text, de_sector text, de_puesto text, de_ceco text, de_pos text,
  a_yacimiento text, a_sector text, a_puesto text,
  decision text not null check (decision in ('nueva_silla', 'optimiza')),
  nueva_position_id uuid references public.positions(id) on delete set null,
  nota text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table public.movimientos_internos enable row level security;
drop policy if exists movimientos_internos_staff on public.movimientos_internos;
create policy movimientos_internos_staff on public.movimientos_internos for select to authenticated using (public.is_staff());
revoke all on public.movimientos_internos from public, anon, authenticated;
grant select on public.movimientos_internos to authenticated;

create or replace function public.cubrir_con_movimiento(
  p_position uuid, p_nomina uuid, p_fecha date, p_decision text, p_nueva jsonb default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.positions; n public.nomina; v_dni text; v_stage text; v_nueva uuid; v_pos text; v_obs text; v_mov uuid;
  v_de_sector text; v_a_sector text; v_motivo text; v_origen public.positions;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if p_decision not in ('nueva_silla', 'optimiza') or p_fecha is null then raise exception 'Datos incompletos' using errcode = '22023'; end if;
  select * into s from public.positions where id = p_position for update;
  if s.id is null then raise exception 'La silla no existe' using errcode = '22023'; end if;
  if s.candidate_id is not null or nullif(btrim(s.candidato_nombre), '') is not null then
    raise exception 'OCUPADA: la silla ya tiene una persona' using errcode = '22023';
  end if;
  select * into n from public.nomina where id = p_nomina and estado = 'activo';
  if n.id is null then raise exception 'La persona no está activa en la Nómina' using errcode = '22023'; end if;
  if p_decision = 'nueva_silla' and (nullif(btrim(p_nueva->>'puesto'), '') is null or nullif(btrim(p_nueva->>'yacimiento'), '') is null) then
    raise exception 'Datos incompletos: puesto y yacimiento de la nueva silla' using errcode = '22023';
  end if;
  if n.position_id is not null then select * into v_origen from public.positions where id = n.position_id; end if;

  v_dni := nullif(regexp_replace(coalesce(n.dni, ''), '\D', '', 'g'), '');
  v_de_sector := n.sector; v_a_sector := coalesce(public.canon_sector(s.sector), s.sector);
  v_motivo := 'Movimiento interno a ' || coalesce(s.puesto, 'otra silla') || ' (' || coalesce(s.yacimiento, '') || ')'
    || case when p_decision = 'nueva_silla' then ' · se abre una nueva silla para su puesto' else ' · puesto de origen optimizado' end;

  -- Evolución, parte e historial desde el mes del movimiento
  if v_dni is not null then
    if nullif(btrim(s.yacimiento), '') is not null and s.yacimiento is distinct from n.yacimiento then
      perform public.ajustar_dotacion(v_dni, 'yacimiento', s.yacimiento, p_fecha, v_motivo);
    end if;
    if nullif(btrim(v_a_sector), '') is not null and v_a_sector is distinct from n.sector then
      perform public.ajustar_dotacion(v_dni, 'sector', v_a_sector, p_fecha, v_motivo);
    end if;
  end if;

  -- la silla queda cubierta por la persona (si la fecha ya llegó, ingresada: la Nómina pasa a esta silla)
  v_stage := case when p_fecha <= current_date then 'ingresado' else 'proximo_ingreso' end;
  perform set_config('reclutapp.sync', '1', true);
  if v_stage = 'ingresado' then update public.nomina set position_id = s.id where id = n.id; end if;
  update public.positions set candidato_nombre = n.nombre, candidate_id = null, tipo_cobertura = 'Movimiento interno',
         procedencia = coalesce(procedencia, 'Movimiento interno'), stage = v_stage, fecha_ingreso = p_fecha,
         observaciones = concat_ws(E'\n', nullif(observaciones, ''), 'Movimiento interno desde ' || concat_ws(' · ', coalesce(n.puesto, n.funcion), n.sector, n.yacimiento)
           || case when p_decision = 'nueva_silla' then ' (se abre una nueva silla para su puesto).' else ' (puesto de origen optimizado).' end)
   where id = s.id;
  perform set_config('reclutapp.sync', '', true);

  -- puesto que deja: nueva silla con los datos que aprobó RRHH
  if p_decision = 'nueva_silla' then
    v_pos := nullif(btrim(p_nueva->>'pos_sap'), '');
    v_obs := nullif(btrim(p_nueva->>'observaciones'), '');
    if v_pos is not null and exists (select 1 from public.positions x where btrim(x.pos_sap) = v_pos) then
      v_obs := concat_ws(E'\n', v_obs, 'POS SAP ' || v_pos || ': figura en otra silla; cargarla cuando se libere.');
      v_pos := null;
    end if;
    insert into public.positions (puesto, yacimiento, sector, ceco, pos_sap, diagrama, turno, encuadre, jefe_directo,
      fecha_inicio, fecha_objetivo, observaciones, stage, tipo_cobertura, convenio, categoria, puesto_convenio, basico)
    values (btrim(p_nueva->>'puesto'), btrim(p_nueva->>'yacimiento'), nullif(btrim(p_nueva->>'sector'), ''),
      nullif(btrim(p_nueva->>'ceco'), ''), v_pos, nullif(btrim(p_nueva->>'diagrama'), ''), nullif(btrim(p_nueva->>'turno'), ''),
      coalesce(nullif(btrim(p_nueva->>'encuadre'), ''), n.encuadre, 'PP'), nullif(btrim(p_nueva->>'jefe_directo'), ''),
      coalesce(nullif(p_nueva->>'fecha_inicio', '')::date, p_fecha), nullif(p_nueva->>'fecha_objetivo', '')::date,
      concat_ws(E'\n', 'Reemplazo de ' || n.nombre || ' (movimiento interno a ' || coalesce(s.puesto, '') || ', ' || coalesce(s.yacimiento, '') || ').', v_obs),
      'sin_candidato', 'Búsqueda externa', v_origen.convenio, v_origen.categoria, v_origen.puesto_convenio, v_origen.basico)
    returning id into v_nueva;
  end if;

  insert into public.movimientos_internos (nomina_id, nombre, fecha, position_id, de_yacimiento, de_sector, de_puesto, de_ceco, de_pos,
    a_yacimiento, a_sector, a_puesto, decision, nueva_position_id, nota)
  values (n.id, n.nombre, p_fecha, s.id, n.yacimiento, v_de_sector, coalesce(n.puesto, n.funcion), n.ceco, n.pos,
    s.yacimiento, v_a_sector, s.puesto, p_decision, v_nueva, nullif(btrim(p_nota), ''))
  returning id into v_mov;

  insert into public.nov_movimientos (nomina_id, nro_pers, nombre, desde, de_yacimiento, de_sector, a_yacimiento, a_sector, motivo, avisar, autor_nombre)
  values (n.id, n.nro_pers, n.nombre, p_fecha, n.yacimiento, v_de_sector, s.yacimiento, v_a_sector,
    v_motivo || coalesce(' · ' || nullif(btrim(p_nota), ''), ''), false, 'RRHH');

  return jsonb_build_object('movimiento', v_mov, 'nueva_silla', v_nueva, 'etapa', v_stage);
end $$;
revoke all on function public.cubrir_con_movimiento(uuid, uuid, date, text, jsonb, text) from public, anon;
grant execute on function public.cubrir_con_movimiento(uuid, uuid, date, text, jsonb, text) to authenticated;
