-- Novedades (parte diario) y liquidación estimada.
--  * Rol Facilitador: carga el parte de SUS cuadrillas. Solo accede por funciones que recortan
--    a su alcance; nunca ve DNI, teléfono, mail, categoría ni importes.
--  * Permiso Liquidador (dentro de RRHH): parámetros del simulador y liquidación estimada.
--  * RRHH ve y edita todo; el personal se cruza con la Nómina por número de personal.

-- ---------- permiso liquidador ----------
alter table public.staff add column if not exists liquidador boolean not null default false;

create or replace function public.is_liquidador()
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from auth.users u join public.staff s on s.email = lower(u.email)
                  where u.id = auth.uid() and u.email_confirmed_at is not null and s.liquidador)
$$;

-- ---------- rol facilitador ----------
create table if not exists public.facilitadores (
  email text primary key,
  nombre text,
  yacimientos text[] not null default '{}',   -- vacío = todos los yacimientos de sus cuadrillas
  cuadrillas text[] not null default '{}',    -- vacío = todas las cuadrillas de sus yacimientos
  ver_historial boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (cardinality(yacimientos) > 0 or cardinality(cuadrillas) > 0)
);
alter table public.facilitadores enable row level security;
drop policy if exists facilitadores_staff on public.facilitadores;
create policy facilitadores_staff on public.facilitadores for all using (public.is_staff()) with check (public.is_staff());

create or replace function public.mi_facilitador()
 returns public.facilitadores language sql stable security definer set search_path to ''
as $$
  select f.* from auth.users u join public.facilitadores f on f.email = lower(u.email)
   where u.id = auth.uid() and u.email_confirmed_at is not null and public.es_correo_corporativo(u.email)
$$;
create or replace function public.es_facilitador()
 returns boolean language sql stable security definer set search_path to ''
as $$ select (public.mi_facilitador()).email is not null $$;

-- ---------- períodos ----------
create table if not exists public.nov_periodos (
  periodo date primary key check (extract(day from periodo) = 1),
  estado text not null default 'abierto' check (estado in ('abierto', 'cerrado')),
  archivo text,
  importado_at timestamptz,
  cerrado_at timestamptz,
  cerrado_por uuid
);

-- ---------- personal de cada período ----------
create table if not exists public.nov_personal (
  id uuid primary key default gen_random_uuid(),
  periodo date not null references public.nov_periodos(periodo) on delete cascade,
  nro_pers text not null,
  nomina_id uuid references public.nomina(id) on delete set null,
  dni text,
  nombre text not null,
  yacimiento text,
  cuadrilla text,
  diagrama text,
  turno text check (turno in ('A', 'B', 'S', 'Y')),
  facilitador text,
  localidad text,
  observacion text,
  ingresante boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (periodo, nro_pers)
);
create index if not exists nov_personal_nomina_idx on public.nov_personal (nomina_id);

-- ---------- días ----------
create table if not exists public.nov_dias (
  personal_id uuid not null references public.nov_personal(id) on delete cascade,
  fecha date not null,
  codigo text,
  ing numeric, egr numeric, ing2 numeric, egr2 numeric,          -- horas decimales (20 = 20:00, 7.5 = 07:30)
  h_dia numeric, h50 numeric, h100 numeric, noc numeric, noc50 numeric, noc100 numeric,
  fer numeric, fer_noc numeric, pasiva numeric, viaje numeric,
  vianda numeric, vianda_extra numeric, desayuno numeric, mayor_funcion numeric,
  desarraigo20 numeric, desarraigo10 numeric, aus_ca numeric, aus_sa numeric,
  enfermedad numeric, vacaciones numeric, art8 numeric, manejo50 numeric, manejo100 numeric,
  ft_pago text check (ft_pago in ('50', '100')),
  observacion text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (personal_id, fecha)
);

-- ---------- envíos de quincena del facilitador ----------
create table if not exists public.nov_envios (
  periodo date not null references public.nov_periodos(periodo) on delete cascade,
  email text not null,
  quincena smallint not null check (quincena in (1, 2)),
  enviado_at timestamptz not null default now(),
  primary key (periodo, email, quincena)
);

-- ---------- historial por persona (vacaciones, mayor función, guardias, manejo, reclamos, sanciones) ----------
create table if not exists public.nov_historial (
  id uuid primary key default gen_random_uuid(),
  nro_pers text,
  nomina_id uuid references public.nomina(id) on delete set null,
  nombre text,
  periodo date,
  fecha date,
  tipo text not null,
  detalle text,
  origen text,
  created_at timestamptz not null default now()
);
create index if not exists nov_historial_pers_idx on public.nov_historial (nro_pers);

