-- 1) Desde cuándo está la decisión actual (para el vencimiento de "en espera")
alter table public.evaluaciones add column if not exists decision_fecha date;
update public.evaluaciones set decision_fecha = fecha where decision is not null and decision_fecha is null;

create or replace function public.tg_evaluaciones_decision_fecha()
 returns trigger language plpgsql set search_path to ''
as $$
begin
  if new.decision is distinct from (case when tg_op = 'UPDATE' then old.decision end) then
    new.decision_fecha := case when new.decision is null then null else (now() at time zone 'America/Argentina/Buenos_Aires')::date end;
  elsif tg_op = 'UPDATE' then
    new.decision_fecha := old.decision_fecha;
  end if;
  return new;
end $$;
revoke all on function public.tg_evaluaciones_decision_fecha() from public, anon, authenticated;
drop trigger if exists evaluaciones_decision_fecha on public.evaluaciones;
create trigger evaluaciones_decision_fecha before insert or update on public.evaluaciones
  for each row execute function public.tg_evaluaciones_decision_fecha();

-- 2) Bandas de remuneración bruta por categoría del convenio (solo RRHH)
create table if not exists public.bandas_categoria (
  categoria text primary key check (categoria in ('Ingresante sin experiencia', 'Ayudante', 'Medio oficial', 'Oficial', 'Especializado')),
  minimo numeric check (minimo >= 0),
  maximo numeric check (maximo >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  check (minimo is null or maximo is null or minimo <= maximo)
);
alter table public.bandas_categoria enable row level security;
drop policy if exists bandas_staff on public.bandas_categoria;
create policy bandas_staff on public.bandas_categoria for all using (public.is_staff()) with check (public.is_staff());
revoke all on public.bandas_categoria from anon;
grant select, insert, update, delete on public.bandas_categoria to authenticated;
