-- Alcance por sillas: el historial no cuenta asignaciones que se deshicieron el mismo día (correcciones de carga)
create or replace function public.en_mi_alcance(p_candidate uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.candidates c, public.mi_entrevistador() e
     where c.id = p_candidate and e.email is not null
       and case when cardinality(e.sillas) > 0 then
             exists (select 1 from public.positions p where p.candidate_id = c.id and p.id = any (e.sillas))
             or exists (select 1 from public.position_candidates t where t.candidate_id = c.id and t.position_id = any (e.sillas))
             or exists (select 1 from public.position_history h where h.candidate_id = c.id and h.position_id = any (e.sillas)
                         and (h.hasta is null or h.hasta::date > h.desde::date))
           else
             public.norm_txt(c.servicio) = any (select public.norm_txt(x) from unnest(e.sectores) x)
             and (cardinality(e.subsectores) = 0 or public.norm_txt(c.subsector) = any (select public.norm_txt(x) from unnest(e.subsectores) x))
             and (cardinality(e.yacimientos) = 0 or public.norm_txt(c.area) = any (select public.norm_txt(x) from unnest(e.yacimientos) x))
             and (cardinality(e.puestos) = 0 or public.norm_txt(c.posicion) = any (select public.norm_txt(x) from unnest(e.puestos) x))
           end)
$$;
