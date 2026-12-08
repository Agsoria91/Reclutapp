-- Registro de uso de la app: quién entra (por rol) y a qué pantalla.
-- Sirve para medir "consultas evitadas" (Dirección y supervisores que miran la app en vez de preguntar).
-- Sin datos personales: solo el id de usuario, el rol y el nombre de la pantalla.

create table if not exists public.uso_app (
  id bigserial primary key,
  user_id uuid not null,
  rol text not null,
  pantalla text not null,
  dia date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  creado timestamptz not null default now()
);
create index if not exists uso_app_dia_idx on public.uso_app (dia);
create index if not exists uso_app_user_idx on public.uso_app (user_id, pantalla, creado desc);

alter table public.uso_app enable row level security;
drop policy if exists uso_app_select on public.uso_app;
create policy uso_app_select on public.uso_app for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.uso_app from anon, authenticated;

-- Registra una visita. Una misma pantalla del mismo usuario cuenta una vez cada 10 minutos.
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
revoke all on function public.registrar_uso(text) from public, anon;
grant execute on function public.registrar_uso(text) to authenticated;

-- Resumen para RRHH: visitas por día, usuario y pantalla.
create or replace function public.uso_resumen(p_dias int default 30)
 returns table (dia date, usuario text, rol text, pantalla text, visitas bigint)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select u.dia, public.nombre_de_usuario(u.user_id), u.rol, u.pantalla, count(*)
    from public.uso_app u
   where public.is_staff()
     and u.dia >= (now() at time zone 'America/Argentina/Buenos_Aires')::date - greatest(p_dias, 1)
   group by u.dia, u.user_id, u.rol, u.pantalla
$function$;
revoke all on function public.uso_resumen(int) from public, anon;
grant execute on function public.uso_resumen(int) to authenticated;
