-- Período de novedades del 16 al 15 (criterio de la planilla de novedades: Enero 2025 = 16/12/2024 al 15/01/2025).
-- El período se sigue guardando como el día 1 del mes de cierre. Los días de una persona pertenecen al período
-- de su fila en nov_personal (no al mes calendario de la fecha).
-- También: conceptos que trae la planilla y van a Liquidaciones (espera, campamento, líder de bus, viandas de acuerdo)
-- y registro del envío a Liquidaciones.

create or replace function public.nov_periodo_de(p_fecha date)
returns date language sql immutable set search_path = '' as $$
  select case when extract(day from p_fecha) > 15 then (date_trunc('month', p_fecha) + interval '1 month')::date
              else date_trunc('month', p_fecha)::date end
$$;
revoke all on function public.nov_periodo_de(date) from public, anon;
grant execute on function public.nov_periodo_de(date) to authenticated;

alter table public.nov_dias
  add column if not exists espera8 numeric,
  add column if not exists espera12 numeric,
  add column if not exists campamento numeric,
  add column if not exists lider_bus numeric,
  add column if not exists vianda_acuerdo numeric,
  add column if not exists vianda_acuerdo_pp numeric;

alter table public.nov_periodos
  add column if not exists liq_enviado_at timestamptz,
  add column if not exists liq_enviado_por uuid;

-- guardar_dia: la fecha tiene que caer entre el 16 del mes anterior y el 15 del período
create or replace function public.guardar_dia(p_personal uuid, p_fecha date, p jsonb)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare v_per date;
begin
  if not (public.is_staff() or public.nov_en_mi_alcance(p_personal)) then raise exception 'Fuera de tu alcance'; end if;
  select periodo into v_per from public.nov_personal where id = p_personal;
  if public.nov_periodo_de(p_fecha) <> v_per then raise exception 'La fecha no corresponde al período'; end if;
  if exists (select 1 from public.nov_periodos where periodo = v_per and estado = 'cerrado') then raise exception 'El período está cerrado'; end if;
  insert into public.nov_dias as d (personal_id, fecha, codigo, ing, egr, ing2, egr2, h_dia, h50, h100, noc, noc50, noc100, vianda, viaje, ft_pago, observacion)
  values (p_personal, p_fecha, nullif(p->>'codigo', ''), (p->>'ing')::numeric, (p->>'egr')::numeric, (p->>'ing2')::numeric, (p->>'egr2')::numeric,
          (p->>'h_dia')::numeric, (p->>'h50')::numeric, (p->>'h100')::numeric, (p->>'noc')::numeric, (p->>'noc50')::numeric, (p->>'noc100')::numeric,
          (p->>'vianda')::numeric, (p->>'viaje')::numeric, nullif(p->>'ft_pago', ''), nullif(p->>'observacion', ''))
  on conflict (personal_id, fecha) do update set codigo = excluded.codigo, ing = excluded.ing, egr = excluded.egr, ing2 = excluded.ing2, egr2 = excluded.egr2,
    h_dia = excluded.h_dia, h50 = excluded.h50, h100 = excluded.h100, noc = excluded.noc, noc50 = excluded.noc50, noc100 = excluded.noc100,
    vianda = excluded.vianda, viaje = excluded.viaje, ft_pago = excluded.ft_pago, observacion = excluded.observacion;
end $function$;

-- mover_personal: el movimiento rige desde el período que contiene la fecha (del 16 al 15)
create or replace function public.mover_personal(p_personal uuid[], p_desde date, p_yacimiento text, p_sector text, p_cuadrilla text, p_diagrama text, p_motivo text)
 returns integer language plpgsql security definer set search_path to ''
as $function$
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
    update public.nov_personal set yacimiento = v_yac, sector = v_sec, cuadrilla = v_cua, diagrama = v_dia
     where nro_pers = r.nro_pers and periodo >= public.nov_periodo_de(p_desde);
    if r.nomina_id is not null and v_avisar then
      update public.nomina set yacimiento = v_yac, sector = v_sec where id = r.nomina_id;
    end if;
    insert into public.nov_movimientos (nomina_id, nro_pers, nombre, desde, de_yacimiento, de_sector, de_cuadrilla, de_diagrama,
      a_yacimiento, a_sector, a_cuadrilla, a_diagrama, motivo, avisar, autor_email, autor_nombre)
    values (r.nomina_id, r.nro_pers, r.nombre, p_desde, r.yacimiento, coalesce(r.sector, r.n_sector), r.cuadrilla, r.diagrama,
      v_yac, v_sec, v_cua, v_dia, trim(p_motivo), v_avisar, coalesce(f.email, (select email from auth.users where id = auth.uid())), coalesce(f.nombre, 'RRHH'));
    insert into public.nov_historial (nro_pers, nomina_id, nombre, periodo, fecha, tipo, detalle, origen)
    values (r.nro_pers, r.nomina_id, r.nombre, public.nov_periodo_de(p_desde), p_desde, 'Movimiento',
      concat_ws(' → ', concat_ws(' › ', r.yacimiento, coalesce(r.sector, r.n_sector), r.cuadrilla), concat_ws(' › ', v_yac, v_sec, v_cua))
        || coalesce(' · ' || v_dia, '') || ' · ' || trim(p_motivo), 'app');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;

-- Envío a Liquidaciones: RRHH lo registra al descargar el Excel (se puede volver a descargar)
create or replace function public.registrar_envio_liq(p_periodo date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Solo RRHH' using errcode = '42501'; end if;
  update public.nov_periodos set liq_enviado_at = now(), liq_enviado_por = auth.uid() where periodo = p_periodo;
end $$;
revoke all on function public.registrar_envio_liq(date) from public, anon;
grant execute on function public.registrar_envio_liq(date) to authenticated;
