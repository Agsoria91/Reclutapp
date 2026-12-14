import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerNominaMensual, esNombre, movimientos, historialPersona, resumenMeses, lectura } from '../src/lib/nominaMensual.js';

const CAB = ['ANIO_NATURAL_MES', 'POSICION', 'DESCRIPCION_POSICION', 'DESCRIPCION_FUNCION', 'ID_META_4', 'OBJETO_DE_IMPUTACION', 'PERSONA', 'DESCRIPCION_PERSONA', 'OPERACION_DETALLE', 'EA', 'RELEVO'];
// 45992 = 01/12/2025 como número de serie de Excel
const hoja = (filas) => [{ nombre: 'Qs', filas: [] }, { nombre: 'BASE', filas: [CAB, ...filas] }];

test('lee la hoja BASE: mes, ocupadas por DNI y nombre, vacantes', () => {
  const r = leerNominaMensual(hoja([
    [45992, '3392801', 'Operador', 'Operador de campo', 'DU30111222 ', 'eff-fp0905', '254800', 'Persona Demo Uno', 'FDP', 'SI', 'NO RELEVO'],
    [45992, '3392802', 'Operador', null, 'DU30111333', 'EFF-FP0905', null, 'Persona Demo Dos', 'FDP', 'APROBADA', 'SI RELEVO'],
    [45992, '3392803', 'Operador', null, 'Vacante', 'EFF-FP0905', 'Vacante1', 'Vacante', 'FDP', 'NO - SOLAPAMIENTO', null],
    [45992, '3392804', 'Operador', null, 'DU30111444', 'EFF-FP0905', null, null, 'FDP', 'SI', null],
  ]), 'ESTRUCTURA_PRINCIPAL (Base) 12-2025.xlsx');
  assert.equal(r.mes, '2025-12-01');
  assert.equal(r.filas.length, 4);
  assert.equal(r.ocupadas, 2);
  assert.equal(r.vacantes, 2);
  const [a, b, c, d] = r.filas;
  assert.deepEqual([a.dni, a.nro_pers, a.ceco, a.funcion, a.relevo, a.aprobada], ['30111222', '254800', 'EFF-FP0905', 'Operador de campo', false, true]);
  assert.deepEqual([b.dni, b.nro_pers, b.funcion, b.relevo], ['30111333', null, 'Operador', true]);
  assert.equal(c.ocupada, false); assert.equal(c.aprobada, false); assert.equal(c.dni, null);
  assert.equal(d.ocupada, false, 'DNI sin nombre no es una persona');
});

test('sin columna de mes toma el del nombre del archivo; sin hoja BASE avisa', () => {
  const r = leerNominaMensual([{ nombre: 'BASE', filas: [['POSICION', 'OBJETO_DE_IMPUTACION', 'ID_META_4', 'DESCRIPCION_PERSONA'], ['1', 'X', 'DU1', 'Ana Demo']] }], 'Base 03-2026.xlsx');
  assert.equal(r.mes, '2026-03-01');
  assert.throws(() => leerNominaMensual([{ nombre: 'Hoja1', filas: [['A']] }], 'x.xlsx'), /hoja BASE/);
});

test('esNombre descarta vacantes y textos sueltos', () => {
  assert.equal(esNombre('Demo, Persona'), true);
  assert.equal(esNombre('Vacante'), false);
  assert.equal(esNombre('??'), false);
  assert.equal(esNombre(''), false);
});

const f = (mes, dni, ceco, funcion = 'Operador', posicion = '1') => ({ mes, dni, ceco, funcion, posicion, ocupada: true, nombre: 'Demo ' + dni, operacion: 'FDP' });

test('movimientos: ingreso, baja, rotación por CECO y cambio de función; la POS sola no cuenta', () => {
  const nov = [f('2026-11-01', '1', 'A'), f('2026-11-01', '2', 'A'), f('2026-11-01', '3', 'B'), f('2026-11-01', '5', 'C', 'Operador', '10')];
  const dic = [f('2026-12-01', '1', 'A'), f('2026-12-01', '2', 'C'), f('2026-12-01', '3', 'B', 'Supervisor'), f('2026-12-01', '4', 'A'), f('2026-12-01', '5', 'C', 'Operador', '99')];
  const mv = movimientos(nov, dic);
  const tipo = (dni) => mv.find((m) => m.dni === dni)?.tipo;
  assert.equal(tipo('1'), undefined);
  assert.equal(tipo('2'), 'rotacion');
  assert.equal(tipo('3'), 'funcion');
  assert.equal(tipo('4'), 'ingreso');
  assert.equal(tipo('5'), undefined, 'solo cambió la POS');
  assert.equal(mv.length, 3);
});

test('lectura: optimización si el CECO de origen bajó lo pedido ese mes, hueco si no', () => {
  const req = new Map([['2026-11-01|A', 5], ['2026-12-01|A', 4], ['2026-11-01|B', 3], ['2026-12-01|B', 3]]);
  assert.equal(lectura(req, '2026-12-01', 'A'), 'optimizacion');
  assert.equal(lectura(req, '2026-12-01', 'B'), 'hueco');
  assert.equal(lectura(req, '2026-12-01', 'Z'), null);
  assert.equal(lectura(req, '2027-01-01', 'A'), null);
  const mv = movimientos([f('2026-11-01', '2', 'A')], [f('2026-12-01', '2', 'C')], req);
  assert.equal(mv[0].lectura, 'optimizacion');
});

test('historialPersona: ingreso, rotación, cambio de función, salida y regreso', () => {
  const meses = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01'];
  const filas = [f('2026-02-01', '9', 'A'), f('2026-03-01', '9', 'B'), f('2026-04-01', '9', 'B', 'Supervisor'), f('2026-06-01', '9', 'B', 'Supervisor')];
  assert.deepEqual(historialPersona(filas, meses).map((h) => `${h.mes.slice(5, 7)} ${h.tipo}`),
    ['02 ingreso', '03 rotacion', '04 funcion', '05 salida', '06 regreso']);
  assert.equal(historialPersona([f('2026-01-01', '9', 'A')], meses)[0].tipo, 'inicio', 'en el primer mes no se sabe cuándo ingresó');
});

test('resumenMeses: totales, pedido del consolidado y movimientos', () => {
  const porMes = new Map([
    ['2026-11-01', [f('2026-11-01', '1', 'A'), f('2026-11-01', '2', 'A'), { mes: '2026-11-01', ocupada: false, ceco: 'A', aprobada: true }]],
    ['2026-12-01', [f('2026-12-01', '1', 'A'), f('2026-12-01', '3', 'B')]],
  ]);
  const req = new Map([['2026-12-01|A', 2], ['2026-12-01|B', 1]]);
  const [nov, dic] = resumenMeses(porMes, req);
  assert.deepEqual([nov.posiciones, nov.personas, nov.vacantes, nov.pedido, nov.ingresos], [3, 2, 1, null, null]);
  assert.deepEqual([dic.personas, dic.pedido, dic.ingresos, dic.bajas, dic.rotaciones], [2, 3, 1, 1, 0]);
});
