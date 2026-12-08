import test from 'node:test';
import assert from 'node:assert/strict';
import { resumirUso } from '../src/lib/uso.js';

test('resumirUso separa consultas de RRHH y agrupa por persona', () => {
  const r = resumirUso([
    { dia: '2026-12-08', usuario: 'Ana', rol: 'lectura', pantalla: 'posiciones', visitas: 3 },
    { dia: '2026-12-09', usuario: 'Ana', rol: 'lectura', pantalla: 'ingresos', visitas: 1 },
    { dia: '2026-12-08', usuario: 'Beto', rol: 'supervisor', pantalla: 'missillas', visitas: 2 },
    { dia: '2026-12-08', usuario: 'Caro', rol: 'rrhh', pantalla: 'candidatos', visitas: 9 },
  ]);
  assert.equal(r.consultas, 6);
  assert.equal(r.activos, 2);
  assert.equal(r.porDia, 3);
  assert.equal(r.pantallaTop, 'posiciones');
  assert.equal(r.personas[0].usuario, 'Caro');
  const ana = r.personas.find((p) => p.usuario === 'Ana');
  assert.deepEqual([ana.visitas, ana.dias, ana.ultima, ana.pantalla], [4, 2, '2026-12-09', 'posiciones']);
});

test('resumirUso sin datos', () => {
  const r = resumirUso([]);
  assert.deepEqual([r.consultas, r.activos, r.porDia, r.pantallaTop], [0, 0, 0, '']);
});
