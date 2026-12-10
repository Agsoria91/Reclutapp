-- Autorización corporativa: el vínculo interno solo etiqueta; la fecha se exige recién al pasar a Próximo ingreso.
create or replace function public.tg_candidates_autorizacion()
returns trigger language plpgsql set search_path = '' as $$
declare
  bloqueadas text[] := array['proximo_ingreso','ingresado'];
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
