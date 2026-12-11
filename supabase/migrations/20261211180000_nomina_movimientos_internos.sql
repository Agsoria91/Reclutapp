-- Movimientos internos (11/12/2026): la Nómina quedaba con el yacimiento y la POS anteriores.
-- Corrección de datos puntual aplicada directamente en la base (8 personas, 3 POS según el maestro SAP).
-- Los identificadores no se guardan en el repositorio; el estado anterior quedó en
-- respaldo.nomina_mov_internos_20261211. Acá solo queda la parte general:
update public.nomina set yacimiento = 'LT1N' where yacimiento = 'LTN 1';
