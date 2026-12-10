-- Caso de Seguimiento: suma la primera asignación a silla hecha en la app (inicio del proceso,
-- igual que en Impacto) para que la línea de tiempo cuente desde la entrevista o la silla.

create or replace function public.caso_seguimiento(p_position uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.es_seguimiento() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  select case when c.id is null then null else jsonb_build_object(
           'stage', c.stage,
           'cv_recibido', c.cv_recibido,
           'en_entrevista', c.en_entrevista,
           'validacion_rrll', c.validacion_rrll,
           'epo', c.epo,
           'clinica', c.clinica,
           'clinica_localidad', c.clinica_localidad,
           'turno_hora', c.turno_hora,
           'aptitud_recibida', c.aptitud_recibida,
           'fecha_ingreso', c.fecha_ingreso,
           'fecha_baja', c.fecha_baja,
           'cancelado', c.cancelado,
           'inicio_silla', (select (min(h.desde) at time zone 'UTC')::date from public.position_history h
                             where h.candidate_id = c.id and coalesce(h.origen, 'app') = 'app'),
           'preingreso_total', 12,
           'preingreso_faltan',
             (nullif(trim(c.dni), '') is null)::int + (nullif(trim(c.cuil), '') is null)::int
           + (c.fecha_nacimiento is null)::int + (nullif(trim(c.telefono), '') is null)::int
           + (nullif(trim(c.mail), '') is null)::int + (nullif(trim(c.domicilio), '') is null)::int
           + (nullif(trim(c.localidad), '') is null)::int + (nullif(trim(c.provincia), '') is null)::int
           + (nullif(trim(c.talle_mameluco), '') is null)::int + (nullif(trim(c.talle_botas), '') is null)::int
           + (nullif(trim(c.talle_campera), '') is null)::int
           + (nullif(trim(c.emergencia_nombre), '') is null or nullif(trim(c.emergencia_telefono), '') is null)::int
         ) end
    into r
    from public.positions p
    left join public.candidates c on c.id = p.candidate_id
   where p.id = p_position;
  return r;
end $$;
revoke all on function public.caso_seguimiento(uuid) from public, anon;
grant execute on function public.caso_seguimiento(uuid) to authenticated;
