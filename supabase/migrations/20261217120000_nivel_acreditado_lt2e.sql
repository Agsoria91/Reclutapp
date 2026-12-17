-- Adicional por nivel de competencia (acuerdo LT2E, homologado 26/11/2026).
-- Nivel acreditado a mano por RRHH: null = automático (sale del seguimiento de Capacitaciones),
-- 0 = sin adicional, 1 a 3 = Básico, Intermedio, Avanzado.
alter table public.capacitacion_participantes
  add column if not exists nivel_acreditado smallint check (nivel_acreditado between 0 and 3);

create or replace view public.capacitacion_participantes_dotacion with (security_barrier = true) as
  select id, nombre, especialidad, nivel_objetivo, estado,
    md5(((select s.sal from dotacion_sal s)) || dni) as clave,
    nivel_acreditado
  from capacitacion_participantes p
  where es_dotacion();
