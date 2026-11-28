-- Semáforo del entrevistador (avanzar / en espera / no continuar), remuneración pretendida (solo RRHH)
-- y referir el candidato a otro sector/especialidad (lo gestiona RRHH).
alter table public.evaluaciones drop constraint if exists evaluaciones_decision_check;
alter table public.evaluaciones add constraint evaluaciones_decision_check check (decision in ('aprobado', 'rechazado', 'espera'));
alter table public.evaluaciones
  add column if not exists remuneracion_pretendida numeric,
  add column if not exists referir_sector text,
  add column if not exists referir_subsector text,
  add column if not exists referido_estado text;
alter table public.evaluaciones drop constraint if exists evaluaciones_referido_chk;
alter table public.evaluaciones add constraint evaluaciones_referido_chk check (referido_estado in ('pendiente', 'gestionado', 'descartado'));

create or replace function public.tg_evaluaciones_autor()
 returns trigger language plpgsql security definer set search_path to ''
as $$
declare v_staff boolean := public.is_staff(); v_stage text;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.evaluador := coalesce(auth.uid(), new.evaluador);
    new.rol := case when v_staff then 'rrhh' else 'entrevistador' end;
    select coalesce(nullif(trim(coalesce(s.nombre, e.nombre)), ''), split_part(u.email, '@', 1)) into new.evaluador_nombre
      from auth.users u left join public.staff s on s.email = lower(u.email) left join public.entrevistadores e on e.email = lower(u.email)
     where u.id = new.evaluador;
  else
    new.evaluador := old.evaluador; new.rol := old.rol; new.evaluador_nombre := old.evaluador_nombre; new.candidate_id := old.candidate_id;
  end if;
  if not v_staff then
    new.remuneracion_pretendida := null;  -- dato de RRHH: el entrevistador no lo carga ni lo ve
    if tg_op = 'INSERT' then
      new.revision := null; new.revision_comentario := null; new.revisado_por := null; new.revisado_nombre := null; new.revisado_at := null;
      new.referido_estado := null;
    else
      new.revision := old.revision; new.revision_comentario := old.revision_comentario; new.revisado_por := old.revisado_por;
      new.revisado_nombre := old.revisado_nombre; new.revisado_at := old.revisado_at; new.referido_estado := old.referido_estado;
    end if;
    if new.decision is distinct from (case when tg_op = 'UPDATE' then old.decision end)
       or new.motivo is distinct from (case when tg_op = 'UPDATE' then old.motivo end) then
      if tg_op = 'UPDATE' and old.revision in ('confirmada', 'desestimada') then
        raise exception 'RRHH ya revisó este resultado; para cambiarlo hablá con RRHH.';
      end if;
      select stage into v_stage from public.candidates where id = new.candidate_id;
      if new.decision is not null and v_stage not in ('cv_recibido', 'entrevista') then
        raise exception 'El candidato ya avanzó en el proceso; la decisión la toma RRHH.';
      end if;
      -- avanzar / no continuar van a RRHH; "en espera" queda en manos del entrevistador
      new.revision := case when new.decision in ('aprobado', 'rechazado') then 'pendiente' else null end;
    end if;
    if new.decision is distinct from 'rechazado' then new.motivo := null; end if;
    if new.referir_sector is distinct from (case when tg_op = 'UPDATE' then old.referir_sector end)
       or new.referir_subsector is distinct from (case when tg_op = 'UPDATE' then old.referir_subsector end) then
      if tg_op = 'UPDATE' and old.referido_estado = 'gestionado' then
        raise exception 'RRHH ya gestionó esta referencia.';
      end if;
      new.referido_estado := case when nullif(trim(new.referir_sector), '') is null then null else 'pendiente' end;
    end if;
    if nullif(trim(new.referir_sector), '') is null then new.referir_subsector := null; end if;
  else
    if new.revision is distinct from (case when tg_op = 'UPDATE' then old.revision end) and new.revision in ('confirmada', 'desestimada') then
      new.revisado_por := auth.uid(); new.revisado_at := now();
      select coalesce(nullif(trim(s.nombre), ''), split_part(u.email, '@', 1)) into new.revisado_nombre
        from auth.users u left join public.staff s on s.email = lower(u.email) where u.id = auth.uid();
    end if;
  end if;
  return new;
end $$;
revoke all on function public.tg_evaluaciones_autor() from public, anon, authenticated;

-- Lista del entrevistador: + entrevistas de RRHH del candidato (sin remuneración pretendida)
drop function if exists public.mis_entrevistas();
create function public.mis_entrevistas()
 returns table (id uuid, nombre text, area text, servicio text, subsector text, posicion text, stage text, cv_recibido date,
                en_entrevista date, localidad text, procedencia text, cv_path text, motivos_baja text[], fecha_baja date,
                evaluacion jsonb, rrhh jsonb)
 language sql stable security definer set search_path to ''
as $$
  select c.id, c.nombre, c.area, c.servicio, c.subsector, c.posicion, c.stage, c.cv_recibido, c.en_entrevista, c.localidad, c.procedencia,
         case when public.en_mi_alcance(c.id) then c.cv_path end, c.motivos_baja, c.fecha_baja,
         to_jsonb(ev) - 'evaluador' - 'candidate_id' - 'revisado_por' - 'remuneracion_pretendida',
         (select coalesce(jsonb_agg(to_jsonb(r) - 'evaluador' - 'candidate_id' - 'revisado_por' - 'remuneracion_pretendida' - 'evaluador_email' order by r.fecha), '[]'::jsonb)
            from public.evaluaciones r where r.candidate_id = c.id and r.rol = 'rrhh')
    from public.candidates c
    left join public.evaluaciones ev on ev.candidate_id = c.id and ev.evaluador = auth.uid()
   where public.es_entrevistador()
     and (ev.id is not null or (public.en_mi_alcance(c.id) and (c.stage in ('cv_recibido', 'entrevista') or c.en_entrevista is not null)))
$$;
revoke all on function public.mis_entrevistas() from public, anon;
grant execute on function public.mis_entrevistas() to authenticated;

-- Sectores existentes (para el campo "Referir"); no expone personas
create or replace function public.sectores_disponibles()
 returns text[] language sql stable security definer set search_path to ''
as $$
  select case when public.is_staff() or public.es_entrevistador() then
    array(select distinct s from (select servicio s from public.candidates union select sector from public.positions) x
           where nullif(trim(s), '') is not null order by 1)
  end
$$;
revoke all on function public.sectores_disponibles() from public, anon;
grant execute on function public.sectores_disponibles() to authenticated;
