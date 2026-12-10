import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  proximoPaso, etapaPorFechas, fechasPosteriores, banderas, completarDesdeFicha, previstoParaConfirmar, cambiosDePersona,
  tieneVinculo, faltaAutorizacion, bloqueaPorAutorizacion,
} from '../src/lib/fichaReglas.js';

const ORDEN = { cv_recibido: 10, entrevista: 20, entrevista_aprobada: 30, validacion_rrll: 40, propuesta: 50, examen_medico: 60, apto: 70, proximo_ingreso: 80, ingresado: 90, cancelado: 99 };
const orden = (s) => ORDEN[s] ?? -1;
const HOY = '2026-12-10';

test('próximo paso según la etapa', () => {
  assert.equal(proximoPaso({ stage: 'cv_recibido' }, HOY), 'Coordinar entrevista');
  assert.equal(proximoPaso({ stage: 'entrevista', en_entrevista: '2026-12-15' }, HOY), 'Entrevista 15/12');
  assert.equal(proximoPaso({ stage: 'entrevista', en_entrevista: '2026-12-01' }, HOY), 'Definir resultado de la entrevista');
  assert.equal(proximoPaso({ stage: 'examen_medico', interconsulta: '2026-12-01' }, HOY), 'Cerrar interconsulta');
  assert.equal(proximoPaso({ stage: 'examen_medico', epo: '2026-12-01' }, HOY), 'Esperar aptitud médica');
  assert.equal(proximoPaso({ stage: 'apto' }, HOY), 'Asignar silla');
  assert.equal(proximoPaso({ stage: 'apto', _silla: {} }, HOY), 'Definir fecha de ingreso');
  assert.equal(proximoPaso({ stage: 'proximo_ingreso', _silla: {}, fecha_ingreso: '2026-12-20' }, HOY), 'Ingresa 20/12');
  assert.equal(proximoPaso({ stage: 'cancelado' }, HOY), '');
});

test('autorización corporativa', () => {
  const v = { vinculo_interno: 'Ana Pérez · Otro familiar' };
  assert.equal(tieneVinculo({ vinculo_interno: '  ' }), false);
  assert.equal(faltaAutorizacion(v), true);
  assert.equal(faltaAutorizacion({ ...v, autorizacion_corporativa: '2026-12-09' }), false);
  assert.equal(proximoPaso({ ...v, stage: 'propuesta' }, HOY), 'Enviar a examen médico', 'no frena el avance');
  assert.equal(proximoPaso({ ...v, stage: 'apto', _silla: {} }, HOY), 'Pedir autorización corporativa');
  assert.equal(proximoPaso({ ...v, stage: 'apto' }, HOY), 'Asignar silla');
  assert.equal(bloqueaPorAutorizacion({ ...v, stage: 'examen_medico' }, orden), false);
  assert.equal(bloqueaPorAutorizacion({ ...v, stage: 'apto' }, orden), false);
  assert.equal(bloqueaPorAutorizacion({ ...v, stage: 'proximo_ingreso' }, orden), true);
  assert.equal(bloqueaPorAutorizacion({ ...v, stage: 'ingresado' }, orden), true);
  assert.equal(bloqueaPorAutorizacion({ ...v, stage: 'cancelado' }, orden), false);
  assert.equal(bloqueaPorAutorizacion({ ...v, stage: 'proximo_ingreso', autorizacion_corporativa: '2026-12-09' }, orden), false);
  assert.equal(bloqueaPorAutorizacion({ stage: 'apto' }, orden), false);
});

