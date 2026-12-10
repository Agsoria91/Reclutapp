-- La propuesta laboral se registra en avisos con canal 'descargado' o 'compartido',
-- pero el control solo aceptaba whatsapp / mail / omitido: el registro fallaba siempre.
alter table public.avisos drop constraint if exists avisos_canal_check;
alter table public.avisos add constraint avisos_canal_check
  check (canal = any (array['whatsapp', 'mail', 'omitido', 'descargado', 'compartido']));
