-- Formulario público de postulación.
-- Búsquedas publicadas por RRHH (con requisitos) y postulaciones que llegan desde la web.
-- El público NO lee ni escribe tablas: solo usa funciones que validan y recortan.

create table if not exists public.busquedas (
  id uuid primary key default gen_random_uuid(),
  puesto text not null,
  yacimiento text,
  diagrama text,
  area text not null,
  especialidad text,
  exp_min text not null default 'sin' check (exp_min in ('sin', 'lt2', '2a5', 'gt5')),
  licencia text not null default 'no' check (licencia in ('no', 'particular', 'profesional')),
  publicada boolean not null default true,
  creada timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence if not exists public.postulaciones_nro;

create table if not exists public.postulaciones (
  id uuid primary key default gen_random_uuid(),
  nro text unique not null,
  busqueda_id uuid references public.busquedas (id) on delete set null,
  area_interes text,
  nombre text not null,
  dni text not null,
  nacimiento date,
  telefono text not null,
  mail text,
  localidad text not null,
  residencia text not null check (residencia in ('no_vive', 'menos1', '1a2', 'mas2', 'nyc')),
  estudios text not null check (estudios in ('sec_completo', 'ter_curso', 'ter_completo', 'uni_curso', 'uni_completo')),
  experiencia text not null check (experiencia in ('sin', 'lt2', '2a5', 'gt5')),
  ultima_empresa text,
  licencia text not null check (licencia in ('no', 'particular', 'profesional')),
  diagramas text[] not null default '{}',
  cv_path text,
  estado text not null default 'nueva' check (estado in ('nueva', 'banco', 'candidato', 'descartada', 'vencida')),
  candidate_id uuid references public.candidates (id) on delete set null,
  creada timestamptz not null default now(),
  actualizada timestamptz not null default now(),
  revisada timestamptz,
  revisada_por uuid
);
create index if not exists postulaciones_dni_idx on public.postulaciones (dni);
create index if not exists postulaciones_estado_idx on public.postulaciones (estado);

alter table public.busquedas enable row level security;
alter table public.postulaciones enable row level security;
drop policy if exists busquedas_staff on public.busquedas;
create policy busquedas_staff on public.busquedas for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists postulaciones_staff on public.postulaciones;
create policy postulaciones_staff on public.postulaciones for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.busquedas, public.postulaciones from anon;

-- Búsquedas publicadas (lo único que ve el público: sin POS, sueldo ni datos de la silla)
create or replace function public.busquedas_publicadas()
 returns table (id uuid, puesto text, yacimiento text, diagrama text, area text, especialidad text, exp_min text, licencia text)
 language sql stable security definer set search_path to ''
as $$
  select b.id, b.puesto, b.yacimiento, b.diagrama, b.area, b.especialidad, b.exp_min, b.licencia
    from public.busquedas b where b.publicada order by b.area, b.puesto
$$;
revoke all on function public.busquedas_publicadas() from public;
grant execute on function public.busquedas_publicadas() to anon, authenticated;

-- Alta de una postulación. Errores con código para que el formulario muestre el mensaje:
-- DATOS (faltan o son inválidos), ESTUDIOS (secundario incompleto), MAX_ACTIVAS, LIMITE, BUSQUEDA.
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
  v_prev public.postulaciones;
  v_id uuid;
  v_nro text;
begin
  -- campo trampa: los robots lo completan; se responde como si nada
  if coalesce(p->>'web', '') <> '' then return jsonb_build_object('nro', 'P-0000', 'id', null); end if;
  if p->>'estudios' = 'sec_incompleto' then raise exception 'ESTUDIOS'; end if;
  if length(v_dni) not between 7 and 8 or length(trim(coalesce(p->>'nombre', ''))) < 5 or length(v_tel) < 8
     or length(trim(coalesce(p->>'localidad', ''))) < 2 or coalesce((p->>'acepta')::boolean, false) is not true
     or coalesce(p->>'residencia', '') not in ('no_vive', 'menos1', '1a2', 'mas2', 'nyc')
     or coalesce(p->>'estudios', '') not in ('sec_completo', 'ter_curso', 'ter_completo', 'uni_curso', 'uni_completo')
     or coalesce(p->>'experiencia', '') not in ('sin', 'lt2', '2a5', 'gt5')
     or coalesce(p->>'licencia', '') not in ('no', 'particular', 'profesional')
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
      mail = nullif(trim(coalesce(p->>'mail', '')), ''), localidad = trim(p->>'localidad'), residencia = p->>'residencia',
      estudios = p->>'estudios', experiencia = p->>'experiencia', ultima_empresa = nullif(trim(coalesce(p->>'ultima_empresa', '')), ''),
      licencia = p->>'licencia', diagramas = v_diag, actualizada = now()
     where id = v_prev.id;
    return jsonb_build_object('id', v_prev.id, 'nro', v_prev.nro, 'actualizada', true, 'tiene_cv', v_prev.cv_path is not null);
  end if;

  if (select count(*) from public.postulaciones where dni = v_dni and estado in ('nueva', 'banco')) >= 2 then raise exception 'MAX_ACTIVAS'; end if;

  v_nro := 'P-' || to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'YYMM') || '-' || lpad(nextval('public.postulaciones_nro')::text, 4, '0');
  insert into public.postulaciones (nro, busqueda_id, area_interes, nombre, dni, nacimiento, telefono, mail, localidad, residencia,
                                    estudios, experiencia, ultima_empresa, licencia, diagramas, estado)
  values (v_nro, v_bus, case when v_bus is null then v_area end, trim(p->>'nombre'), v_dni, nullif(p->>'nacimiento', '')::date,
          trim(p->>'telefono'), nullif(trim(coalesce(p->>'mail', '')), ''), trim(p->>'localidad'), p->>'residencia',
          p->>'estudios', p->>'experiencia', nullif(trim(coalesce(p->>'ultima_empresa', '')), ''), p->>'licencia', v_diag,
          case when v_bus is null then 'banco' else 'nueva' end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'nro', v_nro, 'actualizada', false, 'tiene_cv', false);
exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
  raise exception 'DATOS';
end
$$;
revoke all on function public.postular(jsonb) from public;
grant execute on function public.postular(jsonb) to anon, authenticated;

-- CV de la postulación: bucket propio, privado, solo PDF y hasta 2 MB (lo controla el servidor)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('postulaciones', 'postulaciones', false, 2097152, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['application/pdf'];

-- El público solo puede subir UN archivo, con el nombre de una postulación recién creada y sin CV
create or replace function public.puede_subir_cv_web(p_name text)
 returns boolean
 language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.postulaciones
                  where id::text || '.pdf' = p_name and cv_path is null and creada > now() - interval '30 minutes')
$$;
revoke all on function public.puede_subir_cv_web(text) from public;
grant execute on function public.puede_subir_cv_web(text) to anon, authenticated;

drop policy if exists postulaciones_web_insert on storage.objects;
create policy postulaciones_web_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'postulaciones' and public.puede_subir_cv_web(name));
drop policy if exists postulaciones_staff_select on storage.objects;
create policy postulaciones_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'postulaciones' and public.is_staff());
drop policy if exists postulaciones_staff_delete on storage.objects;
create policy postulaciones_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'postulaciones' and public.is_staff());

create or replace function public.confirmar_cv_web(p_id uuid)
 returns boolean
 language plpgsql security definer set search_path to ''
as $$
begin
  update public.postulaciones set cv_path = p_id::text || '.pdf'
   where id = p_id and cv_path is null and creada > now() - interval '30 minutes'
     and exists (select 1 from storage.objects o where o.bucket_id = 'postulaciones' and o.name = p_id::text || '.pdf');
  return found;
end
$$;
revoke all on function public.confirmar_cv_web(uuid) from public;
grant execute on function public.confirmar_cv_web(uuid) to anon, authenticated;

-- Para RRHH: postulaciones nuevas y espacio usado por todos los archivos (aviso al 70 % de 1 GB)
create or replace function public.resumen_postulaciones()
 returns jsonb
 language sql stable security definer set search_path to ''
as $$
  select case when public.is_staff() then jsonb_build_object(
    'nuevas', (select count(*) from public.postulaciones where estado = 'nueva'),
    'bytes', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects)
  ) end
$$;
revoke all on function public.resumen_postulaciones() from public, anon;
grant execute on function public.resumen_postulaciones() to authenticated;
