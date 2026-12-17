import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proyectar, estadoDia, resumenSector, porCuadrilla, paraResolver, diasParaQuincena } from '../src/lib/parteSector.js';

const p7 = { id: 'a', nombre: 'Persona A', cuadrilla: 'C1', diagrama: '7x7', dias: [
  { fecha: '2026-12-01', codigo: 'D', ing: 7, egr: 19, h50: 4 },
  { fecha: '2026-12-08', codigo: 'F' },
] };

test('proyecta el día según el ciclo del diagrama', () => {
  assert.equal(proyectar(p7, '2026-12-15'), 'D'); // 14 días atrás
  assert.equal(proyectar(p7, '2026-12-22'), 'F'); // 14 días atrás = 08
  assert.equal(proyectar(p7, '2026-12-01'), null); // ya cargado
  assert.equal(proyectar(p7, '2026-12-03'), null); // sin ciclo anterior
});

test('estado de hoy: cargado o proyectado', () => {
  assert.deepEqual(estadoDia(p7, '2026-12-01'), { estado: 'trabaja', codigo: 'D', cargado: true });
  assert.deepEqual(estadoDia(p7, '2026-12-22'), { estado: 'franco', codigo: 'F', cargado: false });
  assert.equal(estadoDia({ dias: [{ fecha: '2026-12-02', codigo: 'LM' }] }, '2026-12-02').estado, 'novedad');
  assert.equal(estadoDia({ dias: [] }, '2026-12-02').estado, 'sin');
});

test('resumen y agrupación por cuadrilla', () => {
  const b = { id: 'b', nombre: 'Persona B', cuadrilla: '', diagrama: '7x7', dias: [{ fecha: '2026-12-01', codigo: 'ART' }] };
  const r = resumenSector([p7, b], '2026-12-01');
  assert.equal(r.trabaja, 1); assert.equal(r.novedad, 1); assert.equal(r.horasExtra, 4); assert.equal(r.sinCargar, 0);
  const g = porCuadrilla([b, p7], '2026-12-01');
  assert.deepEqual(g.map((x) => [x.cuadrilla, x.trabajando]), [['C1', 1], ['', 0]]);
});

test('para resolver: sin cargar hoy y alertas', () => {
  const xs = paraResolver([p7, { id: 'c', nombre: 'C', dias: [{ fecha: '2026-12-02', codigo: 'D' }] }], '2026-12-02');
  assert.equal(xs[0].tipo, 'sincargar');
  assert.equal(xs[0].personas.length, 1);
});

test('días para el cierre de la quincena', () => {
  assert.equal(diasParaQuincena('2026-12-11'), 4);
  assert.equal(diasParaQuincena('2026-12-20'), 11);
  assert.equal(diasParaQuincena('2026-02-16'), 12);
});

test('sectoresDe: parte, Nómina, misma cuadrilla y palabras de mantenimiento', async () => {
  const { sectoresDe } = await import('../src/lib/parteSector.js');
  const nom = new Map([['n1', { sector: 'Producción' }], ['n2', { sector: 'Producción' }]]);
  const pers = [{ id: 1, nomina_id: 'n1', yacimiento: 'FDP', cuadrilla: 'EPF' }, { id: 2, yacimiento: 'FDP', cuadrilla: 'EPF' },
    { id: 3, yacimiento: 'LT2E', cuadrilla: 'Generacion' }, { id: 4, yacimiento: 'FDP', cuadrilla: 'Relevo' }, { id: 5, sector: 'Serge', nomina_id: 'n2', cuadrilla: 'X' }];
  const s = sectoresDe(pers, nom);
  assert.equal(s.get(1), 'Producción');
  assert.equal(s.get(2), 'Producción');
  assert.equal(s.get(3), 'Mantenimiento');
  assert.equal(s.has(4), false);
  assert.equal(s.get(5), 'Serge');
});
