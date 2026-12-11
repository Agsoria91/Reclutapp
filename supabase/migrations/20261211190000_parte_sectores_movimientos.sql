-- Parte diario por sector (11/12/2026, maqueta aprobada):
-- 1) El facilitador se asigna a yacimientos y sectores (rama del organigrama); ve solo esa rama.
-- 2) Ve las sillas vacantes de su sector (solo lectura, sin nombres ni sueldos).
-- 3) "Mover personas": cambia cuadrilla, sector o yacimiento desde una fecha, actualiza la Nómina,
--    queda en el historial y, si cambia de sector o yacimiento, avisa a RRHH.

-- Sector comparable entre Nómina y sillas ("PLANTAS" = "Planta", sin tildes ni mayúsculas)
create or replace function public.sector_norm(t text)
 returns text language sql immutable parallel safe set search_path to ''
as $$ select nullif(regexp_replace(public.norm_txt(t), 's$', ''), '') $$;

alter table public.facilitadores add column if not exists sectores text[] not null default '{}';
alter table public.facilitadores drop constraint if exists facilitadores_check;
alter table public.facilitadores add constraint facilitadores_check
  check (cardinality(yacimientos) > 0 or cardinality(cuadrillas) > 0 or cardinality(sectores) > 0);

alter table public.nov_personal add column if not exists sector text;

-- ---------- alcance ----------
create or replace function public.nov_en_mi_alcance(p_personal uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.nov_personal p left join public.nomina n on n.id = p.nomina_id, public.mi_facilitador() f
     where p.id = p_personal and f.email is not null
       and (cardinality(f.cuadrillas) = 0 or public.norm_txt(p.cuadrilla) = any (select public.norm_txt(x) from unnest(f.cuadrillas) x))
       and (cardinality(f.yacimientos) = 0 or public.norm_txt(p.yacimiento) = any (select public.norm_txt(x) from unnest(f.yacimientos) x))
       and (cardinality(f.sectores) = 0 or public.sector_norm(coalesce(p.sector, n.sector)) = any (select public.sector_norm(x) from unnest(f.sectores) x)))
$$;

-- ---------- movimientos ----------
create table if not exists public.nov_movimientos (
  id uuid primary key default gen_random_uuid(),
  nomina_id uuid references public.nomina(id) on delete set null,
  nro_pers text,
  nombre text not null,
  desde date not null,
  de_yacimiento text, de_sector text, de_cuadrilla text, de_diagrama text,
  a_yacimiento text, a_sector text, a_cuadrilla text, a_diagrama text,
  motivo text,
  avisar boolean not null default false,   -- cambió de sector o yacimiento: RRHH lo ve en la campanita
  autor_email text, autor_nombre text,
  created_at timestamptz not null default now(),
  visto_at timestamptz, visto_by uuid
);
create index if not exists nov_movimientos_pend_idx on public.nov_movimientos (created_at) where avisar and visto_at is null;
alter table public.nov_movimientos enable row level security;
drop policy if exists nov_movimientos_staff on public.nov_movimientos;
create policy nov_movimientos_staff on public.nov_movimientos for all using (public.is_staff()) with check (public.is_staff());
revoke all on public.nov_movimientos from anon;

create or replace function public.mover_personal(p_personal uuid[], p_desde date, p_yacimiento text, p_sector text, p_cuadrilla text, p_diagrama text, p_motivo text)
 returns integer language plpgsql security definer set search_path to ''
