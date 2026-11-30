import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagramaDe, tituloDe, referencia, compararSalario, vigenciaDe, ordenCategoria } from '../src/lib/salarial.js';

test('diagramaDe: 7x7 = 1x1, 10x5 = 2x1, LaV = 5x2, según turno', () => {
  assert.equal(diagramaDe('7x7', '12h'), '1x1_12');
  assert.equal(diagramaDe('7x7', '24h'), '1x1_24');
  assert.equal(diagramaDe('2x1', '12hs'), '2x1_12');
  assert.equal(diagramaDe('10x5', '24 h'), '2x1_24');
  assert.equal(diagramaDe('LaV', '8h'), '5x2');
  assert.equal(diagramaDe('9x3', '8h'), null);
});

test('tituloDe: letras Título II, romanos Título III, "I" sola es la letra', () => {
  assert.equal(tituloDe('F'), 'II');
  assert.equal(tituloDe('VII'), 'III');
  assert.equal(tituloDe('I'), 'II');
  assert.equal(tituloDe('I', 'III - Servicios Especiales'), 'III');
  assert.deepEqual(['X', 'II', 'IX', 'IV'].sort(ordenCategoria), ['II', 'IV', 'IX', 'X']);
});

test('referencia: por puesto de convenio o por categoría, en la vigencia que corresponde', () => {
  const tabla = [
    { vigencia: '2026-11-30', titulo: 'II', categoria: 'I', diagrama: '1x1_12', bruto: 5514217 },
    { vigencia: '2027-04-01', titulo: 'II', categoria: 'I', diagrama: '1x1_12', bruto: 6000000 },
    { vigencia: '2026-11-30', titulo: 'III', categoria: 'VII', diagrama: '2x1_24', bruto: 6760432 },
  ];
  const puestos = [{ puesto: 'Oficial electricista', categoria: 'I', titulo: 'II' }, { puesto: 'Oficial electricista', categoria: 'VIII', titulo: 'III' }, { puesto: 'Operador de hidrogrúa', categoria: 'VII', titulo: 'III' }];
  assert.equal(vigenciaDe(tabla, '2026-12-15'), '2026-11-30');
  assert.equal(referencia({ puesto: 'Oficial electricista', titulo: 'II', diagrama: '1x1_12' }, { tabla, puestos, hoy: '2026-12-15' }).bruto, 5514217);
  assert.equal(referencia({ puesto: 'Oficial electricista', titulo: 'II', diagrama: '1x1_12' }, { tabla, puestos, hoy: '2027-05-01' }).bruto, 6000000);
  assert.equal(referencia({ puesto: 'Operador de hidrogrúa', diagrama: '2x1_24' }, { tabla, puestos, hoy: '2026-12-01' }).bruto, 6760432);
  assert.equal(referencia({ categoria: 'VII', diagrama: '2x1_24' }, { tabla, puestos, hoy: '2026-12-01' }).bruto, 6760432);
  assert.equal(referencia({ categoria: 'F', diagrama: '1x1_12' }, { tabla, puestos, hoy: '2026-12-01' }).bruto, null);
});

test('compararSalario: ±10 % es dentro', () => {
  assert.equal(compararSalario(5500000, 5000000), 'dentro');
  assert.equal(compararSalario(5600000, 5000000), 'arriba');
  assert.equal(compararSalario(4400000, 5000000), 'abajo');
  assert.equal(compararSalario(null, 5000000), null);
});
