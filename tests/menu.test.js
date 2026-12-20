import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numeritos, gruposInicio } from '../src/lib/menu.js';

test('numeritos: suma los pendientes por pantalla y descarta ceros y claves sin pantalla', () => {
  const r = numeritos([['entrevistas', 2], ['espera', 1], ['avisar', 3], ['demorados', 0], ['espacio', 80], ['sup-hoy', 1], ['sup-manana', 2]]);
  assert.deepEqual(r, { entrevistas: 3, candidatos: 3, miagenda: 3 });
});

test('gruposInicio: respeta el orden de la barra lateral y omite grupos vacíos', () => {
  const g = gruposInicio([['nomina', 'Nómina'], ['posiciones', 'Posiciones'], ['candidatos', 'Candidatos']]);
  assert.deepEqual(g, [['Cobertura', [['posiciones', 'Posiciones'], ['candidatos', 'Candidatos']]], ['Dotación', [['nomina', 'Nómina']]]]);
});
