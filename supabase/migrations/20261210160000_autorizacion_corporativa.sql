-- Familiar o conocido en EFiS: requiere autorización corporativa (fecha) para pasar a examen médico.
-- Columna solo para RRHH: no se agrega a candidates_public ni a las funciones del supervisor.
alter table public.candidates add column if not exists autorizacion_corporativa date;

create or replace function public.tg_candidates_autorizacion()
returns trigger language plpgsql set search_path = '' as $$
declare
  bloqueadas text[] := array['examen_medico','apto','proximo_ingreso','ingresado'];
begin
  if coalesce(trim(new.vinculo_interno), '') <> ''
     and new.autorizacion_corporativa is null
     and new.stage = any(bloqueadas)
     and (tg_op = 'INSERT' or not (old.stage = any(bloqueadas)))
  then
    raise exception 'AUTORIZACION' using hint = 'Falta la autorización corporativa por vínculo interno';
  end if;
  return new;
end $$;

-- Nombre que ordena después de candidates_hitos_medico: corre con la etapa ya calculada por las fechas.
drop trigger if exists candidates_zautorizacion on public.candidates;
create trigger candidates_zautorizacion
  before insert or update on public.candidates
  for each row execute function public.tg_candidates_autorizacion();

revoke all on function public.tg_candidates_autorizacion() from public, anon;