as $$
declare r record; f public.facilitadores; v_n integer := 0; v_yac text; v_sec text; v_cua text; v_dia text; v_avisar boolean;
begin
  if not public.is_staff() then
    f := public.mi_facilitador();
    if f.email is null then raise exception 'Solo facilitadores o RRHH'; end if;
  end if;
  if p_desde is null then raise exception 'Falta la fecha desde la que rige el movimiento'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Falta el motivo del movimiento'; end if;
  for r in select p.*, n.sector as n_sector, n.yacimiento as n_yac from public.nov_personal p left join public.nomina n on n.id = p.nomina_id
            where p.id = any (p_personal) loop
    if not (public.is_staff() or public.nov_en_mi_alcance(r.id)) then raise exception 'Hay personas fuera de tu alcance'; end if;
    if exists (select 1 from public.nov_periodos where periodo = r.periodo and estado = 'cerrado') then raise exception 'El período está cerrado'; end if;
    v_yac := coalesce(nullif(trim(p_yacimiento), ''), r.yacimiento);
    v_sec := coalesce(nullif(trim(p_sector), ''), r.sector, r.n_sector);
    v_cua := coalesce(nullif(trim(p_cuadrilla), ''), r.cuadrilla);
    v_dia := coalesce(nullif(trim(p_diagrama), ''), r.diagrama);
    v_avisar := public.norm_txt(v_yac) is distinct from public.norm_txt(r.yacimiento)
             or public.sector_norm(v_sec) is distinct from public.sector_norm(coalesce(r.sector, r.n_sector));
    -- el período del movimiento y los siguientes ya abiertos
    update public.nov_personal set yacimiento = v_yac, sector = v_sec, cuadrilla = v_cua, diagrama = v_dia
     where nro_pers = r.nro_pers and periodo >= date_trunc('month', p_desde)::date;
    if r.nomina_id is not null and v_avisar then
      update public.nomina set yacimiento = v_yac, sector = v_sec where id = r.nomina_id;
    end if;
    insert into public.nov_movimientos (nomina_id, nro_pers, nombre, desde, de_yacimiento, de_sector, de_cuadrilla, de_diagrama,
      a_yacimiento, a_sector, a_cuadrilla, a_diagrama, motivo, avisar, autor_email, autor_nombre)
    values (r.nomina_id, r.nro_pers, r.nombre, p_desde, r.yacimiento, coalesce(r.sector, r.n_sector), r.cuadrilla, r.diagrama,
      v_yac, v_sec, v_cua, v_dia, trim(p_motivo), v_avisar, coalesce(f.email, (select email from auth.users where id = auth.uid())), coalesce(f.nombre, 'RRHH'));
    insert into public.nov_historial (nro_pers, nomina_id, nombre, periodo, fecha, tipo, detalle, origen)
    values (r.nro_pers, r.nomina_id, r.nombre, date_trunc('month', p_desde)::date, p_desde, 'Movimiento',
      concat_ws(' → ', concat_ws(' › ', r.yacimiento, coalesce(r.sector, r.n_sector), r.cuadrilla), concat_ws(' › ', v_yac, v_sec, v_cua))
        || coalesce(' · ' || v_dia, '') || ' · ' || trim(p_motivo), 'app');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- RRHH da por visto un movimiento informado
create or replace function public.movimiento_visto(p_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_staff() then raise exception 'Solo RRHH'; end if;
  update public.nov_movimientos set visto_at = now(), visto_by = auth.uid() where id = p_id and visto_at is null;
end $$;

-- ---------- parte del facilitador (suma sector, último movimiento y sus datos de alcance) ----------
create or replace function public.mi_parte(p_periodo date)
 returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object(
    'periodo', p_periodo,
    'estado', (select estado from public.nov_periodos where periodo = p_periodo),
    'enviados', coalesce((select jsonb_agg(quincena) from public.nov_envios where periodo = p_periodo and email = (public.mi_facilitador()).email), '[]'),
    'alcance', (select jsonb_build_object('yacimientos', f.yacimientos, 'sectores', f.sectores, 'cuadrillas', f.cuadrillas) from public.mi_facilitador() f),
    'personal', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'yacimiento', p.yacimiento, 'sector', coalesce(p.sector, n.sector), 'cuadrilla', p.cuadrilla, 'diagrama', p.diagrama, 'turno', p.turno,
        'ingresante', p.ingresante, 'fecha_ingreso', n.fecha_ingreso,
        'movido', (select jsonb_build_object('desde', m.desde, 'de', concat_ws(' › ', m.de_yacimiento, m.de_sector, m.de_cuadrilla))
                     from public.nov_movimientos m where m.nro_pers = p.nro_pers and m.desde >= p_periodo - 31 order by m.created_at desc limit 1),
        'dias', coalesce((select jsonb_agg(jsonb_build_object('fecha', d.fecha, 'codigo', d.codigo, 'ing', d.ing, 'egr', d.egr, 'ing2', d.ing2, 'egr2', d.egr2,
            'h_dia', d.h_dia, 'h50', d.h50, 'h100', d.h100, 'noc', d.noc, 'noc50', d.noc50, 'noc100', d.noc100, 'vianda', d.vianda, 'viaje', d.viaje,
            'pasiva', d.pasiva, 'ft_pago', d.ft_pago, 'observacion', d.observacion) order by d.fecha) from public.nov_dias d where d.personal_id = p.id), '[]'))
        order by p.cuadrilla, p.nombre)
      from public.nov_personal p left join public.nomina n on n.id = p.nomina_id
     where p.periodo = p_periodo and public.nov_en_mi_alcance(p.id)), '[]'))
  where public.es_facilitador()
$$;

-- Sillas sin cubrir de su rama (solo lectura: puesto, etapa y fechas; sin nombres, POS ni sueldos)
create or replace function public.mis_vacantes()
 returns table (id uuid, puesto text, yacimiento text, sector text, diagrama text, turno text, etapa text, orden integer, fecha_objetivo date, fecha_ingreso date)
 language sql stable security definer set search_path to ''
as $$
  select s.id, s.puesto, s.yacimiento, s.sector, s.diagrama, s.turno, st.label, st.orden, s.fecha_objetivo,
         case when s.stage = 'proximo_ingreso' then s.fecha_ingreso end
    from public.positions s left join public.stages st on st.code = s.stage, public.mi_facilitador() f
   where f.email is not null and s.stage not in ('ingresado', 'cancelado')
     and (cardinality(f.yacimientos) = 0 or public.norm_txt(s.yacimiento) = any (select public.norm_txt(x) from unnest(f.yacimientos) x))
     and (cardinality(f.sectores) = 0 or public.sector_norm(s.sector) = any (select public.sector_norm(x) from unnest(f.sectores) x))
   order by s.fecha_objetivo nulls last, s.puesto
