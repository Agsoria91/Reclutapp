import { test } from 'node:test';
import assert from 'node:assert/strict';
import { especialidadDeSilla, estadoCurso, avanceCurso, avancePlan, horasHombre, avancePersonas, sillasPorEspecialidad, estadoMatriz } from '../src/lib/capacitacionesPlan.js';

const hoy = '2026-12-15';

test('especialidad de la silla según puesto y sector', () => {
  assert.equal(especialidadDeSilla({ puesto: 'Eléctricos 3', sector: 'MANTENIMIENTO' }), 'Eléctrico');
  assert.equal(especialidadDeSilla({ puesto: 'Eléctrico Instrumentista 1' }), 'Eléctrico');
  assert.equal(especialidadDeSilla({ puesto: 'Instrumentos 4' }), 'Instrumentos');
  assert.equal(especialidadDeSilla({ puesto: 'Mecánicos válvulas 2' }), 'Mecánico');
  assert.equal(especialidadDeSilla({ puesto: 'PTG 3', sector: 'PLANTAS' }), 'Plantas');
  assert.equal(especialidadDeSilla({ puesto: 'Relevo 1', sector: 'PLANTAS' }), 'Plantas');
  assert.equal(especialidadDeSilla({ puesto: 'Oper campo 2', sector: 'OPERACIONES' }), 'Recorredor de Producción');
  assert.equal(especialidadDeSilla({ puesto: 'Well Services 4', sector: 'PRODUCCIÓN' }), 'Recorredor de Producción');
  assert.equal(especialidadDeSilla({ puesto: 'Mtto Well Services 1', sector: 'MANTENIMIENTO' }), null);
  assert.equal(especialidadDeSilla({ puesto: 'Generación 2', sector: 'MANTENIMIENTO' }), null);
  assert.equal(especialidadDeSilla({ puesto: 'Almacén 3', sector: 'ALMACÉN' }), null);
});

test('estado y avance del curso por fechas', () => {
  const c = { fecha_inicio: '2026-12-11', fecha_fin: '2026-12-20' };
  assert.equal(estadoCurso(c, hoy), 'en curso');
  assert.equal(avanceCurso(c, hoy), 50);
  assert.equal(estadoCurso({ fecha_inicio: '2027-01-02', fecha_fin: '2027-01-05' }, hoy), 'programado');
  assert.equal(avanceCurso({ fecha_inicio: '2027-01-02', fecha_fin: '2027-01-05' }, hoy), 0);
  assert.equal(estadoCurso({ fecha_inicio: '2026-11-01', fecha_fin: '2026-11-05' }, hoy), 'dictado');
  const p = avancePlan([{ tipo: 'competencias', ...c }, { tipo: 'competencias', fecha_inicio: '2026-11-01', fecha_fin: '2026-11-10' }, { tipo: 'otros', fecha_inicio: '2027-01-01', fecha_fin: '2027-12-31' }], hoy);
  assert.deepEqual(p, { pct: 75, terminados: 1, total: 2 });
});

test('horas hombre por tipo, sin bajas ni ausentes', () => {
  const cursos = [{ id: 'a', tipo: 'competencias', horas: 10 }, { id: 'b', tipo: 'otros', horas: 4 }, { id: 'c', tipo: 'otros', horas: null }];
  const cs = [{ capacitacion_id: 'a' }, { capacitacion_id: 'a' }, { capacitacion_id: 'a', estado: 'baja' }, { capacitacion_id: 'b' }, { capacitacion_id: 'c' }];
  assert.deepEqual(horasHombre(cursos, cs), { total: 24, competencias: 20, otros: 4, sinHoras: 1 });
});

const matriz = [
  { id: 1, especialidad: 'Instrumentos', nivel: 1, orden: 1 },
  { id: 2, especialidad: 'Instrumentos', nivel: 1, orden: 2 },
  { id: 3, especialidad: 'Instrumentos', nivel: 2, orden: 3 },
];
const cursos = [{ id: 'c1', tipo: 'competencias', especialidad: 'Instrumentos', matriz_id: 1, fecha_inicio: '2026-10-01', fecha_fin: '2026-11-01' }];

test('avance por persona: acumulativo, cursos de la app cuentan y vencimientos', () => {
  const r = avancePersonas({
    matriz,
    participantes: [{ dni: 'A', nombre: 'A', especialidad: 'Instrumentos', nivel_objetivo: 1 }, { dni: 'B', nombre: 'B', especialidad: 'Instrumentos', nivel_objetivo: 2 }],
    seguimiento: [{ dni: 'A', matriz_id: 2, estado: 'cumplida' }, { dni: 'B', matriz_id: 2, estado: 'cumplida', vencimiento: '2026-01-01' }],
    cursos,
    cursantes: [{ dni: 'A', capacitacion_id: 'c1', estado: 'aprobado' }, { dni: 'C', nombre: 'C', capacitacion_id: 'c1', estado: 'aprobado' }],
    hoy,
  });
  const p = Object.fromEntries(r.map((x) => [x.dni, x]));
  assert.equal(p.A.apto, true); assert.equal(p.A.requeridos, 2);
  assert.equal(p.B.requeridos, 3); assert.equal(p.B.resultado, 'vencida'); assert.equal(p.B.apto, false);
  assert.equal(p.C.auto, true); assert.equal(p.C.cumplidos, 1); assert.equal(p.C.resultado, 'falta');
});