test('etapa por fechas', () => {
  assert.deepEqual(etapaPorFechas({ en_entrevista: '2026-12-01' }, 'cv_recibido', HOY, orden), { etapa: 'entrevista', motivo: 'fecha' });
  assert.deepEqual(etapaPorFechas({ epo: '2026-12-01' }, 'entrevista', HOY, orden), { etapa: 'examen_medico', motivo: 'fecha' });
  assert.deepEqual(etapaPorFechas({ epo: '2026-12-01', aptitud_recibida: '2026-12-05', aptitud: 'Apto' }, 'examen_medico', HOY, orden), { etapa: 'apto', motivo: 'fecha' });
  assert.equal(etapaPorFechas({ epo: '2026-12-01', aptitud_recibida: '2026-12-05', aptitud: 'Apto', interconsulta: '2026-12-06' }, 'examen_medico', HOY, orden), null);
  assert.deepEqual(etapaPorFechas({ aptitud: 'No apto' }, 'apto', HOY, orden), { etapa: 'examen_medico', motivo: 'no_apto' });
  assert.deepEqual(etapaPorFechas({ interconsulta: '2026-12-06' }, 'apto', HOY, orden), { etapa: 'examen_medico', motivo: 'interconsulta' });
  assert.deepEqual(etapaPorFechas({ fecha_ingreso: '2026-12-20' }, 'apto', HOY, orden), { etapa: 'proximo_ingreso', motivo: 'fecha' });
  assert.deepEqual(etapaPorFechas({ fecha_ingreso: '2026-12-10' }, 'apto', HOY, orden), { etapa: 'ingresado', motivo: 'fecha' });
  assert.equal(etapaPorFechas({ en_entrevista: '2026-12-01' }, 'apto', HOY, orden), null, 'nunca retrocede');
  assert.equal(etapaPorFechas({ fecha_ingreso: '2026-12-01' }, 'cancelado', HOY, orden), null);
});

test('fechas posteriores al volver atrás', () => {
  const d = { en_entrevista: '2026-11-01', epo: '2026-12-01', aptitud_recibida: '2026-12-05', fecha_ingreso: null };
  assert.deepEqual(fechasPosteriores(d, 'entrevista', orden).map(([c]) => c), ['epo', 'aptitud_recibida']);
  assert.deepEqual(fechasPosteriores(d, 'apto', orden), []);
});

test('banderas de la etapa', () => {
  assert.deepEqual(banderas('entrevista', orden), { cancelado: false, entrevista_ok: false, listo_ingreso: false });
  assert.deepEqual(banderas('propuesta', orden), { cancelado: false, entrevista_ok: true, listo_ingreso: false });
  assert.deepEqual(banderas('ingresado', orden), { cancelado: false, entrevista_ok: true, listo_ingreso: true });
  assert.deepEqual(banderas('cancelado', orden), { cancelado: true, entrevista_ok: false, listo_ingreso: false });
});

test('DNI repetido: completa solo lo vacío', () => {
  const r = completarDesdeFicha({ nombre: 'Nuevo', telefono: '', dni: '1' }, { nombre: 'Viejo', telefono: '299', mail: 'x@y', cv_path: 'a.pdf' }, ['nombre', 'telefono', 'mail']);
  assert.deepEqual(r, { nombre: 'Nuevo', telefono: '299', dni: '1', mail: 'x@y', cv_path: 'a.pdf' });
});

test('ingreso previsto para confirmar', () => {
  const c = { id: 'c1', stage: 'apto', _silla: { ingreso_previsto: '2026-12-20' } };
  assert.equal(previstoParaConfirmar(c, { stage: 'proximo_ingreso' }, HOY), '2026-12-20');
  assert.equal(previstoParaConfirmar(c, { stage: 'proximo_ingreso', fecha_ingreso: '2026-12-22' }, HOY), null);
  assert.equal(previstoParaConfirmar(c, { stage: 'proximo_ingreso' }, '2026-12-21'), null, 'prevista vencida');
  assert.equal(previstoParaConfirmar({ ...c, stage: 'proximo_ingreso' }, { stage: 'proximo_ingreso' }, HOY), null);
  assert.equal(previstoParaConfirmar({ ...c, _silla: { ingreso_previsto: '2026-12-20', fecha_ingreso: '2026-12-20' } }, { stage: 'proximo_ingreso' }, HOY), null);
});

test('cambios de datos de la persona', () => {
  assert.deepEqual(cambiosDePersona({ telefono: '1', mail: null }, { telefono: '2', mail: '', otro: 'x' }, ['telefono', 'mail', 'dni']), { telefono: '2' });
});
