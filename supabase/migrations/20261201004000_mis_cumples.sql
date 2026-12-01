-- Cumpleaños del personal ingresado (o por ingresar) en las sillas del entrevistador.
-- Solo viaja el día y el mes (sin año ni ningún otro dato personal).
create or replace function public.mis_cumples()
returns table (silla_id uuid, nombre text, cumple text, puesto text, yacimiento text, sector text, stage text)
language sql stable security definer set search_path = ''
as $$
  select * from (
  select s.id, s.candidato_nombre,
         to_char(coalesce(
           (select n.fecha_nacimiento from public.nomina n
             where n.estado = 'activo' and n.fecha_nacimiento is not null
               and (n.position_id = p.id or (p.candidate_id is not null and n.candidate_id = p.candidate_id))
             order by n.updated_at desc nulls last limit 1),
           c.fecha_nacimiento), 'MM-DD') as cumple,
         s.puesto, s.yacimiento, s.sector, s.stage
    from public.mis_sillas() s
    join public.positions p on p.id = s.id
    left join public.candidates c on c.id = p.candidate_id
   where s.stage in ('ingresado', 'proximo_ingreso')
     and s.candidato_nombre is not null
  ) x where x.cumple is not null
$$;
revoke all on function public.mis_cumples() from public, anon;
grant execute on function public.mis_cumples() to authenticated;
