import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puntaje, armarEvaluacion, tieneEvaluacion, puntajeGrupo, enAlcance, completa } from '../src/lib/evaluacion.js';

test('puntaje: promedio sobre lo calificado y nivel', () => {
  assert.equal(puntaje(null), null);
  assert.equal(puntaje({ actitud: null }), null);
  assert.deepEqual(puntaje({ actitud: 5, tecnico: 5, experiencia: 5, seguridad: 5 }), { pct: 100, nivel: 'Destacado', tono: 'ok', calificados: 4, total: 4 });
  const p = puntaje({ actitud: 5, tecnico: 2, experiencia: 1 }); // 8/15
  assert.equal(p.pct, 53); assert.equal(p.nivel, 'A desarrollar'); assert.equal(p.calificados, 3);
  assert.equal(puntaje({ actitud: 4, tecnico: 3 }).nivel, 'Adecuado'); // 70 %
  assert.equal(puntaje({ actitud: 9 }), null);
});

test('armarEvaluacion: fecha solo cuando cambia', () => {
  const ctx = { hoy: '2026-11-28' };
  assert.equal(armarEvaluacion({}, null, ctx), undefined);
  const ev = armarEvaluacion({ actitud: '4', etiquetas: ['Muy predispuesto', 'X'], comentario: ' ok ' }, null, ctx);
  assert.deepEqual(ev, { actitud: 4, tecnico: null, experiencia: null, seguridad: null, etiquetas: ['Muy predispuesto'], comentario: 'ok', categoria_sugerida: null, fecha: '2026-11-28' });
  const igual = armarEvaluacion({ actitud: '4', etiquetas: ['Muy predispuesto'], comentario: 'ok' }, { ...ev, fecha: '2026-11-01' }, ctx);
  assert.equal(igual.fecha, '2026-11-01'); assert.equal(igual.sinCambios, true);
  assert.equal(armarEvaluacion({}, ev, ctx), null);
  assert.ok(tieneEvaluacion({ etiquetas: ['Buena actitud'] }));
});

test('puntajeGrupo: promedio de varias evaluaciones', () => {
  assert.equal(puntajeGrupo([]), null);
  const g = puntajeGrupo([{ actitud: 5, tecnico: 5 }, { actitud: 3, tecnico: 3 }, { comentario: 'solo texto' }]);
  assert.equal(g.pct, 80); assert.equal(g.nivel, 'Destacado'); assert.equal(g.varias, true);
});

test('enAlcance: sector + especialidad + yacimiento, sin tildes ni mayúsculas', () => {
  const e = { sectores: ['Mantenimiento'], subsectores: ['Mecánico'], yacimientos: ['LT2E'], puestos: [] };
  assert.ok(enAlcance({ servicio: 'MANTENIMIENTO', subsector: 'mecanico', area: 'LT2E' }, e));
  assert.ok(!enAlcance({ servicio: 'Mantenimiento', subsector: 'Eléctrico', area: 'LT2E' }, e));
  assert.ok(!enAlcance({ servicio: 'Mantenimiento', subsector: null, area: 'LT2E' }, e));
  assert.ok(!enAlcance({ servicio: 'Mantenimiento', subsector: 'Mecánico', area: 'LT1N' }, e));
  assert.ok(enAlcance({ servicio: 'Producción', area: 'CDA' }, { sectores: ['Producción'] }));
});

test('completa: 4 habilidades, categoría y comentario', () => {
  const base = { actitud: 4, tecnico: 4, experiencia: 3, seguridad: 5, categoria_sugerida: 'Oficial', comentario: 'ok' };
  assert.ok(completa(base));
  assert.ok(!completa({ ...base, seguridad: null }));
  assert.ok(!completa({ ...base, comentario: ' ' }));
});

test('avanceProceso: de CV recibido (0 %) a Ingresado (100 %)', async () => {
  const { avanceProceso } = await import('../src/lib/evaluacion.js');
  const st = ['sin_candidato', 'cv_recibido', 'entrevista', 'apto', 'ingresado', 'cancelado'].map((code, orden) => ({ code, orden }));
  assert.equal(avanceProceso('cv_recibido', st), 0);
  assert.equal(avanceProceso('entrevista', st), 33);
  assert.equal(avanceProceso('ingresado', st), 100);
  assert.equal(avanceProceso('cancelado', st), null);
});

test('armarEvaluacion: semáforo, remuneración y referir', async () => {
  const { armarEvaluacion } = await import('../src/lib/evaluacion.js');
  const ev = armarEvaluacion({ actitud: '4', decision: 'espera', remuneracion_pretendida: '$ 1.500.000', referir_sector: 'Mantenimiento', referir_subsector: 'Eléctrico' }, null, { hoy: '2026-11-28' });
  assert.equal(ev.decision, 'espera'); assert.equal(ev.remuneracion_pretendida, 1500000); assert.equal(ev.referir_subsector, 'Eléctrico');
  const sin = armarEvaluacion({ actitud: '4', referir_sector: '', referir_subsector: 'Eléctrico' }, null, { hoy: '2026-11-28' });
  assert.equal(sin.referir_sector, null); assert.equal(sin.referir_subsector, null);
  assert.ok(armarEvaluacion({ referir_sector: 'Producción' }, null, { hoy: 'x' }), 'solo referir ya cuenta como evaluación');
});

test('en espera: días y vencimiento a los 15', async () => {
  const { diasEnEspera, esperaVencida } = await import('../src/lib/evaluacion.js');
  assert.equal(diasEnEspera({ decision: 'espera', decision_fecha: '2026-11-10' }, '2026-11-29'), 19);
  assert.ok(esperaVencida({ decision: 'espera', decision_fecha: '2026-11-14' }, '2026-11-29'));
  assert.ok(!esperaVencida({ decision: 'espera', decision_fecha: '2026-11-20' }, '2026-11-29'));
  assert.equal(diasEnEspera({ decision: 'aprobado', decision_fecha: '2026-11-01' }, '2026-11-29'), null);
});

test('compararBanda: arriba, abajo, dentro o sin banda', async () => {
  const { compararBanda } = await import('../src/lib/evaluacion.js');
  const bandas = [{ categoria: 'Oficial', minimo: 1000, maximo: 2000 }, { categoria: 'Ayudante', minimo: null, maximo: null }];
  assert.equal(compararBanda(2500, 'Oficial', bandas).estado, 'arriba');
  assert.equal(compararBanda(900, 'Oficial', bandas).estado, 'abajo');
  assert.equal(compararBanda(1500, 'Oficial', bandas).estado, 'dentro');
  assert.equal(compararBanda(1500, 'Ayudante', bandas), null);
  assert.equal(compararBanda(null, 'Oficial', bandas), null);
});
