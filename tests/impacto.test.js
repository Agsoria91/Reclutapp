import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediana, diasParaCubrir, porMes, confiabilidad, etapas, horasAhorradas, desdeDe, inicioProceso, procesoCandidato } from '../src/lib/impacto.js';

const P = [
  { stage: 'ingresado', fecha_inicio: '2026-10-01', fecha_ingreso: '2026-11-10' }, // 40
  { stage: 'ingresado', fecha_inicio: '2026-09-01', fecha_ingreso: '2026-11-30' }, // 90
  { stage: 'ingresado', fecha_inicio: '2026-11-01', fecha_ingreso: '2026-12-05' }, // 34
  { stage: 'ingresado', fecha_ingreso: '2026-12-06' }, // sin inicio: no se mide
  { stage: 'examen_medico', fecha_inicio: '2026-11-01' },
  { stage: 'ingresado', fecha_inicio: '2026-12-10', fecha_ingreso: '2026-12-01' }, // fechas invertidas: se descarta
];

test('mediana', () => {
  assert.equal(mediana([]), null);
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([1, 2, 3, 4]), 3);
});

test('días para cubrir: solo cubiertas con ambas fechas dentro del período', () => {
  assert.deepEqual(diasParaCubrir(P, '2026-11-01', '2026-11-30'), { mediana: 65, n: 2 });
  assert.deepEqual(diasParaCubrir(P, '2026-12-01', '2026-12-31'), { mediana: 34, n: 1 });
  assert.deepEqual(diasParaCubrir(P, '2027-01-01', '2027-01-31'), { mediana: null, n: 0 });
});

test('por mes: últimos meses y marca desde la medición', () => {
  const r = porMes(P, '2026-12-10', 3);
  assert.deepEqual(r.map((x) => x.mes), ['2026-10', '2026-11', '2026-12']);
  assert.equal(r[1].mediana, 65);
  assert.deepEqual(r.map((x) => x.medido), [false, false, true]);
  assert.equal(porMes(P, '2027-02-15', 3)[0].mes, '2026-12');
});

test('confiabilidad', () => {
  assert.deepEqual(confiabilidad(P), { con: 5, total: 6, pct: 83 });
  assert.deepEqual(confiabilidad([]), { con: 0, total: 0, pct: 0 });
});

test('etapas: promedio por tramo de los que ingresaron en el período', () => {
  const C = [
    { stage: 'ingresado', fecha_ingreso: '2026-12-05', cv_recibido: '2026-11-01', en_entrevista: '2026-11-11', epo: '2026-11-21', aptitud_recibida: '2026-11-25' },
    { stage: 'ingresado', fecha_ingreso: '2026-12-08', cv_recibido: '2026-11-01', en_entrevista: '2026-11-21' },
    { stage: 'apto', cv_recibido: '2026-11-01', en_entrevista: '2026-11-30' },
  ];
  const r = etapas(C, '2026-12-01', '2026-12-31');
  assert.deepEqual(r.map((x) => x.dias), [10, 4, 10]);
  assert.deepEqual(r.map((x) => x.n), [1, 1, 1]);
});

test('horas ahorradas y período', () => {
  assert.deepEqual(horasAhorradas('2026-12-07'), { semanas: 0, horas: 0 });
  assert.deepEqual(horasAhorradas('2026-12-29'), { semanas: 3, horas: 12 });
  assert.deepEqual(horasAhorradas('2027-01-30', '2027-01-01'), { semanas: 4, horas: 16 });
  assert.equal(desdeDe('partida', '2027-01-01'), '2026-12-08');
  assert.equal(desdeDe('30', '2026-12-31'), '2026-12-01');
});

test('proceso del candidato: desde la entrevista o la silla, nunca desde el CV', () => {
  const H = [
    { candidate_id: 'a', desde: '2026-11-05T10:00:00Z', origen: 'app' },
    { candidate_id: 'b', desde: '2026-10-01T10:00:00Z', origen: 'carga_inicial' },
  ];
  assert.equal(inicioProceso({ id: 'a', cv_recibido: '2026-10-01', en_entrevista: '2026-11-10' }, H), '2026-11-05');
  assert.equal(inicioProceso({ id: 'b', cv_recibido: '2026-09-01', en_entrevista: '2026-11-10' }, H), '2026-11-10');
  assert.equal(inicioProceso({ id: 'c', cv_recibido: '2026-09-01' }, H), null);
  const C = [
    { id: 'a', stage: 'ingresado', fecha_ingreso: '2026-12-05', en_entrevista: '2026-11-10' },
    { id: 'b', stage: 'ingresado', fecha_ingreso: '2026-12-10', en_entrevista: '2026-11-10' },
    { id: 'c', stage: 'ingresado', fecha_ingreso: '2026-12-10', cv_recibido: '2026-09-01' },
    { id: 'd', stage: 'apto', en_entrevista: '2026-11-01' },
  ];
  assert.deepEqual(procesoCandidato(C, H, '2026-12-01', '2026-12-31'), { mediana: 30, n: 2 });
});
