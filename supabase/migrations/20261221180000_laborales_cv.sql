-- Laborales: acceso de solo lectura al CV adjunto del candidato (pedido del usuario).
-- Relaciones Laborales hace reportes de avance y necesita leer el CV; el CV trae datos
-- personales, pero es una decisión expresa del usuario para este rol. Se suma cv_path a la
-- vista candidates_laborales y una política de lectura del bucket 'cvs' (NO 'postulaciones':
-- Laborales no ve postulaciones). Sigue sin poder escribir: la política es solo SELECT.

-- Recrear la vista con cv_path al final de la lista blanca (el resto, sin cambios).
drop view if exists public.candidates_laborales;
create view public.candidates_laborales with (security_barrier) as
  select c.id, c.nombre, c.area, c.servicio, c.subsector, c.posicion, c.procedencia,
         c.localidad, c.provincia, c.stage, c.cv_recibido, c.en_entrevista, c.entrevista_ok,
         c.validacion_rrll, c.ok_rrll, c.epo, c.aptitud_recibida, c.listo_ingreso,
         c.fecha_ingreso, c.fecha_baja, c.cancelado, c.motivos_baja, c.created_origen,
         c.cv_path
    from public.candidates c
   where public.es_laborales();
revoke all on public.candidates_laborales from public, anon;
grant select on public.candidates_laborales to authenticated;

-- CV de candidatos: lectura para Laborales (solo el bucket 'cvs', solo SELECT).
drop policy if exists cvs_laborales_select on storage.objects;
create policy cvs_laborales_select on storage.objects for select to authenticated
  using (bucket_id = 'cvs' and public.es_laborales());
