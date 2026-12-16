import test from 'node:test';
import assert from 'node:assert/strict';
import { saludo, fechaLarga, nombreCorto, resumenRRHH, resumenSupervisor, resumenFacilitador } from '../src/lib/resumenDia.js';

const HOY = '2026-12-07';

test('saludo según la hora', () => {
  assert.equal(saludo(8), 'Buen día');
  assert.equal(saludo(15), 'Buenas tardes');
  assert.equal(saludo(21), 'Buenas noches');
});

test('fecha larga y nombre corto', () => {
  assert.equal(fechaLarga('2026-12-07'), 'Lunes 7 de diciembre');
  assert.equal(nombreCorto('ana.perez@ejemplo.com'), 'Ana');
  assert.equal(nombreCorto(''), '');
});

test('RRHH: entrevistas, turnos, ingresos y revisión', () => {
  const candidates = [
    { id: 'a', stage: 'entrevista', en_entrevista: HOY, area: 'FDP' },
    { id: 'b', stage: 'cancelado', en_entrevista: HOY, area: 'CDA' },
    { id: 'c', stage: 'examen_medico', epo: HOY, clinica: 'cmit', turno_hora: '09:30:00' },
    { id: 'd', stage: 'examen_medico', epo: HOY, clinica: 'synergys', turno_hora: '08:00' },
    { id: 'e', stage: 'proximo_ingreso' },
  ];
  const positions = [
    { stage: 'proximo_ingreso', fecha_ingreso: '2026-12-10', candidate_id: 'e' },
    { stage: 'proximo_ingreso', fecha_ingreso: '2026-12-20', candidate_id: 'x' },
  ];
  const r = resumenRRHH({ candidates, positions, evaluaciones: [{ revision: 'pendiente' }, { revision: 'confirmada' }], hoy: HOY,
    faltaPre: (c) => c.id === 'e', clinica: (x) => x.toUpperCase() });
  const [ent, tur, ing, rev] = r;
  assert.equal(ent.n, 1); assert.equal(ent.sub, 'FDP'); assert.equal(ent.titulo, 'Entrevista hoy');
  assert.equal(tur.n, 2); assert.equal(tur.sub, 'SYNERGYS 8:00 · CMIT 9:30');
  assert.equal(ing.n, 1); assert.equal(ing.sub, '1 sin datos de pre-ingreso'); assert.equal(ing.tono, 'aviso');
  assert.equal(rev.n, 1); assert.equal(rev.tono, 'alerta');
});

test('Supervisor: en espera con días restantes', () => {
  const mis = [
    { stage: 'entrevista', en_entrevista: HOY },
    { stage: 'entrevista', evaluacion: { decision: 'espera', decision_fecha: '2026-11-25' } },
    { stage: 'cancelado', evaluacion: { decision: 'espera', decision_fecha: '2026-11-01' } },
  ];
  const [hoy, esp, ing] = resumenSupervisor({ mis, sillas: [{ stage: 'proximo_ingreso', fecha_ingreso: '2026-12-09' }], hoy: HOY });
  assert.equal(hoy.n, 1);
  assert.equal(esp.n, 1); assert.equal(esp.sub, 'vence en 3 días'); assert.equal(esp.tono, 'aviso');
  assert.equal(ing.n, 1);
});

test('Facilitador: parte de hoy y quincena', () => {
  const [p, a, q] = resumenFacilitador({ total: 15, cargados: 14, alertas: 0, enviados: [], hoy: HOY });
  assert.equal(p.n, '14/15'); assert.equal(p.sub, 'falta 1 persona');
  assert.equal(a.tono, '');
  assert.equal(q.n, '8 días'); assert.equal(q.sub, '1.ª quincena');
  const [, , q2] = resumenFacilitador({ total: 3, cargados: 3, enviados: [2], hoy: '2026-12-20' });
  assert.equal(q2.n, 'Enviada'); assert.equal(q2.titulo, '2.ª quincena');
  const [, , q3] = resumenFacilitador({ total: 3, cargados: 3, enviados: [], hoy: '2026-12-31' });
  assert.equal(q3.n, 'Hoy');
});
