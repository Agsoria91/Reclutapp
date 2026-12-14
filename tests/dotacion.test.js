import { test } from 'node:test';
import assert from 'node:assert/strict';
import { totalesMeses, porDivision, revisarContraNomina, mapaPedido, etiquetaMes, mesAnterior, COMPARTIDO, SIN_DIVISION } from '../src/lib/dotacion.js';

const res = {
  cecos: [
    { mes: '2026-01-01', ceco: 'A', posiciones: 5, aprobadas: 5, personas: 4 },
    { mes: '2026-02-01', ceco: 'A', posiciones: 6, aprobadas: 5, personas: 5 },
    { mes: '2026-02-01', ceco: 'S', posiciones: 3, aprobadas: 3, personas: 3 },
    { mes: '2026-02-01', ceco: 'Z', posiciones: 2, aprobadas: 0, personas: 2 },
  ],
  pedido: [
    { mes: '2026-02-01', ceco: 'A', division: 'FORT', cantidad: 6 },
    { mes: '2026-02-01', ceco: 'S', division: 'SALA', cantidad: 1 },
    { mes: '2026-03-01', ceco: 'S', division: 'LT2E', cantidad: 2 },
    { mes: '2026-02-01', ceco: 'N', division: 'TLM', cantidad: 0 },
  ],
  movimientos: [{ mes: '2026-01-01', ingresos: null, bajas: null, rotaciones: null }, { mes: '2026-02-01', ingresos: 6, bajas: 0, rotaciones: 1 }],
};

test('totalesMeses suma por mes, agrega lo pedido y los movimientos', () => {
  const [ene, feb] = totalesMeses(res);
  assert.deepEqual([ene.mes, ene.posiciones, ene.personas, ene.vacantes, ene.pedido, ene.ingresos], ['2026-01-01', 5, 4, 1, null, null]);
  assert.deepEqual([feb.posiciones, feb.personas, feb.pedido, feb.ingresos, feb.rotaciones], [11, 10, 7, 6, 1]);
  assert.equal(totalesMeses(res).length, 2, 'marzo solo tiene pedido: no se muestra');
});

test('porDivision: CECO compartido y CECO sin división van aparte', () => {
  const filas = porDivision(res, '2026-02-01');
  const d = Object.fromEntries(filas.map((f) => [f.division, f]));
  assert.deepEqual([d.FORT.pedido, d.FORT.personas], [6, 5]);
  assert.deepEqual([d[COMPARTIDO].pedido, d[COMPARTIDO].personas, d[COMPARTIDO].cecos[0].divisiones.sort()], [1, 3, ['LT2E', 'SALA']]);
  assert.deepEqual([d[SIN_DIVISION].pedido, d[SIN_DIVISION].personas], [0, 2]);
  assert.equal(d.TLM, undefined, 'pedido 0 y sin personas no aparece');
  assert.equal(filas.at(-1).division, SIN_DIVISION);
  const ene = porDivision(res, '2026-01-01');
  assert.equal(ene[0].pedido, null, 'sin consolidado ese mes');
  assert.equal(ene[0].personas, 4);
});

test('revisarContraNomina: CECO faltante, distinto y personas fuera del archivo', () => {
  const filas = [
    { ocupada: true, dni: '111', ceco: 'EFF-1' }, { ocupada: true, dni: '222', ceco: 'EFF-2' },
    { ocupada: true, dni: '333', ceco: 'EFF-3', operacion: 'FDP' }, { ocupada: false, dni: null, ceco: 'EFF-4' },
  ];
  const nomina = [
    { id: 1, nombre: 'Demo Uno', dni: '111', ceco: 'eff-1' }, { id: 2, nombre: 'Demo Dos', dni: '22.2', ceco: null },
    { id: 3, nombre: 'Demo Tres', dni: '333', ceco: 'EFF-9' }, { id: 4, nombre: 'Demo Cuatro', dni: '444', ceco: null },
    { id: 5, nombre: 'Demo Baja', dni: '111', ceco: null, estado: 'baja' },
  ];
  const r = revisarContraNomina(filas, nomina);
  assert.equal(r.enSap, 3);
  assert.equal(r.enApp, 3);
  assert.deepEqual(r.faltaCeco, [{ id: 2, nombre: 'Demo Dos', ceco: 'EFF-2' }]);
  assert.deepEqual(r.cecoDistinto.map((x) => [x.id, x.app, x.sap]), [[3, 'EFF-9', 'EFF-3']]);
});

test('ayudas de meses y pedido', () => {
  assert.equal(etiquetaMes('2026-12-01'), 'Dic-26');
  assert.equal(mesAnterior('2026-01-01'), '2025-12-01');
  assert.equal(mapaPedido(res.pedido).get('2026-02-01|A'), 6);
});
