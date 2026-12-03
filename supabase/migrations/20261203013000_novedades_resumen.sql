-- Resumen por persona y mes del parte (para el historial en Novedades y en la ficha de Nómina)
-- y lista de cuadrillas (para el alcance de los facilitadores). Respetan la seguridad de las tablas (solo RRHH).
create or replace view public.nov_resumen with (security_invoker = true) as
select p.id as personal_id, p.periodo, p.nro_pers, p.nomina_id, p.nombre, p.yacimiento, p.cuadrilla, p.diagrama, p.turno, p.facilitador,
  count(d.*) filter (where d.ing is not null) as trabajados,
  count(d.*) filter (where upper(d.codigo) in ('F', 'FC', 'FD', 'DXP')) as francos,
  count(d.*) filter (where upper(d.codigo) in ('FT', 'FTD', 'FTN', 'FTT', 'FDT')) as francos_trabajados,
  count(d.*) filter (where upper(d.codigo) in ('V', 'VF') or coalesce(d.vacaciones, 0) > 0) as vacaciones,
  count(d.*) filter (where upper(d.codigo) in ('LM', 'LMF', 'ART', 'ARTF', 'SU', 'EPE', 'PG', 'MAT', 'MATF') or upper(d.codigo) like 'A8%' or coalesce(d.enfermedad, 0) > 0 or coalesce(d.art8, 0) > 0) as licencias,
  count(d.*) filter (where upper(d.codigo) = 'AU' or coalesce(d.aus_ca, 0) + coalesce(d.aus_sa, 0) > 0) as ausencias,
  coalesce(sum(d.h50), 0) as h50, coalesce(sum(d.h100), 0) as h100,
  coalesce(sum(d.noc), 0) + coalesce(sum(d.noc50), 0) + coalesce(sum(d.noc100), 0) as nocturnas,
  coalesce(sum(d.fer), 0) + coalesce(sum(d.fer_noc), 0) as feriado,
  coalesce(sum(d.pasiva), 0) as pasivas, coalesce(sum(d.viaje), 0) as viaje, coalesce(sum(d.vianda), 0) as viandas,
  coalesce(sum(d.mayor_funcion), 0) as mayor_funcion,
  coalesce(sum(d.desarraigo20), 0) + coalesce(sum(d.desarraigo10), 0) as desarraigo
from public.nov_personal p left join public.nov_dias d on d.personal_id = p.id
group by p.id;

create or replace view public.nov_cuadrillas with (security_invoker = true) as
select distinct yacimiento, cuadrilla from public.nov_personal where coalesce(cuadrilla, '') <> '';

grant select on public.nov_resumen, public.nov_cuadrillas to authenticated;
