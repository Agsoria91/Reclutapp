import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cantidades, filasEnvio, totales, comparar, excelAR44, partirNombre } from '../src/lib/envioLiquidaciones.js';

const dias = [
  { fecha: '2024-12-25', h50: 4, fer: 12, vianda: 1, vianda_extra: 1, vianda_acuerdo_pp: 1, pasiva: 1 },
  { fecha: '2025-01-02', h50: 2.5, noc: 8, noc50: 1, viaje: 2, art8: 1 },
];

test('suma las cantidades del período por código SAP', () => {
  const c = cantidades(dias);
  assert.equal(c['1703'], 6.5);
  assert.equal(c['1716'], 12);
  assert.equal(c['1713'], 8);
  assert.equal(c['309A'], 2); // vianda extra + vianda acuerdo (PP)
  assert.equal(c['3255'], 1);
  assert.equal(c['1070'], 1);
});

test('arma las filas con los datos de la Nómina y el formato AR44', () => {
  const nom = new Map([['n1', { dni: '30111222', fecha_ingreso: '2020-03-01', encuadre: 'PP', yacimiento: 'FDP' }]]);
  const f = filasEnvio([{ nro_pers: '80001', nombre: 'Ficticio, Ana', nomina_id: 'n1', dias }], nom);
  assert.equal(f[0].apellido, 'Ficticio');
  assert.equal(f[0].nombres, 'Ana');
  assert.equal(f[0].encuadre, 'Privados');
  const x = excelAR44(f);
  assert.equal(x.cab[0], 'ID LOC');
  assert.equal(x.cab[7], '1703 - HORAS EXTRAS AL 50%');
  assert.equal(x.rows[0][4], '01/03/2020');
  assert.equal(x.rows[0][7], 6.5);
  assert.equal(x.rows[0].length, x.cab.length);
  assert.deepEqual(partirNombre('Sin coma'), ['Sin coma', '']);
});

test('compara contra el período anterior', () => {
  const t = totales([{ cant: cantidades(dias) }]);
  const c = comparar(t, { 1703: 5, 1716: 0 });
  const h50 = c.find((x) => x.cod === '1703');
  assert.equal(h50.pct, 30);
  assert.equal(c.find((x) => x.cod === '1716').pct, null);
});

test('formato 2026: viandas suman la de paro de planta y campamento sale del desarraigo al 20 %', async () => {
  const { cantidades } = await import('../src/lib/envioLiquidaciones.js');
  const c = cantidades([{ vianda: 1, vianda_paro: 1, desarraigo20: 1 }, { vianda: 1, campamento: 1 }]);
  assert.equal(c['1612'], 3);
  assert.equal(c['3244'], 2);
});
