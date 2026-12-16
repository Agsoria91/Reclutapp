-- Planilla de novedades 2026: "VIANDA PARO PLANTA" (va a 1612 Viandas junto con VIANDA; verificado con el AR44 de noviembre 2026).
alter table public.nov_dias add column if not exists vianda_paro numeric;
