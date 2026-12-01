import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisosSupervisor, cumplenEl, fechaCumple } from '../src/lib/avisosSupervisor.js';

const ev = (x) => ({ actitud: 4, ...x });
test('cumpleaños: 29/02 se toma el 28/02 en años no bisiestos', () => {
  assert.equal(fechaCumple('02-29', 2027), '2027-02-28');
  assert.equal(fechaCumple('02-29', 2028), '2028-02-29');
  assert.deepEqual(cumplenEl([{ nombre: 'B', cumple: '12-01' }, { nombre: 'A', cumple: '12-01' }, { nombre: 'C', cumple: '12-02' }], '2026-12-01').map((c) => c.nombre), ['A', 'B']);
});
test('avisos del supervisor', () => {
  const mis = [
    { id: 'a', stage: 'entrevista', en_entrevista: '2026-12-01', evaluacion: null },
    { id: 'b', stage: 'cv_recibido', en_entrevista: '2026-12-02', evaluacion: null },
    { id: 'c', stage: 'apto', evaluacion: ev({ revision: 'confirmada' }) },
    { id: 'd', stage: 'entrevista', evaluacion: ev({ decision: 'espera', decision_fecha: '2026-11-01' }) },
  ];
  const sillas = [{ stage: 'proximo_ingreso', fecha_ingreso: '2026-12-05' }, { stage: 'proximo_ingreso', fecha_ingreso: '2027-01-05' }];
  const r = avisosSupervisor({ mis, sillas, cumples: [{ nombre: 'X', cumple: '12-02' }], hoy: '2026-12-01', vistos: { nuevas: new Set(['a']) } });
  const m = Object.fromEntries(r.items.map(([k, n]) => [k, n]));
  assert.deepEqual(m, { 'sup-nuevas': 1, 'sup-hoy': 1, 'sup-manana': 1, 'sup-espera': 1, 'sup-revisadas': 1, 'sup-ingresos': 1 });
  assert.deepEqual(r.claves, { nuevas: ['b'], revisadas: ['c:confirmada'] });
  assert.equal(r.cumpleManana.length, 1);
  const r2 = avisosSupervisor({ mis, sillas: [], hoy: '2026-12-01', vistos: { nuevas: new Set(['a', 'b']), revisadas: new Set(['c:confirmada']) } });
  assert.ok(!r2.items.some(([k]) => k === 'sup-nuevas' || k === 'sup-revisadas'));
});
