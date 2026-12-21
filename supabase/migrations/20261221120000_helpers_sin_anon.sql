-- Revisión de seguridad 21/12/2026 (prueba de penetración desde el link público).
-- Resultado: el anónimo no puede leer ni escribir nada; todo dio "permiso denegado".
-- Único retoque de defensa en profundidad: cuatro ayudantes de texto puro y hoy_ar()
-- quedaban ejecutables por el anónimo (no leen datos, pero contra la regla "nada para anon").
-- No se llaman desde el navegador: solo los usan triggers y otras funciones (que corren
-- como el dueño o como el usuario logueado), así que se mantiene el permiso a authenticated
-- y service_role y se le saca al anónimo.
do $$
declare f text;
begin
  for f in
    select p.oid::regprocedure::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('canon_sector', 'es_correo_corporativo', 'norm_txt', 'stage_from_text', 'hoy_ar')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
