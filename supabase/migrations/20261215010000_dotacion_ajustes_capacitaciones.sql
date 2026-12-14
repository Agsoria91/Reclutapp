-- 1) Ajustes manuales de la Evolución (criterio del usuario, 14/12/2026): yacimiento, sector o
--    encuadre de una persona "desde un mes en adelante". Sobreviven a recargas de SAP y a la
--    sincronización, y ganan sobre el yacimiento del CECO. Un cambio en la Nómina sobre quien
--    figura en la última nómina mensual se guarda como ajuste desde ese mes.
-- 2) Capacitaciones: cursos (programa, nivel, edición) y cursantes con asistencia, nota y estado.
--    RRHH ve todo y sube; los lectores con permiso Dotación ven cursos y cursantes sin DNI.

create table if not exists public.dotacion_ajustes (
  id bigserial primary key,
  dni text not null,
  campo text not null check (campo in ('yacimiento', 'sector', 'encuadre')),
  desde date not null,
  valor text not null check (btrim(valor) <> ''),
  nota text,
  origen text not null default 'manual' check (origen in ('manual', 'nomina', 'sap')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (dni, campo, desde)
);
alter table public.dotacion_ajustes enable row level security;
create policy dotacion_ajustes_staff on public.dotacion_ajustes for all to authenticated
  using (public.is_staff()) with check (public.is_staff());
revoke all on public.dotacion_ajustes from public, anon;
grant select, insert, update, delete on public.dotacion_ajustes to authenticated;
revoke all on sequence public.dotacion_ajustes_id_seq from public, anon;
grant usage on sequence public.dotacion_ajustes_id_seq to authenticated;

create index if not exists nomina_mensual_dni_mes_idx on public.nomina_mensual (dni, mes) where dni is not null;

-- Rótulo de las filas mensuales (interno, sin control de rol: lo llaman funciones y triggers).
create or replace function public._rotular_nomina_mensual(p_dni text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  with app as (
    select distinct on (d) d, ceco, yacimiento, sector, encuadre, estado from (
      select regexp_replace(coalesce(dni, ''), '\D', '', 'g') d, upper(trim(ceco)) ceco, yacimiento, sector, encuadre, estado, updated_at
        from public.nomina) z
     where d <> '' order by d, (estado = 'activo') desc, updated_at desc nulls last),
  moda as (
    select ceco,
      mode() within group (order by yacimiento) filter (where yacimiento is not null) yac,
      mode() within group (order by sector) filter (where sector is not null) sec,
      mode() within group (order by encuadre) filter (where encuadre is not null) enc
      from app where ceco is not null and estado = 'activo' group by ceco),
  aj as materialized (select dni, campo, desde, valor from public.dotacion_ajustes where p_dni is null or dni = p_dni),
  nuevo as (
    select x.id,
      coalesce((select j.valor from aj j where j.dni = x.dni and j.campo = 'yacimiento' and j.desde <= x.mes order by j.desde desc limit 1),
               public.yac_de_ceco(x.ceco), case when a.ceco = x.ceco then a.yacimiento end, o.yac, a.yacimiento) yac,
      coalesce((select j.valor from aj j where j.dni = x.dni and j.campo = 'sector' and j.desde <= x.mes order by j.desde desc limit 1),
               case when a.ceco = x.ceco then a.sector end, o.sec, a.sector) sec,
      coalesce((select j.valor from aj j where j.dni = x.dni and j.campo = 'encuadre' and j.desde <= x.mes order by j.desde desc limit 1),
               a.encuadre, o.enc) enc
      from public.nomina_mensual x
      left join app a on a.d = x.dni
      left join moda o on o.ceco = x.ceco
     where p_dni is null or x.dni = p_dni)
  update public.nomina_mensual m set yacimiento = n.yac, sector = n.sec, encuadre = n.enc
    from nuevo n
   where n.id = m.id and (m.yacimiento, m.sector, m.encuadre) is distinct from (n.yac, n.sec, n.enc);
end $$;
revoke all on function public._rotular_nomina_mensual(text) from public, anon, authenticated;

create or replace function public.rotular_nomina_mensual()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  perform public._rotular_nomina_mensual(null);
end $$;
revoke all on function public.rotular_nomina_mensual() from public, anon;
grant execute on function public.rotular_nomina_mensual() to authenticated;

-- Un cambio de yacimiento, sector o encuadre en la Nómina impacta en la Evolución desde la última
-- nómina mensual cargada (si la persona figura en ella). No corre durante la sincronización con SAP.
create or replace function public.tg_nomina_ajuste_dotacion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_mes date; d text; hubo boolean := false;
begin
  if coalesce(current_setting('reclutapp.sync', true), '') = '1' then return new; end if;
  d := regexp_replace(coalesce(new.dni, ''), '\D', '', 'g');
  if d = '' then return new; end if;
  select max(mes) into v_mes from public.nomina_mensual;
  if v_mes is null or not exists (select 1 from public.nomina_mensual where dni = d and mes = v_mes) then return new; end if;
  if new.yacimiento is distinct from old.yacimiento and nullif(btrim(new.yacimiento), '') is not null then
    insert into public.dotacion_ajustes (dni, campo, desde, valor, nota, origen) values (d, 'yacimiento', v_mes, new.yacimiento, 'Cambio en la Nómina', 'nomina')
    on conflict (dni, campo, desde) do update set valor = excluded.valor, nota = excluded.nota, origen = excluded.origen, created_at = now(), created_by = auth.uid();
    hubo := true;
  end if;
  if new.sector is distinct from old.sector and nullif(btrim(new.sector), '') is not null then
    insert into public.dotacion_ajustes (dni, campo, desde, valor, nota, origen) values (d, 'sector', v_mes, new.sector, 'Cambio en la Nómina', 'nomina')
    on conflict (dni, campo, desde) do update set valor = excluded.valor, nota = excluded.nota, origen = excluded.origen, created_at = now(), created_by = auth.uid();
    hubo := true;
  end if;
  if new.encuadre is distinct from old.encuadre and nullif(btrim(new.encuadre), '') is not null then
    insert into public.dotacion_ajustes (dni, campo, desde, valor, nota, origen) values (d, 'encuadre', v_mes, new.encuadre, 'Cambio en la Nómina', 'nomina')
    on conflict (dni, campo, desde) do update set valor = excluded.valor, nota = excluded.nota, origen = excluded.origen, created_at = now(), created_by = auth.uid();
    hubo := true;
  end if;
  if hubo then perform public._rotular_nomina_mensual(d); end if;
  return new;
end $$;
revoke all on function public.tg_nomina_ajuste_dotacion() from public, anon, authenticated;
drop trigger if exists tg_nomina_ajuste_dotacion on public.nomina;
create trigger tg_nomina_ajuste_dotacion after update of yacimiento, sector, encuadre on public.nomina
  for each row when ((old.yacimiento, old.sector, old.encuadre) is distinct from (new.yacimiento, new.sector, new.encuadre))
  execute function public.tg_nomina_ajuste_dotacion();

-- RRHH: corregir un dato desde un mes en adelante. Si abarca la última nómina mensual, también
-- actualiza la Nómina de la app (persona activa con ese DNI).
create or replace function public.ajustar_dotacion(p_dni text, p_campo text, p_valor text, p_desde date, p_nota text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d text := regexp_replace(coalesce(p_dni, ''), '\D', '', 'g'); v_mes date;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if d = '' or p_campo not in ('yacimiento', 'sector', 'encuadre') or nullif(btrim(p_valor), '') is null or p_desde is null then
    raise exception 'Datos incompletos' using errcode = '22023';
  end if;
  insert into public.dotacion_ajustes (dni, campo, desde, valor, nota, origen)
  values (d, p_campo, date_trunc('month', p_desde)::date, btrim(p_valor), nullif(btrim(p_nota), ''), 'manual')
  on conflict (dni, campo, desde) do update set valor = excluded.valor, nota = excluded.nota, origen = 'manual', created_at = now(), created_by = auth.uid();
  select max(mes) into v_mes from public.nomina_mensual;
  if v_mes is not null and date_trunc('month', p_desde)::date <= v_mes then
    perform set_config('reclutapp.sync', '1', true);
    if p_campo = 'yacimiento' then
      update public.nomina set yacimiento = btrim(p_valor) where estado = 'activo' and regexp_replace(coalesce(dni, ''), '\D', '', 'g') = d;
    elsif p_campo = 'sector' then
      update public.nomina set sector = btrim(p_valor) where estado = 'activo' and regexp_replace(coalesce(dni, ''), '\D', '', 'g') = d;
    else
      update public.nomina set encuadre = btrim(p_valor) where estado = 'activo' and regexp_replace(coalesce(dni, ''), '\D', '', 'g') = d;
    end if;
    perform set_config('reclutapp.sync', '', true);
  end if;
  perform public._rotular_nomina_mensual(d);
end $$;
revoke all on function public.ajustar_dotacion(text, text, text, date, text) from public, anon;
grant execute on function public.ajustar_dotacion(text, text, text, date, text) to authenticated;

create or replace function public.quitar_ajuste_dotacion(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare d text;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  delete from public.dotacion_ajustes where id = p_id returning dni into d;
  if d is not null then perform public._rotular_nomina_mensual(d); end if;
end $$;
revoke all on function public.quitar_ajuste_dotacion(bigint) from public, anon;
grant execute on function public.quitar_ajuste_dotacion(bigint) to authenticated;

-- Movimiento por CECO: respeta un ajuste manual de yacimiento posterior al cambio de CECO.
create or replace function public.mover_por_ceco()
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
    -- corrección manual hecha después del cambio de CECO: manda la corrección
    if exists (select 1 from public.dotacion_ajustes a where a.dni = r.d and a.campo = 'yacimiento' and a.desde >= v_desde) then
      continue;
    end if;
    -- si había un ajuste anterior, el cambio de CECO lo corta desde ese mes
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
           else 'Yacimiento según el CECO de SAP (' || r.ceco || ')' end, true, 'SAP');
    insert into public.nov_historial (nro_pers, nomina_id, nombre, periodo, fecha, tipo, detalle, origen)
    values (r.nro_pers, r.id, r.nombre, v_desde, v_desde, 'Movimiento',
      r.yacimiento || ' → ' || r.yac || ' · ' || case when v_previo is not null then 'cambio de CECO en SAP: ' || v_previo || ' → ' || r.ceco
           else 'según el CECO de SAP (' || r.ceco || ')' end, 'sap');
    v_mov := v_mov + 1;
  end loop;
  return jsonb_build_object('movidos', v_mov, 'completados', v_comp);
end $$;
revoke all on function public.mover_por_ceco() from public, anon, authenticated;

-- La sincronización con SAP no genera ajustes (marca la sesión mientras corre).
create or replace function public.sincronizar_nomina_sap(p_mes date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mes date; v_ceco int; v_pos int; v_nro int; v_alta int; v_yac jsonb;
begin
  if session_user = 'authenticator' and not public.is_staff() then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  v_mes := coalesce(p_mes, (select max(mes) from public.nomina_mensual));
  if v_mes is null then return jsonb_build_object('mes', null); end if;
  perform set_config('reclutapp.sync', '1', true);

  create temp table _sap on commit drop as
    select distinct on (dni) dni, nombre, ceco, posicion, funcion
      from public.nomina_mensual where mes = v_mes and ocupada and dni is not null order by dni, id;
  create temp table _nro on commit drop as
    select distinct on (dni) dni, nro_pers from public.nomina_mensual
     where nro_pers is not null and nro_pers <> '' and dni is not null order by dni, mes desc, id;

  update public.nomina n set ceco = s.ceco from _sap s
   where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni
     and s.ceco is not null and upper(trim(coalesce(n.ceco, ''))) is distinct from s.ceco;
  get diagnostics v_ceco = row_count;

  update public.nomina n set pos = s.posicion from _sap s
   where n.estado = 'activo' and regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni
     and nullif(s.posicion, '') is not null
     and regexp_replace(coalesce(n.pos, ''), '\D', '', 'g') is distinct from regexp_replace(s.posicion, '\D', '', 'g');
  get diagnostics v_pos = row_count;

  update public.nomina n set nro_pers = r.nro_pers from _nro r
   where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = r.dni and coalesce(n.nro_pers, '') = '';
  get diagnostics v_nro = row_count;

  insert into public.nomina (nombre, dni, nro_pers, ceco, pos, funcion, estado, origen, notas)
  select s.nombre, s.dni, r.nro_pers, s.ceco, s.posicion, s.funcion, 'activo', 'planilla',
         'Alta desde la nómina SAP ' || to_char(v_mes, 'MM-YYYY') || ' (figura en SAP desde '
           || to_char((select min(m.mes) from public.nomina_mensual m where m.dni = s.dni and m.ocupada), 'MM-YYYY')
           || '). Completar fecha de ingreso, yacimiento, sector y encuadre.'
    from _sap s left join _nro r on r.dni = s.dni
   where nullif(trim(s.nombre), '') is not null
     and not exists (select 1 from public.nomina n where regexp_replace(coalesce(n.dni, ''), '\D', '', 'g') = s.dni);
  get diagnostics v_alta = row_count;

  v_yac := public.mover_por_ceco();
  perform public._rotular_nomina_mensual(null);
  perform set_config('reclutapp.sync', '', true);

  return jsonb_build_object('mes', v_mes, 'ceco', v_ceco, 'pos', v_pos, 'nro_pers', v_nro, 'altas', v_alta,
    'movidos', v_yac->'movidos', 'yac_completado', v_yac->'completados');
end $$;
revoke all on function public.sincronizar_nomina_sap(date) from public, anon;
grant execute on function public.sincronizar_nomina_sap(date) to authenticated;

-- ---------------------------------------------------------------- capacitaciones
create table if not exists public.capacitaciones (
  id uuid primary key default gen_random_uuid(),
  programa text not null,
  area text,
  nivel int not null default 1,
  edicion int not null default 1,
  fecha_inicio date,
  fecha_fin date,
  archivo text,
  nota_min numeric,
  asistencia_min numeric,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (programa, nivel, edicion)
);
create table if not exists public.capacitacion_cursantes (
  id bigserial primary key,
  capacitacion_id uuid not null references public.capacitaciones (id) on delete cascade,
  dni text not null,
  nombre text,
  asistencia numeric,
  nota numeric,
  estado text,
  unique (capacitacion_id, dni)
);
create index if not exists capacitacion_cursantes_dni_idx on public.capacitacion_cursantes (dni);
alter table public.capacitaciones enable row level security;
alter table public.capacitacion_cursantes enable row level security;
create policy capacitaciones_leer on public.capacitaciones for select to authenticated using (public.is_staff() or public.es_dotacion());
create policy capacitaciones_staff on public.capacitaciones for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy capacitacion_cursantes_staff on public.capacitacion_cursantes for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.capacitaciones, public.capacitacion_cursantes from public, anon;
grant select, insert, update, delete on public.capacitaciones, public.capacitacion_cursantes to authenticated;
revoke all on sequence public.capacitacion_cursantes_id_seq from public, anon;
grant usage on sequence public.capacitacion_cursantes_id_seq to authenticated;

-- Lectores con permiso Dotación: cursantes con la misma clave que la Nómina (nunca el DNI).
create or replace view public.capacitacion_cursantes_dotacion with (security_barrier = true) as
  select c.id, c.capacitacion_id, c.nombre, c.asistencia, c.nota, c.estado,
         md5((select s.sal from public.dotacion_sal s) || c.dni) clave
    from public.capacitacion_cursantes c
   where public.es_dotacion();
revoke all on public.capacitacion_cursantes_dotacion from public, anon;
grant select on public.capacitacion_cursantes_dotacion to authenticated;
