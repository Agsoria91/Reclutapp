-- Postulación web: familiar o conocido trabajando en EFiS (si avanza, requiere autorización corporativa).
-- En la postulación se guarda Sí/No, nombre y relación; en la ficha del candidato queda como texto
-- (solo RRHH: candidates tiene RLS is_staff y candidates_public no incluye la columna).
alter table public.postulaciones
  add column if not exists vinculo_interno boolean,
  add column if not exists vinculo_nombre text,
  add column if not exists vinculo_relacion text;
alter table public.candidates add column if not exists vinculo_interno text;

create or replace function public.postular(p jsonb)
 returns jsonb
 language plpgsql security definer set search_path to ''
as $$
declare
  v_dni text := regexp_replace(coalesce(p->>'dni', ''), '\D', '', 'g');
  v_tel text := regexp_replace(coalesce(p->>'telefono', ''), '\D', '', 'g');
  v_bus uuid := nullif(p->>'busqueda_id', '')::uuid;
  v_area text := nullif(trim(coalesce(p->>'area_interes', '')), '');
  v_diag text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'diagramas', '[]'::jsonb)) x where x in ('7x7', '10x5', '5x2')), '{}');
  v_prov text := nullif(trim(coalesce(p->>'provincia', '')), '');
  v_res text;
  v_vinc boolean := case p->>'vinculo' when 'si' then true when 'no' then false end;
  v_vnom text := nullif(trim(coalesce(p->>'vinculo_nombre', '')), '');
  v_vrel text := nullif(trim(coalesce(p->>'vinculo_relacion', '')), '');
  v_prev public.postulaciones;
  v_id uuid;
  v_nro text;
begin
  -- campo trampa: los robots lo completan; se responde como si nada
  if coalesce(p->>'web', '') <> '' then return jsonb_build_object('nro', 'P-0000', 'id', null); end if;
  if p->>'estudios' = 'sec_incompleto' then raise exception 'ESTUDIOS'; end if;
  -- fuera de Neuquén no se pregunta la antigüedad: queda como "no vive"
  v_res := case when v_prov is not null and v_prov <> 'Neuquén' then 'no_vive' else p->>'residencia' end;
  if length(v_dni) not between 7 and 8 or length(trim(coalesce(p->>'nombre', ''))) < 5 or length(v_tel) < 8
     or length(trim(coalesce(p->>'localidad', ''))) < 2 or coalesce((p->>'acepta')::boolean, false) is not true
     or coalesce(v_res, '') not in ('no_vive', 'menos1', '1a2', 'mas2', 'nyc')
     or v_prov is null or length(v_prov) > 40 or (v_prov = 'Neuquén' and v_res = 'no_vive')
     or coalesce(p->>'estudios', '') not in ('sec_completo', 'ter_curso', 'ter_completo', 'uni_curso', 'uni_completo')
     or coalesce(p->>'experiencia', '') not in ('sin', 'lt2', '2a5', 'gt5')
     or coalesce(p->>'licencia', '') not in ('no', 'particular', 'profesional')
     or v_vinc is null or (v_vinc and (length(coalesce(v_vnom, '')) < 3 or v_vrel is null))
     or length(coalesce(v_vnom, '')) > 80 or length(coalesce(v_vrel, '')) > 40
     or (v_bus is null and v_area is null) then
    raise exception 'DATOS';
  end if;
  if v_bus is not null and not exists (select 1 from public.busquedas b where b.id = v_bus and b.publicada) then raise exception 'BUSQUEDA'; end if;
  if (select count(*) from public.postulaciones where creada > now() - interval '1 hour') >= 60
     or (select count(*) from public.postulaciones where dni = v_dni and actualizada > now() - interval '1 day') >= 5 then
    raise exception 'LIMITE';
  end if;

  -- misma persona y misma búsqueda (o misma área en el banco): se actualiza, no se duplica
  select * into v_prev from public.postulaciones
   where dni = v_dni and estado in ('nueva', 'banco')
     and ((v_bus is not null and busqueda_id = v_bus) or (v_bus is null and busqueda_id is null and area_interes = v_area))
   order by creada desc limit 1;
  if found then
    update public.postulaciones set
      nombre = trim(p->>'nombre'), nacimiento = nullif(p->>'nacimiento', '')::date, telefono = trim(p->>'telefono'),
      mail = nullif(trim(coalesce(p->>'mail', '')), ''), localidad = trim(p->>'localidad'), provincia = v_prov, residencia = v_res,
      estudios = p->>'estudios', experiencia = p->>'experiencia', ultima_empresa = nullif(trim(coalesce(p->>'ultima_empresa', '')), ''),
      licencia = p->>'licencia', diagramas = v_diag, actualizada = now(),
      vinculo_interno = v_vinc, vinculo_nombre = case when v_vinc then v_vnom end, vinculo_relacion = case when v_vinc then v_vrel end
     where id = v_prev.id;
    return jsonb_build_object('id', v_prev.id, 'nro', v_prev.nro, 'actualizada', true, 'tiene_cv', v_prev.cv_path is not null);
  end if;

  if (select count(*) from public.postulaciones where dni = v_dni and estado in ('nueva', 'banco')) >= 2 then raise exception 'MAX_ACTIVAS'; end if;

  v_nro := 'P-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'YYMM') || '-' || lpad(nextval('public.postulaciones_nro')::text, 4, '0');
  insert into public.postulaciones (nro, busqueda_id, area_interes, nombre, dni, nacimiento, telefono, mail, localidad, provincia, residencia,
                                    estudios, experiencia, ultima_empresa, licencia, diagramas, estado,
                                    vinculo_interno, vinculo_nombre, vinculo_relacion)
  values (v_nro, v_bus, case when v_bus is null then v_area end, trim(p->>'nombre'), v_dni, nullif(p->>'nacimiento', '')::date,
          trim(p->>'telefono'), nullif(trim(coalesce(p->>'mail', '')), ''), trim(p->>'localidad'), v_prov, v_res,
          p->>'estudios', p->>'experiencia', nullif(trim(coalesce(p->>'ultima_empresa', '')), ''), p->>'licencia', v_diag,
          case when v_bus is null then 'banco' else 'nueva' end,
          v_vinc, case when v_vinc then v_vnom end, case when v_vinc then v_vrel end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'nro', v_nro, 'actualizada', false, 'tiene_cv', false);
exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
  raise exception 'DATOS';
end
$$;
revoke all on function public.postular(jsonb) from public;
grant execute on function public.postular(jsonb) to anon, authenticated;