$$;

-- Sectores disponibles para asignar a un facilitador (Nómina + sillas), por yacimiento
create or replace function public.sectores_organigrama()
 returns table (yacimiento text, sector text, personas integer, sillas integer)
 language sql stable security definer set search_path to ''
as $$
  with x as (
    select n.yacimiento, n.sector, 1 as p, 0 as s from public.nomina n where coalesce(n.estado, 'activo') <> 'baja' and n.sector is not null and n.yacimiento is not null
    union all select s.yacimiento, s.sector, 0, 1 from public.positions s where s.sector is not null and s.yacimiento is not null)
  select min(yacimiento), min(sector), sum(p)::integer, sum(s)::integer from x
   where public.is_staff() group by public.norm_txt(yacimiento), public.sector_norm(sector) order by 1, 2
$$;

-- Alta / edición con sectores
drop function if exists public.facilitador_upsert(text, text, text, text[], text[], boolean);
create or replace function public.facilitador_upsert(p_email text, p_nombre text, p_password text, p_yacimientos text[], p_cuadrillas text[], p_ver_historial boolean default false, p_sectores text[] default '{}')
 returns text language plpgsql security definer set search_path to ''
as $$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not public.es_correo_corporativo(v_email) then
    raise exception 'Solo se permiten correos @efis.com, @efis.com.ar, @tecpetrol.com o @tecpetrol.com.ar';
  end if;
  if cardinality(coalesce(p_yacimientos, '{}')) = 0 and cardinality(coalesce(p_cuadrillas, '{}')) = 0 and cardinality(coalesce(p_sectores, '{}')) = 0 then
    raise exception 'Elegí al menos un yacimiento, un sector o una cuadrilla para el facilitador.';
  end if;
  if p_password is not null then
    if length(p_password) < 10 then raise exception 'La contraseña temporal debe tener al menos 10 caracteres'; end if;
    select id into v_id from auth.users where lower(email) = v_email;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
        extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', p_nombre), now(), now(),
        '', '', '', '', '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
      values (gen_random_uuid(), v_id, v_id::text,
        jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now());
    else
      update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
             email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
       where id = v_id;
    end if;
  end if;
  insert into public.facilitadores (email, nombre, yacimientos, cuadrillas, sectores, ver_historial)
  values (v_email, nullif(trim(p_nombre), ''), coalesce(p_yacimientos, '{}'), coalesce(p_cuadrillas, '{}'), coalesce(p_sectores, '{}'), coalesce(p_ver_historial, false))
  on conflict (email) do update set nombre = coalesce(excluded.nombre, public.facilitadores.nombre),
    yacimientos = excluded.yacimientos, cuadrillas = excluded.cuadrillas, sectores = excluded.sectores, ver_historial = excluded.ver_historial;
  return v_email;
end $$;

-- abrir_periodo copia también el sector
create or replace function public.abrir_periodo(p_periodo date)
 returns integer language plpgsql security definer set search_path to ''
as $$
declare v_ant date; v_n integer;
begin
  if not public.is_staff() then raise exception 'Solo RRHH'; end if;
  insert into public.nov_periodos (periodo) values (p_periodo) on conflict do nothing;
  select max(x.periodo) into v_ant from public.nov_personal x where x.periodo < p_periodo;
  if v_ant is null then return 0; end if;
  insert into public.nov_personal (periodo, nro_pers, nomina_id, dni, nombre, yacimiento, sector, cuadrilla, diagrama, turno, facilitador, localidad)
  select p_periodo, p.nro_pers, p.nomina_id, p.dni, p.nombre, p.yacimiento, p.sector, p.cuadrilla, p.diagrama, p.turno, p.facilitador, p.localidad
    from public.nov_personal p left join public.nomina n on n.id = p.nomina_id
   where p.periodo = v_ant and coalesce(n.estado, 'activo') = 'activo'
  on conflict (periodo, nro_pers) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.sector_norm(text), public.mover_personal(uuid[], date, text, text, text, text, text), public.movimiento_visto(uuid),
  public.mis_vacantes(), public.sectores_organigrama(), public.facilitador_upsert(text, text, text, text[], text[], boolean, text[]),
  public.mi_parte(date), public.nov_en_mi_alcance(uuid), public.abrir_periodo(date) from public, anon;
grant execute on function public.sector_norm(text), public.mover_personal(uuid[], date, text, text, text, text, text), public.movimiento_visto(uuid),
  public.mis_vacantes(), public.sectores_organigrama(), public.facilitador_upsert(text, text, text, text[], text[], boolean, text[]),
  public.mi_parte(date), public.abrir_periodo(date) to authenticated;
