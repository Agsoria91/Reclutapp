-- Permiso Laborales (Relaciones Laborales): lector que hace reportes de avances de candidatos.
-- Ve el lado de reclutamiento en SOLO LECTURA: nombre y proceso de cada candidato, sus
-- entrevistas/evaluaciones y los motivos de caída. NO ve datos personales (DNI, teléfono,
-- mail), ni sueldos (ni la remuneración pretendida de la entrevista), ni la nómina, ni
-- observaciones ni resultados médicos. Es un rol propio, no incluye Seguimiento/Dotación/OT.

alter table public.lectores add column if not exists laborales boolean not null default false;

create or replace function public.es_laborales() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.puede_leer() and not public.is_staff() and exists (
    select 1 from auth.users u join public.lectores l on l.email = lower(u.email)
     where u.id = auth.uid() and l.laborales)
$$;
revoke all on function public.es_laborales() from public, anon;
grant execute on function public.es_laborales() to authenticated;

create or replace function public.set_laborales(p_email text, p_valor boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  update public.lectores set laborales = coalesce(p_valor, false) where email = lower(trim(p_email));
end $$;
revoke all on function public.set_laborales(text, boolean) from public, anon;
grant execute on function public.set_laborales(text, boolean) to authenticated;

-- Candidatos para Laborales: lista blanca de columnas (nombre + proceso). NO viajan DNI,
-- teléfono, mail, domicilio, talles, contacto de emergencia, CV, vínculo interno,
-- resultado/observaciones médicas ni comentarios internos. Lista blanca (no "todas menos")
-- a propósito: si mañana se agrega una columna sensible, no se filtra sola.
drop view if exists public.candidates_laborales;
create view public.candidates_laborales with (security_barrier) as
  select c.id, c.nombre, c.area, c.servicio, c.subsector, c.posicion, c.procedencia,
         c.localidad, c.provincia, c.stage, c.cv_recibido, c.en_entrevista, c.entrevista_ok,
         c.validacion_rrll, c.ok_rrll, c.epo, c.aptitud_recibida, c.listo_ingreso,
         c.fecha_ingreso, c.fecha_baja, c.cancelado, c.motivos_baja, c.created_origen
    from public.candidates c
   where public.es_laborales();
revoke all on public.candidates_laborales from public, anon;
grant select on public.candidates_laborales to authenticated;

-- Evaluaciones para Laborales: todas las columnas menos la remuneración pretendida.
do $$
declare cols text;
begin
  select string_agg(format('e.%I', column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'evaluaciones' and column_name <> 'remuneracion_pretendida';
  execute 'drop view if exists public.evaluaciones_laborales';
  execute 'create view public.evaluaciones_laborales with (security_barrier) as select ' || cols
       || ' from public.evaluaciones e where public.es_laborales()';
end $$;
revoke all on public.evaluaciones_laborales from public, anon;
grant select on public.evaluaciones_laborales to authenticated;

-- Sillas para Laborales: las mismas columnas que ven los lectores (positions_public, sin
-- sueldo) + candidate_id, para poder mostrar en qué silla está cada candidato.
drop view if exists public.positions_laborales;
create view public.positions_laborales with (security_barrier) as
  select pp.*, p.candidate_id
    from public.positions_public pp
    join public.positions p on p.id = pp.id
   where public.es_laborales();
revoke all on public.positions_laborales from public, anon;
grant select on public.positions_laborales to authenticated;

-- Motivos de caída / historial de sillas: solo lectura (no tiene datos personales).
drop policy if exists position_history_laborales on public.position_history;
create policy position_history_laborales on public.position_history for select to authenticated
  using (public.es_laborales());

-- Registro de uso: sumar el rol 'laborales'.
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
    when public.es_laborales() then 'laborales'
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