-- ---------- parámetros del simulador (montos: solo liquidador; no van al repositorio) ----------
create table if not exists public.liq_parametros (
  vigencia date primary key,
  basicos jsonb not null default '{}',      -- { "A": 497191.11, ..., "IV": ... }
  adicionales jsonb not null default '{}',  -- antig, viaje, vianda, vianda_extra, desayuno, paz, yac, disp, gp, lavado, torre, nr1, nr2
  updated_at timestamptz not null default now()
);

-- ---------- seguridad ----------
alter table public.nov_periodos enable row level security;
alter table public.nov_personal enable row level security;
alter table public.nov_dias enable row level security;
alter table public.nov_envios enable row level security;
alter table public.nov_historial enable row level security;
alter table public.liq_parametros enable row level security;
do $$ declare t text; begin
  foreach t in array array['nov_periodos', 'nov_personal', 'nov_dias', 'nov_envios', 'nov_historial'] loop
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for all using (public.is_staff()) with check (public.is_staff())', t || '_staff', t);
  end loop;
end $$;
drop policy if exists liq_parametros_liq on public.liq_parametros;
create policy liq_parametros_liq on public.liq_parametros for all using (public.is_liquidador()) with check (public.is_liquidador());

create or replace function public.tg_nov_touch()
 returns trigger language plpgsql set search_path to ''
as $$ begin new.updated_at := now(); new.updated_by := coalesce(auth.uid(), new.updated_by); return new; end $$;
drop trigger if exists nov_personal_touch on public.nov_personal;
create trigger nov_personal_touch before insert or update on public.nov_personal for each row execute function public.tg_nov_touch();
drop trigger if exists nov_dias_touch on public.nov_dias;
create trigger nov_dias_touch before insert or update on public.nov_dias for each row execute function public.tg_nov_touch();

-- ---------- alcance del facilitador ----------
create or replace function public.nov_en_mi_alcance(p_personal uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.nov_personal p, public.mi_facilitador() f
     where p.id = p_personal and f.email is not null
       and (cardinality(f.cuadrillas) = 0 or public.norm_txt(p.cuadrilla) = any (select public.norm_txt(x) from unnest(f.cuadrillas) x))
       and (cardinality(f.yacimientos) = 0 or public.norm_txt(p.yacimiento) = any (select public.norm_txt(x) from unnest(f.yacimientos) x)))
$$;

-- Parte del período para el facilitador: personal de su alcance y sus días (sin DNI ni importes)
create or replace function public.mi_parte(p_periodo date)
 returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object(
    'periodo', p_periodo,
    'estado', (select estado from public.nov_periodos where periodo = p_periodo),
    'enviados', coalesce((select jsonb_agg(quincena) from public.nov_envios where periodo = p_periodo and email = (public.mi_facilitador()).email), '[]'),
    'personal', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'yacimiento', p.yacimiento, 'cuadrilla', p.cuadrilla, 'diagrama', p.diagrama, 'turno', p.turno,
        'ingresante', p.ingresante, 'fecha_ingreso', n.fecha_ingreso,
        'dias', coalesce((select jsonb_agg(jsonb_build_object('fecha', d.fecha, 'codigo', d.codigo, 'ing', d.ing, 'egr', d.egr, 'ing2', d.ing2, 'egr2', d.egr2,
            'h_dia', d.h_dia, 'h50', d.h50, 'h100', d.h100, 'noc', d.noc, 'noc50', d.noc50, 'noc100', d.noc100, 'vianda', d.vianda, 'viaje', d.viaje,
            'pasiva', d.pasiva, 'ft_pago', d.ft_pago, 'observacion', d.observacion) order by d.fecha) from public.nov_dias d where d.personal_id = p.id), '[]'))
        order by p.cuadrilla, p.nombre)
      from public.nov_personal p left join public.nomina n on n.id = p.nomina_id
     where p.periodo = p_periodo and public.nov_en_mi_alcance(p.id)), '[]'))
  where public.es_facilitador()
$$;

-- Guardar un día (solo campos de carga; nunca en un período cerrado ni fuera de su alcance)
create or replace function public.guardar_dia(p_personal uuid, p_fecha date, p jsonb)
 returns void language plpgsql security definer set search_path to ''
