-- Plan de capacitación LT2E: matriz de competencias por especialidad y nivel, tipo de curso
-- (Adicional competencias LT2E / Otros), horas y lugar, participantes del programa y seguimiento
-- por persona y curso de la matriz (reemplaza la planilla "Seguimiento de participantes").

-- ---------------------------------------------------------------- matriz
create table if not exists public.capacitacion_matriz (
  id bigserial primary key,
  especialidad text not null,
  nivel int not null check (nivel between 1 and 3),
  capacitacion text not null,
  orden int not null default 0,
  unique (especialidad, capacitacion)
);
alter table public.capacitacion_matriz enable row level security;
create policy capacitacion_matriz_leer on public.capacitacion_matriz for select to authenticated using (public.is_staff() or public.es_dotacion() or public.es_ot());
create policy capacitacion_matriz_staff on public.capacitacion_matriz for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.capacitacion_matriz from public, anon;
grant select, insert, update, delete on public.capacitacion_matriz to authenticated;
revoke all on sequence public.capacitacion_matriz_id_seq from public, anon;
grant usage on sequence public.capacitacion_matriz_id_seq to authenticated;

insert into public.capacitacion_matriz (especialidad, nivel, capacitacion, orden) values
('Eléctrico', 1, 'AEA 95904 (BA4) - Esquema Habilitación Eléctrica', 1),
('Eléctrico', 1, 'Mantenimiento - Electricidad Nivel 2', 2),
('Eléctrico', 1, 'Mantenimiento - Electricidad nivel 1', 3),
('Eléctrico', 1, 'SOLAR: PGM Titan 130 O&M Principles', 4),
('Eléctrico', 1, 'SOLAR: Turbotronic 6 Control Systems', 5),
('Eléctrico', 1, 'UTN / IAPG: Certificación de Oficio', 6),
('Eléctrico', 2, 'AEA 95905 (BA5) - Esquema Habilitación Eléctrica', 7),
('Eléctrico', 2, 'DLV / Ing. Aplicada / ITP: Protecciones Eléctricas', 8),
('Eléctrico', 2, 'SOLAR: Analytical Troubleshooting', 9),
('Eléctrico', 3, 'Certificaciones Fabricantes Eléctricos (Schneider/KMT/WEG/ABB/Emerson)', 10),
('Eléctrico', 3, 'NFPA 70E y NFPA 70B - Seguridad Eléctrica', 11),
('Eléctrico', 3, 'PT15 Procedimiento técnico 15 CAMMESA', 12),
('Eléctrico', 3, 'WAUKESHA: GET / ESM / OVH', 13),
('Instrumentos', 1, 'IAPG: Certificación de Oficio Instrumentación Industria', 14),
('Instrumentos', 1, 'Instrumento & Sistema de Control - nivel 1', 15),
('Instrumentos', 1, 'Instrumento & Sistema de Control - nivel 2', 16),
('Instrumentos', 2, 'INTI / ULACal: Metrología e Instrumentación - ISO 17025', 17),
('Instrumentos', 2, 'UTN: Instrumentación Avanzada', 18),
('Instrumentos', 3, 'ARIEL: Mechanic Level 1', 19),
('Instrumentos', 3, 'ARIEL: Mechanic Level 2', 20),
('Instrumentos', 3, 'IAPG: Medición Fiscal de Gas y Líquidos', 21),
('Instrumentos', 3, 'Rockwell / Racklatina: Studio 5000 / Factory Talk Machine Edition', 22),
('Instrumentos', 3, 'Sistemas de Control y Seguridad', 23),
('Instrumentos', 3, 'TÜV Rheinland / ISA: CCST o SIS', 24),
('Instrumentos', 3, 'WAUKESHA: GET / ESM / OVH', 25),
('Instrumentos', 3, 'WEG: Mantenimiento de Motores Eléctricos', 26),
('Mecánico', 1, 'Fabricante de Válvulas: Clasificación y Tipos', 27),
('Mecánico', 1, 'Mecánica Nivel 1', 28),
('Mecánico', 1, 'Mecánica Nivel 2', 29),
('Mecánico', 1, 'UTN Certificación - Oficial de Mantenimiento Mecánico', 30),
('Mecánico', 1, 'WORKLIFT / Sullair: Izaje y Operación Grúas', 31),
('Mecánico', 2, 'DR. Lantos Lab: Fundamentos de Lubricación FML-MLT/MLA I', 32),
('Mecánico', 2, 'FlowServe: Sellos Mecánicos', 33),
('Mecánico', 2, 'HYTORC: Bridado Seguro', 34),
('Mecánico', 2, 'JIT: Uso y Mantenibilidad de Equipos de Engrase', 35),
('Mecánico', 2, 'John Crane: Sellos Mecánicos', 36),
('Mecánico', 2, 'MMA: O&M de Válvulas (Armaduras, BBSs) y Grasas', 37),
('Mecánico', 2, 'SKF: Alineación de Ejes de Precisión (Sistema Láser)', 38),
('Mecánico', 2, 'SKF: Análisis de Vibraciones Nivel I (ISO 18436-2)', 39),
('Mecánico', 2, 'SKF: Balanceo', 40),
('Mecánico', 2, 'SKF: Montaje y Desmontaje de Rodamientos', 41),
('Mecánico', 2, 'SKF: Termografía Nivel I (ISO 18436-7)', 42),
('Mecánico', 2, 'UTN Mecánica para la Industria Petrolera (Compresores, Bombas y Sellos)', 43),
('Mecánico', 3, 'Certificación ASME Section IX - Soldador', 44),
('Mecánico', 3, 'Fabricante de Válvulas: Mantenimiento y Reparación', 45),
('Mecánico', 3, 'Faro Integrity/MMA: Válvulas Críticas HIPPS/VSS/ESDV', 46),
('Mecánico', 3, 'SKF: Análisis de Causa Raíz', 47),
('Mecánico', 3, 'SKF: Análisis de Vibraciones Nivel II (ISO 18436-2)', 48),
('Mecánico', 3, 'SKF: Optimización de Repuestos e Inventarios', 49),
('Mecánico', 3, 'Videoscopia', 50),
('Mecánico', 3, 'WAUKESHA: GET / ESM / OVH', 51),
('Plantas', 1, 'Operador Integral de Plantas - Nivel 1', 52),
('Plantas', 2, 'Bombas Dosificadoras: O&M y Diagnóstico (Dosisur)', 53),
('Plantas', 2, 'Operador Integral de Plantas - Nivel 2', 54),
('Plantas', 2, 'PI Vision: Análisis de Variables y Tendencias', 55),
('Plantas', 2, 'IAPG: Certificación de Oficios', 56),
('Plantas', 3, 'Inducción a la Seguridad de Procesos', 57),
('Plantas', 3, 'Introducción Zafiro', 58),
('Plantas', 3, 'SCADA', 59),
('Recorredor de Producción', 1, 'Recorredor de Producción - Nivel 1', 60),
('Recorredor de Producción', 2, 'Bombas Dosificadoras: O&M y Diagnóstico (Dosisur)', 61),
('Recorredor de Producción', 2, 'JIT: Uso y Mantenibilidad de Equipos de Engrase', 62),
('Recorredor de Producción', 2, 'MMA: O&M de Válvulas (Armaduras, BBSs) y Grasas', 63),
('Recorredor de Producción', 2, 'PI Vision: Análisis de Variables y Tendencias', 64),
('Recorredor de Producción', 2, 'Recorredor de Producción - Nivel 2', 65),
('Recorredor de Producción', 3, 'Gas Lift', 66),
('Recorredor de Producción', 3, 'Inducción a la Seguridad de Procesos', 67),
('Recorredor de Producción', 3, 'Introducción Zafiro', 68),
('Recorredor de Producción', 3, 'IAPG: Certificación de Oficios', 69)
on conflict (especialidad, capacitacion) do nothing;

