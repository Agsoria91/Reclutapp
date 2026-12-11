-- Posiciones del facilitador: las sillas de su alcance (yacimientos y sectores). Si solo tiene cuadrillas,
-- se toman los yacimientos y sectores de su personal en el parte. Mismos datos que ve el supervisor
-- (sin básico, POS ni datos personales). También ajusta mis_vacantes() al mismo alcance.

create or replace function public.alcance_sillas_facilitador()
 returns table (yacimientos text[], sectores text[])
 language sql stable security definer set search_path to ''
as $$
  with f as (select * from public.mi_facilitador()),
  pers as (
    select p.yacimiento, coalesce(p.sector, n.sector) as sector
      from public.nov_personal p left join public.nomina n on n.id = p.nomina_id
     where p.periodo = (select max(periodo) from public.nov_personal) and public.nov_en_mi_alcance(p.id))
  select case when cardinality(f.yacimientos) > 0 or cardinality(f.sectores) > 0 then f.yacimientos
              else coalesce((select array_agg(distinct yacimiento) from pers where yacimiento is not null), '{}') end,
         case when cardinality(f.yacimientos) > 0 or cardinality(f.sectores) > 0 then f.sectores
              else coalesce((select array_agg(distinct sector) from pers where sector is not null), '{}') end
    from f where f.email is not null
$$;
revoke all on function public.alcance_sillas_facilitador() from public, anon;
grant execute on function public.alcance_sillas_facilitador() to authenticated;

create or replace function public.mis_sillas_facilitador()
 returns table (id uuid, yacimiento text, sector text, puesto text, diagrama text, turno text, stage text, candidato_nombre text, procedencia text, localidad text,
                tipo_cobertura text, fecha_objetivo date, ingreso_previsto date, fecha_ingreso date, en_terna integer)
 language sql stable security definer set search_path to ''
as $$
  select p.id, p.yacimiento, p.sector, p.puesto, p.diagrama, p.turno, p.stage, p.candidato_nombre, p.procedencia, p.localidad,
         p.tipo_cobertura, p.fecha_objetivo, p.ingreso_previsto, p.fecha_ingreso,
         (select count(*)::int from public.position_candidates t join public.candidates c on c.id = t.candidate_id
           where t.position_id = p.id and c.stage <> 'cancelado')
    from public.positions p, public.alcance_sillas_facilitador() a
   where p.stage <> 'cancelado'
     and (cardinality(a.yacimientos) > 0 or cardinality(a.sectores) > 0)
     and (cardinality(a.yacimientos) = 0 or public.norm_txt(p.yacimiento) = any (select public.norm_txt(x) from unnest(a.yacimientos) x))
     and (cardinality(a.sectores) = 0 or public.sector_norm(p.sector) = any (select public.sector_norm(x) from unnest(a.sectores) x))
$$;
revoke all on function public.mis_sillas_facilitador() from public, anon;
grant execute on function public.mis_sillas_facilitador() to authenticated;

create or replace function public.mis_vacantes()
 returns table (id uuid, puesto text, yacimiento text, sector text, diagrama text, turno text, etapa text, orden integer, fecha_objetivo date, fecha_ingreso date)
 language sql stable security definer set search_path to ''
as $$
  select s.id, s.puesto, s.yacimiento, s.sector, s.diagrama, s.turno, st.label, st.orden, s.fecha_objetivo,
         case when s.stage = 'proximo_ingreso' then s.fecha_ingreso end
    from public.mis_sillas_facilitador() s left join public.stages st on st.code = s.stage
   where s.stage <> 'ingresado'
   order by s.fecha_objetivo nulls last, s.puesto
$$;
