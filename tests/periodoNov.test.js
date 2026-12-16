import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangoPeriodo, periodoDe, diasDelPeriodo, quincenaDe, textoRango, textoQuincena, enPeriodo } from '../src/lib/periodoNov.js';

test('el período va del 16 del mes anterior al 15', () => {
  assert.deepEqual(rangoPeriodo('2025-01-01'), { desde: '2024-12-16', hasta: '2025-01-15' });
  assert.deepEqual(rangoPeriodo('2025-03-01'), { desde: '2025-02-16', hasta: '2025-03-15' });
  assert.equal(textoRango('2025-01-01'), '16/12/2024 al 15/01/2025');
});

test('una fecha pertenece al período que cierra el 15', () => {
  assert.equal(periodoDe('2024-12-16'), '2025-01-01');
  assert.equal(periodoDe('2025-01-15'), '2025-01-01');
  assert.equal(periodoDe('2025-01-16'), '2025-02-01');
  assert.equal(periodoDe('2026-12-31'), '2027-01-01');
  assert.ok(enPeriodo('2024-12-31', '2025-01-01'));
  assert.ok(!enPeriodo('2024-12-15', '2025-01-01'));
});

test('días del período en orden, con el corte de mes y las quincenas', () => {
  const d = diasDelPeriodo('2025-01-01');
  assert.equal(d.length, 31);
  assert.equal(d[0].fecha, '2024-12-16');
  assert.equal(d.at(-1).fecha, '2025-01-15');
  assert.equal(d.find((x) => x.primeroDelMes).fecha, '2025-01-01');
  assert.equal(diasDelPeriodo('2025-03-01').length, 28); // 16/02 al 15/03 de 2025
  assert.equal(quincenaDe('2024-12-20'), 1);
  assert.equal(quincenaDe('2025-01-10'), 2);
  assert.equal(textoQuincena('2025-01-01', 1), '16 al 31/12');
  assert.equal(textoQuincena('2025-01-01', 2), '1 al 15/01');
});
