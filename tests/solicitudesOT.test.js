import test from 'node:test';
import assert from 'node:assert/strict';
import { resumenSolicitud, pendientesOT } from '../src/lib/solicitudesOT.js';

test('resumen de un movimiento con nueva silla', () => {
  const r = resumenSolicitud({ tipo: 'movimiento', datos: { persona: 'Ficticio, Ana', silla: 'Operador · Producción · LT2E', deja: 'Ayudante · FDP', decision: 'nueva_silla', nueva: { puesto: 'Ayudante', yacimiento: 'FDP' }, fecha: '2026-12-20' } });
  assert.equal(r.titulo, 'Ficticio, Ana → Operador · Producción · LT2E');
  assert.equal(r.detalle, 'deja Ayudante · FDP · se abre una nueva silla de Ayudante · FDP · desde 20/12/2026');
});
test('resumen de optimización y de cierre', () => {
  assert.match(resumenSolicitud({ tipo: 'movimiento', datos: { decision: 'optimiza' } }).detalle, /se optimiza/);
  assert.equal(resumenSolicitud({ tipo: 'cerrar', datos: { puesto: 'Operador', yacimiento: 'LT2E', pos_sap: '123' } }).detalle, 'POS 123');
});
test('pendientes', () => {
  assert.equal(pendientesOT([{ estado: 'pendiente' }, { estado: 'aprobada' }]).length, 1);
});