as $$
declare v_per date;
begin
  if not (public.is_staff() or public.nov_en_mi_alcance(p_personal)) then raise exception 'Fuera de tu alcance'; end if;
  select periodo into v_per from public.nov_personal where id = p_personal;
  if date_trunc('month', p_fecha)::date <> v_per then raise exception 'La fecha no corresponde al período'; end if;
  if exists (select 1 from public.nov_periodos where periodo = v_per and estado = 'cerrado') then raise exception 'El período está cerrado'; end if;
  insert into public.nov_dias as d (personal_id, fecha, codigo, ing, egr, ing2, egr2, h_dia, h50, h100, noc, noc50, noc100, vianda, viaje, ft_pago, observacion)
  values (p_personal, p_fecha, nullif(p->>'codigo', ''), (p->>'ing')::numeric, (p->>'egr')::numeric, (p->>'ing2')::numeric, (p->>'egr2')::numeric,
          (p->>'h_dia')::numeric, (p->>'h50')::numeric, (p->>'h100')::numeric, (p->>'noc')::numeric, (p->>'noc50')::numeric, (p->>'noc100')::numeric,
          (p->>'vianda')::numeric, (p->>'viaje')::numeric, nullif(p->>'ft_pago', ''), nullif(p->>'observacion', ''))
  on conflict (personal_id, fecha) do update set codigo = excluded.codigo, ing = excluded.ing, egr = excluded.egr, ing2 = excluded.ing2, egr2 = excluded.egr2,
    h_dia = excluded.h_dia, h50 = excluded.h50, h100 = excluded.h100, noc = excluded.noc, noc50 = excluded.noc50, noc100 = excluded.noc100,
    vianda = excluded.vianda, viaje = excluded.viaje, ft_pago = excluded.ft_pago, observacion = excluded.observacion;
end $$;

create or replace function public.enviar_quincena(p_periodo date, p_quincena smallint)
 returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not public.es_facilitador() then raise exception 'Solo facilitadores'; end if;
  insert into public.nov_envios (periodo, email, quincena) values (p_periodo, (public.mi_facilitador()).email, p_quincena)
  on conflict (periodo, email, quincena) do update set enviado_at = now();
end $$;

-- Ingresantes de su alcance sin cuadrilla asignada en el período (solo nombre, puesto y fecha)
create or replace function public.mis_ingresantes(p_periodo date)
 returns table (nomina_id uuid, nombre text, puesto text, yacimiento text, sector text, fecha_ingreso date)
 language sql stable security definer set search_path to ''
as $$
  select n.id, n.nombre, coalesce(n.puesto, n.funcion), n.yacimiento, n.sector, n.fecha_ingreso
    from public.nomina n, public.mi_facilitador() f
   where f.email is not null and coalesce(n.estado, 'activo') = 'activo'
     and n.fecha_ingreso between p_periodo - 45 and (p_periodo + interval '1 month')::date
     and (cardinality(f.yacimientos) = 0 or public.norm_txt(n.yacimiento) = any (select public.norm_txt(x) from unnest(f.yacimientos) x))
     and not exists (select 1 from public.nov_personal p where p.periodo = p_periodo and (p.nomina_id = n.id or p.nro_pers = n.nro_pers))
   order by n.fecha_ingreso
$$;

create or replace function public.asignar_ingresante(p_periodo date, p_nomina uuid, p_cuadrilla text, p_diagrama text, p_turno text)
 returns uuid language plpgsql security definer set search_path to ''
as $$
declare f public.facilitadores; n public.nomina; v_id uuid;
begin
  if public.is_staff() then f := null; else
    f := public.mi_facilitador();
    if f.email is null then raise exception 'Solo facilitadores o RRHH'; end if;
    if cardinality(f.cuadrillas) > 0 and not public.norm_txt(p_cuadrilla) = any (select public.norm_txt(x) from unnest(f.cuadrillas) x) then raise exception 'Cuadrilla fuera de tu alcance'; end if;
  end if;
  select * into n from public.nomina where id = p_nomina;
  if n.id is null then raise exception 'Persona inexistente'; end if;
  if f.email is not null and cardinality(f.yacimientos) > 0 and not public.norm_txt(n.yacimiento) = any (select public.norm_txt(x) from unnest(f.yacimientos) x) then raise exception 'Fuera de tu alcance'; end if;
  insert into public.nov_periodos (periodo) values (p_periodo) on conflict do nothing;
  insert into public.nov_personal (periodo, nro_pers, nomina_id, dni, nombre, yacimiento, cuadrilla, diagrama, turno, facilitador, localidad, ingresante)
  values (p_periodo, coalesce(n.nro_pers, n.id::text), n.id, n.dni, n.nombre, n.yacimiento, p_cuadrilla, p_diagrama, nullif(p_turno, ''), coalesce(f.nombre, f.email), n.localidad, true)
  on conflict (periodo, nro_pers) do update set cuadrilla = excluded.cuadrilla, diagrama = excluded.diagrama, turno = excluded.turno
  returning id into v_id;
  return v_id;
