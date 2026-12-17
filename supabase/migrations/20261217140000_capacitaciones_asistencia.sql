-- Registro de asistencia (cursos "Otros" cargados desde el formulario de asistencia):
-- fecha de asistencia de la persona y cantidad de días que firmó. Estado nuevo: 'asistio'.
alter table public.capacitacion_cursantes add column if not exists fecha date;
alter table public.capacitacion_cursantes add column if not exists dias int check (dias is null or dias >= 0);

create or replace view public.capacitacion_cursantes_dotacion with (security_barrier = true) as
  select c.id, c.capacitacion_id, c.nombre, c.asistencia, c.nota, c.estado,
    md5(((select s.sal from dotacion_sal s)) || c.dni) as clave, c.fecha, c.dias
  from capacitacion_cursantes c
  where es_dotacion();
