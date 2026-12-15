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

import { filtrarRes, opcionesDim, periodo, movimientosPeriodo, personasPeriodo, pasaFiltros } from '../src/lib/dotacion.js';
import { movimientos } from '../src/lib/nominaMensual.js';

test('filtros: yacimiento recorta posiciones, personas y lo pedido por CECO', () => {
  const r = { cecos: [
    { mes: '2026-02-01', ceco: 'A', yacimiento: 'FDP', posiciones: 4, aprobadas: 4, personas: 3 },
    { mes: '2026-02-01', ceco: 'A', yacimiento: 'LT2E', posiciones: 1, aprobadas: 1, personas: 1 },
    { mes: '2026-02-01', ceco: 'B', yacimiento: 'LT2E', posiciones: 2, aprobadas: 2, personas: 2 },
  ], pedido: [{ mes: '2026-02-01', ceco: 'A', division: 'FORT', cantidad: 5 }, { mes: '2026-02-01', ceco: 'B', division: 'LT2E', cantidad: 3 }], movimientos: [] };
  const f = { yacimiento: new Set(['LT2E']) };
  const [t] = totalesMeses(filtrarRes(r, f));
  assert.deepEqual([t.posiciones, t.personas, t.pedido], [3, 3, 8]);
  assert.equal(porDivision(r, '2026-02-01').find((d) => d.division === 'FORT').personas, 4, 'suma las filas del mismo CECO');
  assert.deepEqual(opcionesDim(r, '2026-02-01', {}, 'yacimiento'), [['FDP', 3], ['LT2E', 3]]);
  assert.equal(pasaFiltros({ yacimiento: null }, { yacimiento: new Set(['Sin dato']) }), true);
});

test('periodo: sin elección es el último mes; con elección, corte y mes base', () => {
  const c = ['2026-01-01', '2026-02-01', '2026-03-01'];
  assert.deepEqual(periodo(c, []), { meses: ['2026-03-01'], corte: '2026-03-01', base: '2026-02-01', elegido: false });
  const p = periodo(c, ['2026-03-01', '2026-02-01', '2027-01-01']);
  assert.deepEqual([p.meses, p.corte, p.base], [['2026-02-01', '2026-03-01'], '2026-03-01', '2026-01-01']);
  assert.equal(periodo(c, ['2026-01-01']).base, null);
});

test('movimientos y personas del período, con filtros', () => {
  const f = (mes, dni, ceco, yac) => ({ mes, dni, nombre: `P${dni}`, ceco, yacimiento: yac, ocupada: true });
  const porMes = new Map([
    ['2026-01-01', [f('2026-01-01', '1', 'A', 'FDP'), f('2026-01-01', '2', 'A', 'FDP'), f('2026-01-01', '3', 'B', 'LT2E')]],
    ['2026-02-01', [f('2026-02-01', '1', 'B', 'LT2E'), f('2026-02-01', '3', 'B', 'LT2E'), f('2026-02-01', '4', 'A', 'FDP')]],
  ]);
  const per = periodo([...porMes.keys()], ['2026-02-01']);
  const mv = movimientosPeriodo(porMes, per.meses, null, {}, movimientos);
  assert.deepEqual(mv.map((m) => m.tipo).sort(), ['baja', 'ingreso', 'rotacion']);
  const soloLt = movimientosPeriodo(porMes, per.meses, null, { yacimiento: new Set(['LT2E']) }, movimientos);
  assert.deepEqual(soloLt.map((m) => m.tipo), ['rotacion'], 'la rotación entra por el destino');
  const ps = personasPeriodo(porMes, per, {});
  assert.deepEqual(ps.map((p) => [p.dni, p.situacion]), [['1', 'sigue'], ['2', 'salida'], ['3', 'sigue'], ['4', 'ingreso']]);
});

test('movimientosManuales: toma el valor previo, ignora SAP y fuera del período', async () => {
  const { movimientosManuales } = await import('../src/lib/dotacion.js');
  const porMes = new Map([
    ['2026-10-01', [{ dni: '1', nombre: 'Persona A', ocupada: true, yacimiento: 'FDP', sector: 'Planta' }]],
    ['2026-11-01', [{ dni: '1', nombre: 'Persona A', ocupada: true, yacimiento: 'LT2E', sector: 'Planta' }]],
  ]);
  const aj = [
    { dni: '1', campo: 'yacimiento', desde: '2026-11-01', valor: 'LT2E', origen: 'manual', nota: 'Rotación' },
    { dni: '1', campo: 'sector', desde: '2026-11-01', valor: 'X', origen: 'sap' },
    { dni: '1', campo: 'sector', desde: '2026-09-01', valor: 'Y', origen: 'manual' },
  ];
  const r = movimientosManuales(aj, porMes, ['2026-11-01'], {});
  assert.equal(r.length, 1);
  assert.equal(r[0].previo, 'FDP'); assert.equal(r[0].valor, 'LT2E'); assert.equal(r[0].nombre, 'Persona A');
  const f = { yacimiento: new Set(['TLM']), sector: new Set(), encuadre: new Set(), gerencia: new Set() };
  assert.equal(movimientosManuales(aj, porMes, ['2026-11-01'], f).length, 0);
});
