-- Laborales (Relaciones Laborales / Legales): validación con el sindicato.
-- Decisiones del usuario (22/12/2026):
--  - Notificación a Laborales cuando un candidato entra en la etapa "Validación RRLL".
--  - Listado del personal para validar, con CV + sus datos; ve DNI, categoría y básico (de la silla).
--  - Laborales marca "Validado" con fecha (su única acción de escritura). No cambia la etapa:
--    RRHH sigue manejando el pipeline. Al marcarlo, RRHH lo ve en la campanita con la fecha.

-- Sello propio de Laborales (no es un hito del pipeline).
alter table public.candidates add column if not exists validacion_sindicato date;
alter table public.candidates add column if not exists validacion_sindicato_por text;

-- Vista de candidatos para Laborales: + DNI (lo necesita para validar con el sindicato) y el sello.
-- (categoría, básico y puesto de convenio salen de la silla: ver positions_laborales.)
create or replace view public.candidates_laborales as
  select
    id, nombre, area, servicio, subsector, posicion, procedencia, localidad, provincia,
    stage, cv_recibido, en_entrevista, entrevista_ok, validacion_rrll, ok_rrll, epo,
    aptitud_recibida, listo_ingreso, fecha_ingreso, fecha_baja, cancelado, motivos_baja,
    created_origen, cv_path,
    dni, validacion_sindicato, validacion_sindicato_por
  from public.candidates c
  where public.es_laborales();

-- Silla para Laborales: se suma el básico (categoría y puesto de convenio ya venían de positions_public).
create or replace view public.positions_laborales as
  select
    pp.id, pp.pos_sap, pp.yacimiento, pp.jefe_directo, pp.sector, pp.puesto, pp.diagrama,
    pp.turno, pp.encuadre, pp.tipo_cobertura, pp.stage, pp.tiene_ficha, pp.candidato_nombre,
    pp.procedencia, pp.localidad, pp.cand_activos, pp.fecha_inicio, pp.fecha_objetivo,
    pp.categoria, pp.puesto_convenio, pp.fecha_ingreso, pp.updated_at, pp.ingreso_previsto,
    p.candidate_id, p.basico
  from public.positions_public pp
  join public.positions p on p.id = pp.id
  where public.es_laborales();

grant select on public.candidates_laborales to authenticated;
grant select on public.positions_laborales to authenticated;

-- Marcar / desmarcar la validación con el sindicato. Solo Laborales (o RRHH). Nunca anon.
create or replace function public.validar_sindicato(p_candidate uuid, p_fecha date)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_nombre text;
begin
  if not (public.es_laborales() or public.is_staff()) then
    raise exception 'Sin permiso para validar.';
  end if;
  if p_fecha is null then
    v_nombre := null;
  else
    v_nombre := coalesce(
      (select nullif(trim(l.nombre), '') from public.lectores l
         join auth.users u on lower(u.email) = lower(l.email) where u.id = auth.uid()),
      (select nullif(trim(s.nombre), '') from public.staff s
         join auth.users u on lower(u.email) = lower(s.email) where u.id = auth.uid()),
      'Relaciones Laborales');
  end if;
  update public.candidates
     set validacion_sindicato = p_fecha,
         validacion_sindicato_por = v_nombre
   where id = p_candidate;
end
$function$;

revoke all on function public.validar_sindicato(uuid, date) from public;
revoke all on function public.validar_sindicato(uuid, date) from anon;  -- Supabase lo da por defecto; se lo quitamos
grant execute on function public.validar_sindicato(uuid, date) to authenticated;