test('no aplica no se exige', () => {
  const [p] = avancePersonas({ matriz, participantes: [{ dni: 'A', especialidad: 'Instrumentos', nivel_objetivo: 1 }],
    seguimiento: [{ dni: 'A', matriz_id: 1, estado: 'cumplida' }, { dni: 'A', matriz_id: 2, estado: 'no aplica' }], cursos: [], cursantes: [], hoy });
  assert.equal(p.apto, true); assert.equal(p.requeridos, 1);
});

test('sillas por especialidad: requeridas y cubiertas por titular capacitado', () => {
  const personas = avancePersonas({ matriz, participantes: [], seguimiento: [], cursos, cursantes: [{ dni: 'A', capacitacion_id: 'c1', estado: 'aprobado' }], hoy });
  const pos = [
    { id: 1, yacimiento: 'LT2E', puesto: 'Instrumentos 1', t: 'A' },
    { id: 2, yacimiento: 'LT2E', puesto: 'Instrumentos 2', t: 'B' },
    { id: 3, yacimiento: 'LT2E', puesto: 'Instrumentos 3' },
    { id: 4, yacimiento: 'FDP', puesto: 'Instrumentos 4', t: 'A' },
    { id: 5, yacimiento: 'LT2E', puesto: 'Instrumentos 5', stage: 'cancelado' },
  ];
  const r = sillasPorEspecialidad(pos, personas, (s) => s.t || null).get('Instrumentos');
  assert.deepEqual(r, { requeridas: 3, cubiertas: 1, ocupadas: 2 });
});

test('estado del curso de la matriz según sus ediciones', () => {
  assert.equal(estadoMatriz({ id: 9 }, cursos, hoy).estado, 'sin programar');
  assert.equal(estadoMatriz({ id: 1 }, cursos, hoy).estado, 'dictado');
  assert.equal(estadoMatriz({ id: 1 }, [...cursos, { matriz_id: 1, fecha_inicio: '2026-12-01', fecha_fin: '2026-12-30' }], hoy).estado, 'en curso');
});

test('diasCurso: hábiles de inicio a fin, sin fines de semana ni feriados', async () => {
  const { diasCurso } = await import('../src/lib/capacitacionesPlan.js');
  // vie 04/12/2026 a mié 09/12/2026; el 08/12 es feriado
  const d = diasCurso({ fecha_inicio: '2026-12-04', fecha_fin: '2026-12-09' }, '2026-12-01', '2026-12-31', (f) => f === '2026-12-08');
  assert.deepEqual(d.map((x) => x.fecha), ['2026-12-04', '2026-12-07', '2026-12-09']);
  assert.equal(d[0].marca, 'inicio'); assert.equal(d[2].marca, 'fin'); assert.equal(d[1].n, 2); assert.equal(d[1].total, 3);
  assert.deepEqual(diasCurso({ fecha_inicio: '2026-12-04', fecha_fin: '2026-12-09' }, '2026-12-07', '2026-12-07').map((x) => x.n), [2]);
  assert.deepEqual(diasCurso({ fecha_inicio: '2026-12-04' }, '2026-12-01', '2026-12-31').length, 1);
});

test('fueraDePrograma: otra especialidad que la de su programa', async () => {
  const { fueraDePrograma, situacionPrograma } = await import('../src/lib/capacitacionesPlan.js');
  const solar = { tipo: 'competencias', especialidad: 'Eléctrico' };
  assert.equal(fueraDePrograma(solar, { especialidad: 'Mecánico' }), true);
  assert.equal(fueraDePrograma(solar, { especialidad: 'Eléctrico' }), false);
  assert.equal(fueraDePrograma(solar, null), false);
  assert.equal(fueraDePrograma({ tipo: 'otros' }, { especialidad: 'Mecánico' }), false);
  assert.equal(situacionPrograma(solar, { especialidad: 'Mecánico' }), 'Fuera de su programa');
  assert.equal(situacionPrograma(solar, null), 'Sin programa asignado');
  assert.equal(situacionPrograma({ tipo: 'otros' }, null), 'Curso fuera del plan');
});

test('nivel acreditado para el adicional: completo y acumulativo; un vencido corta; el fijado a mano gana', async () => {
  const { nivelCompleto } = await import('../src/lib/capacitacionesPlan.js');
  const it = (nivel, estado) => ({ m: { nivel }, estado });
  assert.equal(nivelCompleto([it(1, 'cumplida'), it(1, 'no aplica'), it(2, 'cumplida'), it(3, 'pendiente')]), 2);
  assert.equal(nivelCompleto([it(1, 'cumplida'), it(1, 'vencida'), it(2, 'cumplida')]), 0);
  assert.equal(nivelCompleto([it(2, 'cumplida')]), 0);
  const matriz = [{ id: 1, especialidad: 'Mecánico', nivel: 1, orden: 1 }, { id: 2, especialidad: 'Mecánico', nivel: 2, orden: 2 }];
  const seguimiento = [{ dni: 'A', matriz_id: 1, estado: 'cumplida' }, { dni: 'B', matriz_id: 1, estado: 'cumplida' }];
  const r = avancePersonas({ matriz, seguimiento, cursos: [], cursantes: [], hoy: '2026-12-17',
    participantes: [{ dni: 'A', especialidad: 'Mecánico', nivel_objetivo: 1 }, { dni: 'B', especialidad: 'Mecánico', nivel_objetivo: 1, nivel_acreditado: 0 }] });
  const por = Object.fromEntries(r.map((p) => [p.dni, p]));
  assert.equal(por.A.nivel, 1); assert.equal(por.B.nivelAuto, 1); assert.equal(por.B.nivel, 0);
});
