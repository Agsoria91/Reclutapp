-- Tabla salarial del convenio 644/12 por vigencia (paritaria), categoría y diagrama; reemplaza a las bandas manuales.
-- Título II = letras (Mantenimiento y Producción); Título III = números romanos (Servicios Especiales).
-- Los montos NO van en el repositorio: se cargan desde la app (Centro de control) y quedan solo en la base.
drop table if exists public.bandas_categoria;

create table if not exists public.tabla_salarial (
  vigencia date not null,
  titulo text not null check (titulo in ('II', 'III')),
  categoria text not null,
  diagrama text not null check (diagrama in ('5x2', '1x1_24', '1x1_12', '2x1_12', '2x1_24')),
  bruto numeric check (bruto > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (vigencia, titulo, categoria, diagrama)
);
alter table public.tabla_salarial enable row level security;
drop policy if exists tabla_salarial_staff on public.tabla_salarial;
create policy tabla_salarial_staff on public.tabla_salarial for all using (public.is_staff()) with check (public.is_staff());
revoke all on public.tabla_salarial from anon;
grant select, insert, update, delete on public.tabla_salarial to authenticated;

-- Puesto de convenio → categoría (planilla "Referencia Categorías")
create table if not exists public.puestos_convenio (
  puesto text primary key,
  categoria text not null,
  titulo text not null check (titulo in ('II', 'III'))
);
alter table public.puestos_convenio enable row level security;
drop policy if exists puestos_convenio_staff on public.puestos_convenio;
create policy puestos_convenio_staff on public.puestos_convenio for all using (public.is_staff()) with check (public.is_staff());
revoke all on public.puestos_convenio from anon;
grant select, insert, update, delete on public.puestos_convenio to authenticated;

-- La entrevista de RRHH define el puesto de convenio y el diagrama a comparar (si el candidato no tiene silla)
alter table public.evaluaciones add column if not exists puesto_convenio text, add column if not exists diagrama text;

-- Un mismo puesto puede estar en los dos títulos (p. ej. "Ingresante (sin experiencia)")
alter table public.puestos_convenio drop constraint if exists puestos_convenio_pkey;
alter table public.puestos_convenio add primary key (puesto, titulo);
