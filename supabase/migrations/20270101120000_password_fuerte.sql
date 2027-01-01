-- Contraseña fuerte al crear/actualizar usuarios (alternativa gratis a la
-- protección de contraseñas filtradas de Supabase Auth).
-- Helper reusable + se llama desde las 4 funciones de alta de usuarios.
-- Regla: mínimo 12 caracteres y combinar mayúsculas, minúsculas y números.
-- No se le dan permisos a anon (solo se usa desde funciones del staff).

create or replace function public.password_fuerte(p_password text)
returns void
language plpgsql
immutable
set search_path to ''
as $$
begin
  if p_password is null or length(p_password) < 12 then
    raise exception 'La contraseña debe tener al menos 12 caracteres';
  end if;
  if p_password !~ '[a-z]' or p_password !~ '[A-Z]' or p_password !~ '[0-9]' then
    raise exception 'La contraseña debe incluir mayúsculas, minúsculas y números';
  end if;
end $$;

revoke all on function public.password_fuerte(text) from public;
revoke all on function public.password_fuerte(text) from anon;
grant execute on function public.password_fuerte(text) to authenticated, service_role;

-- staff_upsert_user: contraseña obligatoria
create or replace function public.staff_upsert_user(p_email text, p_nombre text, p_password text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email inválido'; end if;
  perform public.password_fuerte(p_password);

  select id into v_id from auth.users where lower(email) = v_email;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', p_nombre), now(), now(),
      '', '', '', '', '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now());
  else
    update auth.users
       set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = v_id;
  end if;

  insert into public.staff (email, nombre) values (v_email, nullif(trim(p_nombre), ''))
  on conflict (email) do update set nombre = coalesce(excluded.nombre, public.staff.nombre);
  return v_email;
end $function$;

-- lector_upsert: contraseña obligatoria
create or replace function public.lector_upsert(p_email text, p_nombre text, p_password text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not public.es_correo_corporativo(v_email) then
    raise exception 'Solo se permiten correos @efis.com, @efis.com.ar, @tecpetrol.com o @tecpetrol.com.ar';
  end if;
  perform public.password_fuerte(p_password);

  select id into v_id from auth.users where lower(email) = v_email;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', p_nombre), now(), now(),
      '', '', '', '', '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now());
  else
    update auth.users
       set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = v_id;
  end if;

  insert into public.lectores (email, nombre) values (v_email, nullif(trim(p_nombre), ''))
  on conflict (email) do update set nombre = coalesce(excluded.nombre, public.lectores.nombre);
  return v_email;
end $function$;

-- entrevistador_upsert: contraseña opcional (solo si se cambia)
create or replace function public.entrevistador_upsert(p_email text, p_nombre text, p_password text, p_sectores text[], p_yacimientos text[] DEFAULT '{}'::text[], p_puestos text[] DEFAULT '{}'::text[], p_subsectores text[] DEFAULT '{}'::text[], p_sillas uuid[] DEFAULT '{}'::uuid[])
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not public.es_correo_corporativo(v_email) then
    raise exception 'Solo se permiten correos @efis.com, @efis.com.ar, @tecpetrol.com o @tecpetrol.com.ar';
  end if;
  if cardinality(coalesce(p_sectores, '{}')) = 0 and cardinality(coalesce(p_sillas, '{}')) = 0 then
    raise exception 'Elegí al menos un sector o sillas puntuales para el entrevistador.';
  end if;
  if p_password is not null then
    perform public.password_fuerte(p_password);
    select id into v_id from auth.users where lower(email) = v_email;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
        extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', p_nombre), now(), now(),
        '', '', '', '', '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
      values (gen_random_uuid(), v_id, v_id::text,
        jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now());
    else
      update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
             email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
       where id = v_id;
    end if;
  end if;
  insert into public.entrevistadores (email, nombre, sectores, yacimientos, puestos, subsectores, sillas)
  values (v_email, nullif(trim(p_nombre), ''), coalesce(p_sectores, '{}'), coalesce(p_yacimientos, '{}'), coalesce(p_puestos, '{}'), coalesce(p_subsectores, '{}'), coalesce(p_sillas, '{}'))
  on conflict (email) do update set nombre = coalesce(excluded.nombre, public.entrevistadores.nombre),
    sectores = excluded.sectores, yacimientos = excluded.yacimientos, puestos = excluded.puestos,
    subsectores = excluded.subsectores, sillas = excluded.sillas;
  return v_email;
end $function$;

-- facilitador_upsert: contraseña opcional (solo si se cambia)
create or replace function public.facilitador_upsert(p_email text, p_nombre text, p_password text, p_yacimientos text[], p_cuadrillas text[], p_ver_historial boolean DEFAULT false, p_sectores text[] DEFAULT '{}'::text[])
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_email text := lower(trim(p_email)); v_id uuid;
begin
  if not public.is_staff() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if not public.es_correo_corporativo(v_email) then
    raise exception 'Solo se permiten correos @efis.com, @efis.com.ar, @tecpetrol.com o @tecpetrol.com.ar';
  end if;
  if cardinality(coalesce(p_yacimientos, '{}')) = 0 and cardinality(coalesce(p_cuadrillas, '{}')) = 0 and cardinality(coalesce(p_sectores, '{}')) = 0 then
    raise exception 'Elegí al menos un yacimiento, un sector o una cuadrilla para el facilitador.';
  end if;
  if p_password is not null then
    perform public.password_fuerte(p_password);
    select id into v_id from auth.users where lower(email) = v_email;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
        extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('nombre', p_nombre), now(), now(),
        '', '', '', '', '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
      values (gen_random_uuid(), v_id, v_id::text,
        jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now());
    else
      update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
             email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
       where id = v_id;
    end if;
  end if;
  insert into public.facilitadores (email, nombre, yacimientos, cuadrillas, sectores, ver_historial)
  values (v_email, nullif(trim(p_nombre), ''), coalesce(p_yacimientos, '{}'), coalesce(p_cuadrillas, '{}'), coalesce(p_sectores, '{}'), coalesce(p_ver_historial, false))
  on conflict (email) do update set nombre = coalesce(excluded.nombre, public.facilitadores.nombre),
    yacimientos = excluded.yacimientos, cuadrillas = excluded.cuadrillas, sectores = excluded.sectores, ver_historial = excluded.ver_historial;
  return v_email;
end $function$;