end $$;

-- Abrir un período nuevo copiando el personal (cuadrilla, diagrama, turno) del anterior. Solo RRHH.
create or replace function public.abrir_periodo(p_periodo date)
 returns integer language plpgsql security definer set search_path to ''
as $$
declare v_ant date; v_n integer;
begin
  if not public.is_staff() then raise exception 'Solo RRHH'; end if;
  insert into public.nov_periodos (periodo) values (p_periodo) on conflict do nothing;
  select max(x.periodo) into v_ant from public.nov_personal x where x.periodo < p_periodo;
  if v_ant is null then return 0; end if;
  insert into public.nov_personal (periodo, nro_pers, nomina_id, dni, nombre, yacimiento, cuadrilla, diagrama, turno, facilitador, localidad)
  select p_periodo, p.nro_pers, p.nomina_id, p.dni, p.nombre, p.yacimiento, p.cuadrilla, p.diagrama, p.turno, p.facilitador, p.localidad
    from public.nov_personal p left join public.nomina n on n.id = p.nomina_id
   where p.periodo = v_ant and coalesce(n.estado, 'activo') = 'activo'
  on conflict (periodo, nro_pers) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.mi_parte(date), public.guardar_dia(uuid, date, jsonb), public.enviar_quincena(date, smallint),
  public.mis_ingresantes(date), public.asignar_ingresante(date, uuid, text, text, text), public.abrir_periodo(date) from public, anon;
grant execute on function public.mi_parte(date), public.guardar_dia(uuid, date, jsonb), public.enviar_quincena(date, smallint),
  public.mis_ingresantes(date), public.asignar_ingresante(date, uuid, text, text, text), public.abrir_periodo(date),
  public.es_facilitador(), public.is_liquidador() to authenticated;

-- Dar o quitar el permiso Liquidador: solo otro liquidador (el primero se asigna desde la base).
create or replace function public.set_liquidador(p_email text, p_valor boolean)
 returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_liquidador() then raise exception 'Solo un liquidador puede dar o quitar este permiso'; end if;
  update public.staff set liquidador = p_valor where email = lower(p_email);
end $$;
revoke all on function public.set_liquidador(text, boolean) from public, anon;
grant execute on function public.set_liquidador(text, boolean) to authenticated;

-- Alta / edición / baja de facilitadores desde Usuarios (como entrevistadores)
create or replace function public.facilitador_upsert(p_email text, p_nombre text, p_password text, p_yacimientos text[], p_cuadrillas text[], p_ver_historial boolean default false)
 returns text language plpgsql security definer set search_path to ''
as $$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not public.es_correo_corporativo(v_email) then
    raise exception 'Solo se permiten correos @efis.com, @efis.com.ar, @tecpetrol.com o @tecpetrol.com.ar';
  end if;
  if cardinality(coalesce(p_yacimientos, '{}')) = 0 and cardinality(coalesce(p_cuadrillas, '{}')) = 0 then
    raise exception 'Elegí al menos un yacimiento o una cuadrilla para el facilitador.';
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
  insert into public.facilitadores (email, nombre, yacimientos, cuadrillas, ver_historial)
  values (v_email, nullif(trim(p_nombre), ''), coalesce(p_yacimientos, '{}'), coalesce(p_cuadrillas, '{}'), coalesce(p_ver_historial, false))
  on conflict (email) do update set nombre = coalesce(excluded.nombre, public.facilitadores.nombre),
    yacimientos = excluded.yacimientos, cuadrillas = excluded.cuadrillas, ver_historial = excluded.ver_historial;
  return v_email;
end $$;

create or replace function public.facilitador_remove(p_email text)
 returns void language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  delete from public.facilitadores where email = lower(trim(p_email));
end $$;
revoke all on function public.facilitador_upsert(text, text, text, text[], text[], boolean), public.facilitador_remove(text) from public, anon;
grant execute on function public.facilitador_upsert(text, text, text, text[], text[], boolean), public.facilitador_remove(text) to authenticated;
