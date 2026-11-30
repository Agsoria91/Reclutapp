-- Alcance del entrevistador por sillas puntuales: si tiene sillas asignadas, ve solo a los candidatos
-- de esas sillas (titular, terna e historial) y no el resto del sector.
alter table public.entrevistadores add column if not exists sillas uuid[] not null default '{}';

create or replace function public.en_mi_alcance(p_candidate uuid)
 returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.candidates c, public.mi_entrevistador() e
     where c.id = p_candidate and e.email is not null
       and case when cardinality(e.sillas) > 0 then
             exists (select 1 from public.positions p where p.candidate_id = c.id and p.id = any (e.sillas))
             or exists (select 1 from public.position_candidates t where t.candidate_id = c.id and t.position_id = any (e.sillas))
             or exists (select 1 from public.position_history h where h.candidate_id = c.id and h.position_id = any (e.sillas))
           else
             public.norm_txt(c.servicio) = any (select public.norm_txt(x) from unnest(e.sectores) x)
             and (cardinality(e.subsectores) = 0 or public.norm_txt(c.subsector) = any (select public.norm_txt(x) from unnest(e.subsectores) x))
             and (cardinality(e.yacimientos) = 0 or public.norm_txt(c.area) = any (select public.norm_txt(x) from unnest(e.yacimientos) x))
             and (cardinality(e.puestos) = 0 or public.norm_txt(c.posicion) = any (select public.norm_txt(x) from unnest(e.puestos) x))
           end)
$$;

drop function if exists public.entrevistador_upsert(text, text, text, text[], text[], text[], text[]);
create function public.entrevistador_upsert(p_email text, p_nombre text, p_password text,
  p_sectores text[], p_yacimientos text[] default '{}', p_puestos text[] default '{}', p_subsectores text[] default '{}', p_sillas uuid[] default '{}')
 returns text language plpgsql security definer set search_path to ''
as $$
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
    if length(p_password) < 10 then raise exception 'La contraseña temporal debe tener al menos 10 caracteres'; end if;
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
end $$;
revoke all on function public.entrevistador_upsert(text, text, text, text[], text[], text[], text[], uuid[]) from public, anon;
grant execute on function public.entrevistador_upsert(text, text, text, text[], text[], text[], text[], uuid[]) to authenticated;
