import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidateKpis } from '../src/lib/kpis.js';

const stageMap = { cv_recibido: { es_activa: true }, entrevista: { es_activa: true }, ingresado: { es_activa: false } };

test('días en proceso: cuentan desde la entrevista o la silla, no desde el CV', () => {
  const cands = [
    { id: 1, stage: 'cv_recibido', cv_recibido: '2026-01-01' },                       // stock: no cuenta
    { id: 2, stage: 'entrevista', cv_recibido: '2026-01-01', en_entrevista: '2026-12-05' }, // 10 días
    { id: 3, stage: 'ingresado', cv_recibido: '2026-01-01', en_entrevista: '2026-11-01', fecha_ingreso: '2026-11-21' }, // 20
    { id: 4, stage: 'ingresado', cv_recibido: '2026-01-01', fecha_ingreso: '2026-12-01' }, // silla el 01/11 → 30
  ];
  const historial = [{ candidate_id: 4, desde: '2026-11-01T10:00:00Z' }];
  const k = candidateKpis(cands, stageMap, [], '2026-12-15', historial);
  assert.equal(k.diasPromedioActivos, 10);
  assert.equal(k.diasPromedioIngreso, 25);
});
