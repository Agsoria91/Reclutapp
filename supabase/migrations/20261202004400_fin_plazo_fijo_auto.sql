-- Fin de plazo fijo automático (convenio PP): si al ingresar no tiene fecha, se completa con el
-- criterio de RRHH: fin del tercer mes contando el mes de ingreso (08/10 → 31/12; 01/12 → 28/02).
-- Solo al dar de alta o al cambiar la fecha de ingreso; nunca pisa una fecha cargada ni completa
-- si el primer plazo ya venció (puede estar renovado o efectivo). Si se borra a mano, queda vacía.
create or replace function public.tg_nomina_fin_pf()
returns trigger language plpgsql set search_path = ''
as $$
declare v date;
begin
  if new.fin_pf is null and new.fecha_ingreso is not null and coalesce(new.encuadre, '') = 'PP'
     and coalesce(new.estado, 'activo') = 'activo'
     and (tg_op = 'INSERT' or new.fecha_ingreso is distinct from old.fecha_ingreso) then
    v := (date_trunc('month', new.fecha_ingreso) + interval '3 months' - interval '1 day')::date;
    if v >= current_date then new.fin_pf := v; end if;
  end if;
  return new;
end $$;
drop trigger if exists tg_nomina_fin_pf on public.nomina;
create trigger tg_nomina_fin_pf before insert or update of fecha_ingreso on public.nomina
  for each row execute function public.tg_nomina_fin_pf();