-- ---------------------------------------------------------------- cursos
alter table public.capacitaciones
  add column if not exists tipo text not null default 'otros' check (tipo in ('competencias', 'otros')),
  add column if not exists especialidad text,
  add column if not exists matriz_id bigint references public.capacitacion_matriz (id) on delete set null,
  add column if not exists horas numeric check (horas is null or horas >= 0),
  add column if not exists lugar text;

-- Los cursos ya cargados son del plan LT2E: se vinculan con su curso de la matriz.
with v(programa, nivel, esp, cap, lugar) as (values
  ('Instrumentos y Sistemas de Control', 1, 'Instrumentos', 'Instrumento & Sistema de Control - nivel 1', 'UTN Cutral Co'),
  ('Instrumentos y Sistemas de Control', 2, 'Instrumentos', 'Instrumento & Sistema de Control - nivel 2', 'UTN Cutral Co'),
  ('Mantenimiento Eléctrico', 1, 'Eléctrico', 'Mantenimiento - Electricidad nivel 1', 'RDLS / Cutral Co'),
  ('Mantenimiento Mecánico', 1, 'Mecánico', 'Mecánica Nivel 1', 'RDLS / Cutral Co'),
  ('Operador Integral de Planta Pre-PEM', 1, 'Plantas', 'Operador Integral de Plantas - Nivel 1', 'RDLS / Cutral Co'),
  ('Recorredor de Producción', 1, 'Recorredor de Producción', 'Recorredor de Producción - Nivel 1', 'RDLS / Cutral Co'))
