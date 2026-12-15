-- Movimientos manuales desde la ficha de la persona (criterio del usuario, 14/12/2026): un cambio de
-- yacimiento o sector cargado por RRHH desde un mes también actualiza el parte (períodos abiertos
-- desde ese mes) y queda en el historial de novedades. Lectores con permiso Dotación ven los
-- movimientos con la clave de la persona (sin DNI).

create or replace function public.ajustar_dotacion(p_dni text, p_campo text, p_valor text, p_desde date, p_nota text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d text := regexp_replace(coalesce(p_dni, ''), '\D', '', 'g'); v_mes date; v_desde date; n record; v_prev text;
begin
  if not public.is_staff() then raise exception 'Sin permiso' using errcode = '42501'; end if;
  if d = '' or p_campo not in ('yacimiento', 'sector', 'encuadre') or nullif(btrim(p_valor), '') is null or p_desde is null then
    raise exception 'Datos incompletos' using errcode = '22023';
  end if;
  v_desde := date_trunc('month', p_desde)::date;
  select * into n from public.nomina x where regexp_replace(coalesce(x.dni, ''), '\D', '', 'g') = d
   order by (x.estado = 'activo') desc limit 1;
  -- valor anterior: el del mes previo en las nóminas mensuales o, si no hay, el de la Nómina
  select case p_campo when 'yacimiento' then m.yacimiento when 'sector' then m.sector else m.encuadre end into v_prev
    from public.nomina_mensual m where m.dni = d and m.mes < v_desde and m.ocupada order by m.mes desc limit 1;
  v_prev := coalesce(v_prev, case p_campo when 'yacimiento' then n.yacimiento when 'sector' then n.sector else n.encuadre end);

  insert into public.dotacion_ajustes (dni, campo, desde, valor, nota, origen)
  values (d, p_campo, v_desde, btrim(p_valor), nullif(btrim(p_nota), ''), 'manual')
  on conflict (dni, campo, desde) do update set valor = excluded.valor, nota = excluded.nota, origen = 'manual', created_at = now(), created_by = auth.uid();

  select max(mes) into v_mes from public.nomina_mensual;
  perform set_config('reclutapp.sync', '1', true);
  if n.id is not null and (v_mes is null or v_desde <= v_mes or v_desde <= date_trunc('month', current_date)::date) then
    if p_campo = 'yacimiento' then update public.nomina set yacimiento = btrim(p_valor) where id = n.id and estado = 'activo';
    elsif p_campo = 'sector' then update public.nomina set sector = btrim(p_valor) where id = n.id and estado = 'activo';
    else update public.nomina set encuadre = btrim(p_valor) where id = n.id and estado = 'activo';
    end if;
  end if;
  if n.id is not null and p_campo in ('yacimiento', 'sector') then
    if p_campo = 'yacimiento' then
      update public.nov_personal p set yacimiento = btrim(p_valor) where p.nomina_id = n.id and p.periodo >= v_desde
         and not exists (select 1 from public.nov_periodos x where x.periodo = p.periodo and x.estado = 'cerrado');
    else
      update public.nov_personal p set sector = btrim(p_valor) where p.nomina_id = n.id and p.periodo >= v_desde
         and not exists (select 1 from public.nov_periodos x where x.periodo = p.periodo and x.estado = 'cerrado');
    end if;
    if v_prev is distinct from btrim(p_valor) then
      insert into public.nov_historial (nro_pers, nomina_id, nombre, periodo, fecha, tipo, detalle, origen)
      values (n.nro_pers, n.id, n.nombre, v_desde, v_desde, 'Movimiento',
        initcap(p_campo) || ': ' || coalesce(v_prev, 'sin dato') || ' → ' || btrim(p_valor) || coalesce(' · ' || nullif(btrim(p_nota), ''), ''), 'app');
    end if;
  end if;
  perform set_config('reclutapp.sync', '', true);
  perform public._rotular_nomina_mensual(d);
end $$;
revoke all on function public.ajustar_dotacion(text, text, text, date, text) from public, anon;
grant execute on function public.ajustar_dotacion(text, text, text, date, text) to authenticated;

create or replace view public.dotacion_ajustes_dotacion with (security_barrier = true) as
  select a.id, a.campo, a.desde, a.valor, a.nota, a.origen,
         md5((select s.sal from public.dotacion_sal s) || a.dni) clave
    from public.dotacion_ajustes a
   where public.es_dotacion();
revoke all on public.dotacion_ajustes_dotacion from public, anon;
grant select on public.dotacion_ajustes_dotacion to authenticated;
