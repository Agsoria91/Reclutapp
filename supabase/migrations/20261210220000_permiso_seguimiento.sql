-- Permiso "Seguimiento": lector que además abre el caso de cada persona en solo lectura
-- (etapa, fechas del proceso, turno médico, ingreso y cuántos datos de pre-ingreso faltan).
-- Nunca devuelve DNI, CUIL, teléfono, mail, domicilio, sueldo, CV, evaluaciones ni resultado médico.

alter table public.lectores add column if not exists seguimiento boolean not null default false;

create or replace function public.es_seguimiento()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff()
      or (public.puede_leer() and exists (
            select 1 from auth.users u
              join public.lectores l on l.email = lower(u.email)
             where u.id = auth.uid() and l.seguimiento))
$$;
revoke all on function public.es_seguimiento() from public, anon;
grant execute on function public.es_seguimiento() to authenticated;

create or replace function public.set_seguimiento(p_email text, p_valor boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  update public.lectores set seguimiento = coalesce(p_valor, false)
   where email = lower(trim(p_email));
end $$;
revoke all on function public.set_seguimiento(text, boolean) from public, anon;
grant execute on function public.set_seguimiento(text, boolean) to authenticated;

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