update public.capacitaciones c set tipo = 'competencias', especialidad = v.esp, lugar = coalesce(c.lugar, v.lugar),
       matriz_id = (select m.id from public.capacitacion_matriz m where m.especialidad = v.esp and m.capacitacion = v.cap)
  from v where c.programa = v.programa and c.nivel = v.nivel and c.matriz_id is null;

-- Próximos cursos del cronograma LT2E (sin cursantes todavía).
insert into public.capacitaciones (programa, area, nivel, edicion, fecha_inicio, fecha_fin, tipo, especialidad, matriz_id, lugar, nota_min, asistencia_min)
select x.programa, 'Mantenimiento', 2, 1, x.ini, x.fin, 'competencias', x.esp,
       (select m.id from public.capacitacion_matriz m where m.especialidad = x.esp and m.capacitacion = x.cap), 'RDLS / Cutral Co', 70, 100
  from (values ('Mantenimiento Eléctrico', date '2027-01-13', date '2027-01-29', 'Eléctrico', 'Mantenimiento - Electricidad Nivel 2'),
               ('Mantenimiento Mecánico', date '2027-02-02', date '2027-03-02', 'Mecánico', 'Mecánica Nivel 2')) x(programa, ini, fin, esp, cap)
on conflict (programa, nivel, edicion) do nothing;

-- ---------------------------------------------------------------- participantes y seguimiento (solo RRHH)
create table if not exists public.capacitacion_participantes (
  id bigserial primary key,
  dni text not null unique,
  nombre text,
  especialidad text not null,
  nivel_objetivo int not null default 1 check (nivel_objetivo between 1 and 3),
  estado text not null default 'activo' check (estado in ('activo', 'pausa', 'baja', 'finalizado')),
  observaciones text,
  updated_at timestamptz not null default now()
);
create table if not exists public.capacitacion_seguimiento (
  id bigserial primary key,
  dni text not null,
  matriz_id bigint not null references public.capacitacion_matriz (id) on delete cascade,
  estado text not null check (estado in ('pendiente', 'inscripto', 'en curso', 'cumplida', 'vencida', 'no aplica')),
  fecha date,
  vencimiento date,
  proveedor text,
  observaciones text,
  updated_at timestamptz not null default now(),
  unique (dni, matriz_id)
);
create index if not exists capacitacion_seguimiento_dni_idx on public.capacitacion_seguimiento (dni);
alter table public.capacitacion_participantes enable row level security;
alter table public.capacitacion_seguimiento enable row level security;
create policy capacitacion_participantes_staff on public.capacitacion_participantes for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy capacitacion_participantes_ot on public.capacitacion_participantes for select to authenticated using (public.es_ot());
create policy capacitacion_seguimiento_staff on public.capacitacion_seguimiento for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy capacitacion_seguimiento_ot on public.capacitacion_seguimiento for select to authenticated using (public.es_ot());
revoke all on public.capacitacion_participantes, public.capacitacion_seguimiento from public, anon;
grant select, insert, update, delete on public.capacitacion_participantes, public.capacitacion_seguimiento to authenticated;
revoke all on sequence public.capacitacion_participantes_id_seq, public.capacitacion_seguimiento_id_seq from public, anon;
grant usage on sequence public.capacitacion_participantes_id_seq, public.capacitacion_seguimiento_id_seq to authenticated;

-- Lectores con permiso Dotación: la misma clave que la Nómina (nunca el DNI).
create or replace view public.capacitacion_participantes_dotacion with (security_barrier = true) as
  select p.id, p.nombre, p.especialidad, p.nivel_objetivo, p.estado,
         md5((select s.sal from public.dotacion_sal s) || p.dni) clave
    from public.capacitacion_participantes p where public.es_dotacion();
create or replace view public.capacitacion_seguimiento_dotacion with (security_barrier = true) as
  select g.id, g.matriz_id, g.estado, g.fecha, g.vencimiento, g.proveedor,
         md5((select s.sal from public.dotacion_sal s) || g.dni) clave
    from public.capacitacion_seguimiento g where public.es_dotacion();
revoke all on public.capacitacion_participantes_dotacion, public.capacitacion_seguimiento_dotacion from public, anon;
grant select on public.capacitacion_participantes_dotacion, public.capacitacion_seguimiento_dotacion to authenticated;
