-- Sillas del entrevistador: las puntuales asignadas o, si no tiene, las de su sector y yacimiento
-- (con especialidad: por palabra clave en el puesto). Solo datos generales: sin básico, POS ni datos personales.
create or replace function public.mis_sillas()
 returns table (id uuid, yacimiento text, sector text, puesto text, diagrama text, turno text, stage text,
                candidato_nombre text, procedencia text, localidad text, tipo_cobertura text,
                fecha_objetivo date, ingreso_previsto date, fecha_ingreso date, en_terna int)
 language sql stable security definer set search_path to ''
as $$
  select p.id, p.yacimiento, p.sector, p.puesto, p.diagrama, p.turno, p.stage, p.candidato_nombre, p.procedencia, p.localidad,
         p.tipo_cobertura, p.fecha_objetivo, p.ingreso_previsto, p.fecha_ingreso,
         (select count(*)::int from public.position_candidates t join public.candidates c on c.id = t.candidate_id
           where t.position_id = p.id and c.stage <> 'cancelado')
    from public.positions p, public.mi_entrevistador() e
   where e.email is not null
     and case when cardinality(e.sillas) > 0 then p.id = any (e.sillas)
         else public.norm_txt(p.sector) = any (select public.norm_txt(x) from unnest(e.sectores) x)
              and (cardinality(e.yacimientos) = 0 or public.norm_txt(p.yacimiento) = any (select public.norm_txt(x) from unnest(e.yacimientos) x))
              and (cardinality(e.subsectores) = 0 or exists (select 1 from unnest(e.subsectores) s
                     where public.norm_txt(p.puesto) like '%' || case public.norm_txt(s)
                       when 'mecanico' then 'mecanic' when 'electrico' then 'electric'
                       when 'generacion' then 'generac' when 'instrumentacion' then 'instrument' else public.norm_txt(s) end || '%'))
         end
$$;
revoke all on function public.mis_sillas() from public, anon;
grant execute on function public.mis_sillas() to authenticated;
