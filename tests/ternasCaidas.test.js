import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sillasSinTitular } from '../src/lib/ternasCaidas.js';

test('silla que quedó sin titular por baja, con su terna', () => {
  const a = { id: 'a', nombre: 'Uno', stage: 'entrevista', _silla: null };
  const b = { id: 'b', nombre: 'Dos', stage: 'apto', _silla: null };
  const c = { id: 'c', nombre: 'Tres', stage: 'entrevista', _silla: { id: 'otra' } };
  const x = { id: 'x', nombre: 'Se fue', stage: 'cancelado' };
  const positions = [
    { id: 'p1', stage: 'sin_candidato', candidate_id: null, _terna: [a, b, c, x] },
    { id: 'p2', stage: 'sin_candidato', candidate_id: null, _terna: [] },
    { id: 'p3', stage: 'entrevista', candidate_id: 'a', _terna: [] },
  ];
  const historial = [
    { position_id: 'p1', candidate_id: 'x', rol: 'titular', motivo: 'baja', hasta: '2026-11-28T10:00:00Z' },
    { position_id: 'p2', candidate_id: 'x', rol: 'titular', motivo: 'baja', hasta: '2026-09-01T10:00:00Z' }, // vieja
  ];
  const orden = (c) => ({ entrevista: 20, apto: 70 }[c.stage] || 0);
  const r = sillasSinTitular({ positions, historial, candidates: [a, b, c, x], hoy: '2026-12-02', orden });
  assert.equal(r.length, 1);
  assert.equal(r[0].quien, 'Se fue');
  assert.deepEqual(r[0].disponibles.map((c) => c.id), ['b', 'a']);
  assert.deepEqual(r[0].ocupados.map((c) => c.id), ['c']);
  assert.equal(sillasSinTitular({ positions, historial, candidates: [], hoy: '2026-12-02', ocultas: new Set(['p1|2026-11-28']) }).length, 0);
});
