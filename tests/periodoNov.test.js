import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangoPeriodo, periodoDe, diasDelPeriodo, quincenaDe, textoRango, textoQuincena, enPeriodo, mesNovedades } from '../src/lib/periodoNov.js';

test('el período liquida las novedades del mes calendario anterior (mes vencido)', () => {
  assert.deepEqual(rangoPeriodo('2025-03-01'), { desde: '2025-02-01', hasta: '2025-02-28' });
  assert.deepEqual(rangoPeriodo('2025-01-01'), { desde: '2024-12-01', hasta: '2024-12-31' });
  assert.equal(textoRango('2025-03-01'), '01/02/2025 al 28/02/2025');
  assert.equal(mesNovedades('2025-03-01'), '2025-02-01');
});

test('una fecha pertenece al período del mes siguiente', () => {
  assert.equal(periodoDe('2025-02-01'), '2025-03-01');
  assert.equal(periodoDe('2025-02-28'), '2025-03-01');
  assert.equal(periodoDe('2026-12-16'), '2027-01-01');
  assert.ok(enPeriodo('2025-02-15', '2025-03-01'));
  assert.ok(!enPeriodo('2025-03-01', '2025-03-01'));
});

test('días del período en orden y quincenas del mes calendario', () => {
  const d = diasDelPeriodo('2025-03-01');
  assert.equal(d.length, 28);
  assert.equal(d[0].fecha, '2025-02-01');
  assert.equal(d.at(-1).fecha, '2025-02-28');
  assert.equal(diasDelPeriodo('2027-01-01').length, 31);
  assert.equal(quincenaDe('2025-02-10'), 1);
  assert.equal(quincenaDe('2025-02-20'), 2);
  assert.equal(textoQuincena('2025-03-01', 1), '1 al 15/02');
  assert.equal(textoQuincena('2025-03-01', 2), '16 al 28/02');
});
