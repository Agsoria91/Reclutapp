import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerCapacitacion, detectarCurso, dniDe, aplicarRegla, estadoVisible, personasCapacitadas, resumenCursantes } from '../src/lib/capacitaciones.js';

// Planillas ficticias con el formato de los capacitadores
const hojas = [
  { nombre: 'ASISTENCIA', filas: [
    ['Operador Integral de Planta Pre-PEM - Nivel 1 | EFIS'],
    ['Capacitadores: Persona Ficticia'],
    ['N°', 'Apellido y Nombre', 'DNI', 46329, 46330, 46360, '% DE ASISTENCIA'],
    [1, 'Pérez, Juan', 30111222, 'P', 'P', 'P', 1],
    [2, 'Gómez, Ana', '31.222.333', 'P', 'A', 'P', 0.667],
    [3, '', '', '', '', '', ''],
  ] },
  { nombre: 'REPORTE FINAL', filas: [
    ['Requisitos de aprobación: 100% de asistencia y nota final mayor o igual a 70/100.'],
    ['N°', 'Apellido y Nombre', 'DNI', 'MECÁNICA', 'ASISTENCIA', 'NOTA FINAL\n89,00', 'ESTADO'],
    [1, 'Pérez, Juan', 30111222, 80, 1, 85.5, 'APROBADO'],
    [2, 'Gómez, Ana', 31222333, 60, null, 62, 'DESAPROBADO'],
  ] },
];

test('lee programa, nivel, fechas y cursantes juntando hojas por DNI', () => {
  const r = leerCapacitacion(hojas, 'OIP_Asistencia.xlsx');
  assert.equal(r.programa, 'Operador Integral de Planta Pre-PEM');
  assert.equal(r.nivel, 1); assert.equal(r.edicion, 1);
  assert.equal(r.fecha_inicio, '2026-11-03'); assert.equal(r.fecha_fin, '2026-12-04');
  assert.equal(r.cursantes.length, 2);
  const ana = r.cursantes.find((c) => c.dni === '31222333');
  assert.deepEqual({ asistencia: ana.asistencia, nota: ana.nota, estado: ana.estado }, { asistencia: 66.7, nota: 62, estado: 'desaprobado' });
  const juan = r.cursantes.find((c) => c.dni === '30111222');
  assert.deepEqual({ asistencia: juan.asistencia, nota: juan.nota, estado: juan.estado }, { asistencia: 100, nota: 85.5, estado: 'aprobado' });
  assert.ok(!JSON.stringify(r).includes('Ficticia')); // no guarda capacitadores
});

test('detecta edición y nivel desde títulos o nombre de archivo', () => {
  assert.deepEqual(detectarCurso(['Recorredor de Producción', 'ED. 2'], 'x.xlsx'), { programa: 'Recorredor de Producción', area: 'Producción', nivel: 1, edicion: 2 });
  assert.equal(detectarCurso([], 'Asistencia y Notas - EFIS IySC - Nivel 2 - 2026 (1).xlsx').nivel, 2);
  assert.equal(detectarCurso([], 'Asistencia y Notas - EFIS IySC - Nivel 2 - 2026 (1).xlsx').programa, 'Instrumentos y Sistemas de Control');
});

test('DNI: acepta números y puntos, rechaza texto', () => {
  assert.equal(dniDe(30111222), '30111222');
  assert.equal(dniDe('30.111.222'), '30111222');
  assert.equal(dniDe('Total'), null);
  assert.equal(dniDe(12), null);
});

test('planilla sin cursantes da error claro', () => {
  assert.throws(() => leerCapacitacion([{ nombre: 'Cursantes', filas: [['N°', 'Apellido', 'Nombre', 'DNI']] }], 'CARGA.xlsx'), /no tiene cursantes/);
});

test('regla de aprobación solo para quien no trae resultado y si el curso terminó', () => {
  const cs = [{ nota: 75, asistencia: 100 }, { nota: 75, asistencia: 90 }, { nota: 50, asistencia: 100, estado: 'aprobado' }, { nota: null }];
  const r = aplicarRegla(cs, { notaMin: 70, asisMin: 100 });
  assert.deepEqual(r.map((c) => c.estado ?? null), ['aprobado', 'desaprobado', 'aprobado', null]);
  assert.deepEqual(aplicarRegla(cs, { notaMin: 70 }, false), cs);
});

test('estado visible y personas con sus cursos', () => {
  const cursos = [{ id: 'a', fecha_fin: '2026-12-01' }, { id: 'b', fecha_fin: '2027-01-08' }];
  assert.equal(estadoVisible({}, cursos[1], '2026-12-14'), 'en curso');
  assert.equal(estadoVisible({}, cursos[0], '2026-12-14'), 'sin resultado');
  const ps = personasCapacitadas([{ capacitacion_id: 'a', dni: '1', nombre: 'B', estado: 'aprobado' }, { capacitacion_id: 'b', dni: '1', nombre: 'B' }, { capacitacion_id: 'a', dni: '2', nombre: 'A' }], cursos);
  assert.deepEqual(ps.map((p) => [p.nombre, p.cursos.length, p.aprobados]), [['A', 1, 0], ['B', 2, 1]]);
  assert.deepEqual(resumenCursantes([{ estado: 'aprobado', asistencia: 100, nota: 80 }, { asistencia: 50, nota: null }]), { n: 2, aprobados: 1, desaprobados: 0, sinResultado: 1, asistencia: 75, nota: 80 });
});

test('horas de capacitación por persona y por yacimiento, separando el adicional', async () => {
  const { horasDe, horasPorGrupo, personasCapacitadas } = await import('../src/lib/capacitaciones.js');
  const cursos = [{ id: 'a', tipo: 'competencias', horas: 40, fecha_fin: '2026-01-01' }, { id: 'b', tipo: 'otros', horas: 2, fecha_fin: '2026-01-01' }, { id: 'c', tipo: 'otros', horas: null, fecha_fin: '2026-01-01' }];
  const cs = [{ dni: '1', capacitacion_id: 'a', estado: 'aprobado' }, { dni: '1', capacitacion_id: 'b', estado: 'asistio' }, { dni: '1', capacitacion_id: 'c', estado: 'asistio' },
    { dni: '2', capacitacion_id: 'a', estado: 'baja' }, { dni: '2', capacitacion_id: 'b', estado: 'asistio' }];
  const [p1, p2] = personasCapacitadas(cs, cursos);
  assert.deepEqual(p1.horas, { capacitaciones: 2, adicional: 40, total: 42, sinHoras: 1 });
  assert.equal(p2.horas.total, 2);
  const porId = new Map(cursos.map((c) => [c.id, c]));
  const filas = cs.map((x) => ({ ...x, curso: porId.get(x.capacitacion_id), yacimiento: x.dni === '1' ? 'LT2E' : 'FDP' }));
  const g = horasPorGrupo(filas);
  assert.deepEqual(g.map((x) => [x.grupo, x.personas, x.total]), [['LT2E', 1, 42], ['FDP', 1, 2]]);
  assert.equal(horasDe([]).total, 0);
});

test('budget de julio a junio', async () => {
  const { budgetDe, rangoBudget } = await import('../src/lib/capacitaciones.js');
  assert.equal(budgetDe('2025-07-01'), 'Budget 25/26');
  assert.equal(budgetDe('2026-06-30'), 'Budget 25/26');
  assert.equal(budgetDe('2026-07-01'), 'Budget 26/27');
  assert.equal(budgetDe(null), 'Sin fecha');
  assert.equal(rangoBudget('Budget 25/26'), 'jul-25 a jun-26');
});
