-- Permiso "Dotación": lector que además ve la Nómina y la Evolución de la dotación
-- con nombres, movimientos e historial por persona, en solo lectura.
-- Nunca recibe DNI, CUIL, teléfono, mail, domicilio, básico, contactos de emergencia,
-- talles, notas ni motivo de baja. La persona se identifica con una clave
-- (hash del DNI con una sal secreta que solo lee la base), para cruzar meses sin exponer el DNI.

alter table public.lectores add column if not exists dotacion boolean not null default false;

-- Sal secreta: tabla sin permisos para nadie de la API (la leen solo las vistas, como dueño).
create table if not exists public.dotacion_sal (id int primary key default 1 check (id = 1), sal text not null);
alter table public.dotacion_sal enable row level security;
revoke all on public.dotacion_sal from public, anon, authenticated;
insert into public.dotacion_sal (sal) select md5(gen_random_uuid()::text || clock_timestamp()::text)
where not exists (select 1 from public.dotacion_sal);

create or replace function public.es_dotacion()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff()
      or (public.puede_leer() and exists (
            select 1 from auth.users u
              join public.lectores l on l.email = lower(u.email)
             where u.id = auth.uid() and l.dotacion))
$$;
revoke all on function public.es_dotacion() from public, anon;
grant execute on function public.es_dotacion() to authenticated;

create or replace function public.set_dotacion(p_email text, p_valor boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  update public.lectores set dotacion = coalesce(p_valor, false)
   where email = lower(trim(p_email));
end $$;
revoke all on function public.set_dotacion(text, boolean) from public, anon;
grant execute on function public.set_dotacion(text, boolean) to authenticated;

-- Nómina de la app para lectores con permiso Dotación (sin datos personales).
create or replace view public.nomina_dotacion with (security_barrier) as
select n.id, n.nombre, n.nro_pers, n.ceco, n.pos, n.puesto, n.yacimiento, n.sector, n.encuadre, n.categoria,
       n.funcion, n.titling, n.diagrama, n.jefe, n.fecha_ingreso, n.f_reconocida, n.fin_pf, n.estado, n.fecha_baja,
       n.sexo, n.localidad, n.provincia, n.procedencia, n.tipo_cobertura, n.origen, n.position_id, n.candidate_id,
       case when n.fecha_nacimiento is not null then extract(year from age(n.fecha_nacimiento))::int end as edad,
       case when nullif(regexp_replace(coalesce(n.dni, ''), '\D', '', 'g'), '') is not null
            then md5((select s.sal from public.dotacion_sal s) || regexp_replace(n.dni, '\D', '', 'g')) end as clave
  from public.nomina n
 where public.es_dotacion();

-- Nóminas mensuales de SAP para lectores con permiso Dotación (sin DNI ni Nº de personal).
create or replace view public.nomina_mensual_dotacion with (security_barrier) as
select m.id, m.mes, m.posicion, m.posicion_desc, m.funcion, m.ceco, m.gerencia, m.operacion, m.agrupacion,
       m.wc_bc, m.aprobada, m.relevo, m.ocupada, m.nombre,
       case when m.dni is not null then md5((select s.sal from public.dotacion_sal s) || m.dni) end as clave
  from public.nomina_mensual m
 where public.es_dotacion();

revoke all on public.nomina_dotacion, public.nomina_mensual_dotacion from public, anon;
grant select on public.nomina_dotacion, public.nomina_mensual_dotacion to authenticated;

-- Resumen: ahora por mes, CECO, yacimiento (operación) y gerencia, para poder filtrar.
create or replace function public.dotacion_resumen()
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (
    select distinct on (mes, dni) mes, dni, ceco, operacion, gerencia from public.nomina_mensual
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
    select mes, ceco, operacion, gerencia, count(*) posiciones, count(*) filter (where aprobada) aprobadas
      from public.nomina_mensual group by mes, ceco, operacion, gerencia),
  per as (select mes, ceco, operacion, gerencia, count(*) personas from p group by mes, ceco, operacion, gerencia)
  select case when public.puede_leer() then jsonb_build_object(
    'cecos', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from (
      select coalesce(a.mes, b.mes) mes, coalesce(a.ceco, b.ceco) ceco, coalesce(a.operacion, b.operacion) operacion,
             coalesce(a.gerencia, b.gerencia) gerencia, coalesce(a.posiciones, 0) posiciones, coalesce(a.aprobadas, 0) aprobadas,
             coalesce(b.personas, 0) personas
        from pos a full join per b on b.mes = a.mes and b.ceco is not distinct from a.ceco
         and b.operacion is not distinct from a.operacion and b.gerencia is not distinct from a.gerencia) x),
    'pedido', (select coalesce(jsonb_agg(x order by x.mes, x.ceco), '[]'::jsonb) from (
      select mes, ceco, division, sum(cantidad) cantidad from public.dotacion_requerida group by mes, ceco, division) x),
    'movimientos', (select coalesce(jsonb_agg(jsonb_build_object('mes', mes,
        'ingresos', case when hay_anterior then ingresos end, 'bajas', case when hay_anterior then bajas end,
        'rotaciones', case when hay_anterior then rotaciones end) order by mes), '[]'::jsonb) from mv)
  ) end
$$;
revoke execute on function public.dotacion_resumen() from public, anon;
grant execute on function public.dotacion_resumen() to authenticated;
