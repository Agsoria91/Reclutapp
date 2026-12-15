-- Postulaciones fuera de la app por ahora (criterio del usuario, 15/12/2026): el anónimo ya no puede
-- ver búsquedas, postularse ni subir CV. Los datos y las funciones quedan para volver a activarlo:
--   grant execute on function public.busquedas_publicadas(), public.postular(jsonb), public.puede_subir_cv_web(text),
--     public.confirmar_cv_web(uuid) to anon;
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('busquedas_publicadas', 'postular', 'puede_subir_cv_web', 'confirmar_cv_web')
  loop
    execute format('revoke execute on function %s from anon, public', f);
  end loop;
end $$;
