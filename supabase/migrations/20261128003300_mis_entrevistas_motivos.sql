-- El entrevistador ve los motivos y la fecha de baja de los candidatos de su alcance
drop function if exists public.mis_entrevistas();
create function public.mis_entrevistas()
 returns table (id uuid, nombre text, area text, servicio text, subsector text, posicion text, stage text, cv_recibido date,
                en_entrevista date, localidad text, procedencia text, cv_path text, motivos_baja text[], fecha_baja date, evaluacion jsonb)
 language sql stable security definer set search_path to ''
as $$
  select c.id, c.nombre, c.area, c.servicio, c.subsector, c.posicion, c.stage, c.cv_recibido, c.en_entrevista, c.localidad, c.procedencia,
         case when public.en_mi_alcance(c.id) then c.cv_path end, c.motivos_baja, c.fecha_baja,
         to_jsonb(ev) - 'evaluador' - 'candidate_id' - 'revisado_por'
    from public.candidates c
    left join public.evaluaciones ev on ev.candidate_id = c.id and ev.evaluador = auth.uid()
   where public.es_entrevistador()
     and (ev.id is not null or (public.en_mi_alcance(c.id) and (c.stage in ('cv_recibido', 'entrevista') or c.en_entrevista is not null)))
$$;
revoke all on function public.mis_entrevistas() from public, anon;
grant execute on function public.mis_entrevistas() to authenticated;
