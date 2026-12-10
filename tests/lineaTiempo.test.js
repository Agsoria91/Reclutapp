import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineaDeTiempo } from '../src/lib/lineaTiempo.js';

const stageMap = Object.fromEntries([['cv_recibido', 10], ['entrevista', 20], ['entrevista_aprobada', 30], ['validacion_rrll', 40], ['examen_medico', 60], ['apto', 70], ['proximo_ingreso', 80], ['ingresado', 90], ['cancelado', 99]].map(([k, o]) => [k, { orden: o }]));

test('proceso en curso: días entre pasos y turno programado', () => {
  const r = lineaDeTiempo({ stage: 'examen_medico', cv_recibido: '2026-11-01', en_entrevista: '2026-11-05', epo: '2026-12-10' }, { hoy: '2026-12-02', stageMap });
  const m = Object.fromEntries(r.pasos.map((p) => [p.campo, [p.estado, p.dias]]));
  assert.deepEqual(m.cv_recibido, ['hecho', null]);
  assert.deepEqual(m.en_entrevista, ['hecho', 4]);
  assert.deepEqual(m.validacion_rrll, ['hecho', null]); // sin fecha, pero la etapa ya pasó
  assert.deepEqual(m.epo, ['programado', 35]);
  assert.deepEqual(m.fecha_ingreso, ['pendiente', null]);
  assert.equal(r.total, 27); // desde la entrevista, no desde el CV
  assert.equal(r.cerrado, false);
});
test('cancelado: muestra hasta donde llegó y la baja', () => {
  const r = lineaDeTiempo({ stage: 'cancelado', cv_recibido: '2026-10-01', en_entrevista: '2026-10-11', fecha_baja: '2026-10-20' }, { hoy: '2026-12-02', stageMap });
  assert.deepEqual(r.pasos.map((p) => [p.label, p.dias]), [['CV recibido', null], ['Entrevista', 10], ['Baja', 9]]);
  assert.equal(r.total, 9);
});
test('el proceso arranca en la entrevista o la silla, nunca en el CV', () => {
  const c = { stage: 'cv_recibido', cv_recibido: '2026-11-01' };
  assert.equal(lineaDeTiempo(c, { hoy: '2026-12-02', stageMap }).total, null); // solo CV: stock, sin reloj
  assert.equal(lineaDeTiempo(c, { hoy: '2026-12-02', stageMap, inicio: '2026-11-22' }).total, 10); // sentado en silla
  const r = lineaDeTiempo({ stage: 'ingresado', cv_recibido: '2026-09-01', en_entrevista: '2026-10-01', fecha_ingreso: '2026-10-31' }, { hoy: '2026-12-02', stageMap });
  assert.equal(r.total, 30);
});
test('fechas incoherentes no dan días negativos', () => {
  const r = lineaDeTiempo({ stage: 'entrevista', cv_recibido: '2026-12-08', en_entrevista: '2026-11-20' }, { hoy: '2026-12-02', stageMap });
  assert.equal(r.pasos[1].dias, null);
});
