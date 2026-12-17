import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liquidar, totalesMes, basicoZona, aniosAl, turnoDe, catMayorFuncion, NETO } from '../src/lib/liquidacion.js';

// Parámetros ficticios (no son los del convenio)
const params = { basicos: { L: 1000, M: 1200, IV: 900 }, adicionales: { antig: 10, viaje: 5, vianda: 3, lavado: 4, paz: 20, yac: 30, disp: 40, gp: 7, nr1: 100, nr2: 50 } };

test('básico y zona; título III', () => {
  assert.deepEqual(basicoZona('L', params.basicos), [1000, 850]);
  assert.equal(Math.round(basicoZona('IV', params.basicos)[1]), Math.round(900 * 1.33 * 0.85));
  assert.equal(basicoZona('Z', params.basicos), null);
});

test('antigüedad, turno y mayor función', () => {
  assert.equal(aniosAl('2020-10-15', '2026-10-31'), 6);
  assert.equal(aniosAl('2020-11-15', '2026-10-31'), 5);
  assert.equal(turnoDe({ diagrama: '5x2' }), 'Y');
  assert.equal(turnoDe({ turno: 'B', diagrama: '7x7' }), 'B');
  assert.equal(turnoDe({ diagrama: '7x7' }, true), 'A');
  assert.equal(catMayorFuncion('16 días a Cat L'), 'L');
});

test('totales del mes cuentan ausencias y trabajados', () => {
  const t = totalesMes([{ codigo: 'D', ing: 8, h50: 4 }, { codigo: 'AU' }, { codigo: 'V' }]);
  assert.equal(t.h50, 4); assert.equal(t.ausencias, 1); assert.equal(t.licencias, 1); assert.equal(t.trabajados, 1);
});

test('liquidación: turno A, presentismo y neto', () => {
  const tot = totalesMes([{ codigo: 'D', ing: 8, h50: 4, vianda: 1 }]);
  const l = liquidar({ categoria: 'L', desde: '2020-01-01', turno: 'A', diagrama: '7x7', periodo: '2026-10-01' }, tot, params);
  const cod = (c) => l.items.find((x) => x.cod === c)?.importe;
  assert.equal(cod('10'), 1000); assert.equal(cod('35'), 850);
  assert.equal(cod('1730'), Math.round(1850 * 0.33));
  assert.equal(cod('2000'), 60);
  assert.ok(cod('3254') > 0);
  assert.equal(cod('1612'), 3);
  assert.equal(l.bruto, l.rem + l.nr);
  assert.equal(l.neto, Math.round(l.bruto * NETO));
});

test('sin presentismo con ausencias; ingreso en el mes prorratea', () => {
  const l = liquidar({ categoria: 'L', desde: '2026-10-16', turno: 'B', diagrama: '7x7', periodo: '2026-10-01' }, totalesMes([{ codigo: 'AU' }]), params);
  assert.equal(l.items.find((x) => x.cod === '3254'), undefined);
  assert.equal(l.items.find((x) => x.cod === '10').importe, Math.round(1000 * 15 / 30));
  assert.equal(l.obs.length, 2);
});

test('sin categoría o sin valor', () => {
  assert.ok(liquidar({ periodo: '2026-10-01' }, totalesMes([]), params).sin);
  assert.ok(liquidar({ categoria: 'Q', periodo: '2026-10-01' }, totalesMes([]), params).sin);
});

test('adicional de competencia LT2E: solo en LT2E, desde diciembre 2026, sin tocar extras ni presentismo', () => {
  const tot = totalesMes([{ codigo: 'D', ing: 8, h50: 4 }]);
  const base = { categoria: 'L', desde: '2020-01-01', turno: 'B', diagrama: '7x7', periodo: '2026-12-01', yacimiento: 'LT2E' };
  const sin = liquidar(base, tot, params);
  const con = liquidar({ ...base, nivelLT2E: 2 }, tot, params);
  const ad = con.items.find((x) => x.cod === 'LT2E');
  // básico 1000 + zona 850 + turno B 22 % de (1850) = 2257 → 35 %
  assert.equal(ad.importe, Math.round(2257 * 0.35));
  assert.equal(con.extras, sin.extras);
  assert.equal(con.items.find((x) => x.cod === '3254').importe, sin.items.find((x) => x.cod === '3254').importe);
  assert.equal(con.rem, sin.rem + ad.importe);
  assert.ok(!liquidar({ ...base, nivelLT2E: 2, periodo: '2026-11-01' }, tot, params).items.some((x) => x.cod === 'LT2E'));
  const fdp = liquidar({ ...base, nivelLT2E: 1, yacimiento: 'FDP' }, tot, params);
  assert.ok(!fdp.items.some((x) => x.cod === 'LT2E'));
  assert.ok(fdp.obs.some((o) => /no figura en LT2E/.test(o)));
});
