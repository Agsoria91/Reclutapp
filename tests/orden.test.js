import test from 'node:test';
import assert from 'node:assert/strict';
import { valorOrden, comparar } from '../src/lib/orden.js';

test('reconoce fechas, meses, montos y porcentajes', () => {
  assert.deepEqual(valorOrden('07/09/2026'), { t: 0, v: 20260907 });
  assert.deepEqual(valorOrden('16/12', { anio: 2026 }), { t: 0, v: 20261216 });
  assert.deepEqual(valorOrden('Oct 26'), { t: 0, v: 202610 });
  assert.deepEqual(valorOrden('Diciembre 2026'), { t: 0, v: 202612 });
  assert.deepEqual(valorOrden('$ 3.067.728'), { t: 0, v: 3067728 });
  assert.deepEqual(valorOrden('86%'), { t: 0, v: 86 });
  assert.deepEqual(valorOrden('12,5 h'), { t: 0, v: 12.5 });
  assert.deepEqual(valorOrden('42'), { t: 0, v: 42 });
  assert.equal(valorOrden('—'), null);
  assert.equal(valorOrden(''), null);
  assert.equal(valorOrden('Pérez, Ana').t, 1);
  assert.equal(valorOrden('3/6 cubiertas').t, 1);
  assert.equal(valorOrden('14/15').t, 1);
});

test('ordena con vacíos al final en ambos sentidos', () => {
  const xs = ['b', '', '10', 'a', '9'].map((s) => valorOrden(s));
  const asc = [...xs].sort((a, b) => comparar(a, b, 1)).map((x) => x?.v ?? null);
  assert.deepEqual(asc, [9, 10, 'a', 'b', null]);
  const desc = [...xs].sort((a, b) => comparar(a, b, -1)).map((x) => x?.v ?? null);
  assert.deepEqual(desc, ['b', 'a', 10, 9, null]);
});

test('texto con números en orden natural', () => {
  const xs = ['Cuadrilla 10', 'Cuadrilla 2'].map((s) => valorOrden(s)).sort((a, b) => comparar(a, b));
  assert.deepEqual(xs.map((x) => x.v), ['cuadrilla 2', 'cuadrilla 10']);
});
