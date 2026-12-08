-- Permite excluir del registro de uso a un usuario de RRHH (por ejemplo, quien administra la app,
-- para que su uso intensivo no distorsione la medición). Se marca en staff.excluir_uso.
alter table public.staff add column if not exists excluir_uso boolean not null default false;

create or replace function public.registrar_uso(p_pantalla text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_rol text;
begin
  if v_uid is null or p_pantalla is null or p_pantalla !~ '^[a-z]{2,30}$' then return; end if;
  if exists (select 1 from public.staff s where lower(s.email) = lower(auth.jwt() ->> 'email') and s.excluir_uso) then return; end if;
  v_rol := case
    when public.is_staff() then 'rrhh'
    when public.es_entrevistador() then 'supervisor'
    when public.es_facilitador() then 'facilitador'
    when public.puede_leer() then 'lectura'
  end;
  if v_rol is null then return; end if;
  if exists (select 1 from public.uso_app
              where user_id = v_uid and pantalla = p_pantalla and creado > now() - interval '10 minutes') then
    return;
  end if;
  insert into public.uso_app (user_id, rol, pantalla) values (v_uid, v_rol, p_pantalla);
end
$function$;
