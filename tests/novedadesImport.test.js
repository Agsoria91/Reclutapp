import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerNovedades, vincularNomina, vincularPorNombre } from '../src/lib/novedadesImport.js';

// Planilla ficticia con la misma forma que "Novedades Privados"
const CAB = ['ID', 'APELLIDO Y NOMBRE', 'DNI', 'FACILITADOR', 'YAC', 'CUADRILLA', 'DIAG', 'B', 'DIA M', 'MES', 'DIA', 'INGRESO', 'EGRESO', 'INGRESO', 'EGRESO', 'DIA', 'DIA 50%', 'NOC', 'VIANDA'];
const fila = (id, nom, dni, d, cod, ing, egr, h50, diag = '7x7 (A)') => [id, nom, dni, 'Facilitador Demo', 'FDP', 'Compresión', diag, cod, d, 'Septiembre', 'Mar', ing, egr, null, null, ing != null ? 8 : null, h50, null, ing != null ? 1 : null];
const hojas = [
  { nombre: 'UNIFICADO', filas: [CAB, fila(101, 'Demo Uno', '11111111', 1, 'D', 8, 20, 4), fila(101, 'Demo Uno', '11111111', 2, 'F', null, null, null),
    fila(102, 'Demo Dos', '22222222', 1, 'D', 8, 18, 1, '5x2'), fila(103, 'Demo Tres', '33333333', 1, 'F', 8, 20, null)] },
  { nombre: 'Vacaciones', filas: [['ID LOC', 'APELLIDO Y NOMBRE', 'DESDE', 'HASTA', 'DIAS A LIQUIDAR'], [101, 'Demo Uno', 46270, 46274, 5]] },
  { nombre: 'Sanciones', filas: [['APELLIDO Y NOMBRE', 'SANCION', 'MOTIVO'], ['Demo Dos', 'Apercibimiento', 'Demora']] },
];

test('lee personas, días, turno y alertas', () => {
  const r = leerNovedades(hojas, { anio: 2026 });
  assert.equal(r.periodo, '2026-09-01');
  assert.equal(r.personal.length, 3);
  const uno = r.personal.find((p) => p.nro_pers === '101');
  assert.equal(uno.diagrama, '7x7'); assert.equal(uno.turno, 'A'); assert.equal(uno.dias.length, 2);
  assert.equal(uno.dias[0].h50, 4); assert.equal(uno.dias[0].vianda, 1); assert.equal(uno.dias[0].fecha, '2026-09-01');
  assert.equal(r.personal.find((p) => p.nro_pers === '102').turno, 'Y');
  assert.equal(r.personal.find((p) => p.nro_pers === '103').dias[0].alerta, 'Franco con horario cargado');
});

test('historial: vacaciones y sanciones por nombre', () => {
  const r = leerNovedades(hojas, { anio: 2026 });
  assert.equal(r.historial.find((h) => h.tipo === 'vacaciones').nro_pers, '101');
  const v = vincularPorNombre(r.historial, r.personal);
  assert.equal(v.find((h) => h.tipo === 'sancion').nro_pers, '102');
});

test('cruce con la Nómina por Nº de personal y por DNI', () => {
  const r = leerNovedades(hojas, { anio: 2026 });
  const nomina = [{ id: 'a', nro_pers: '00101', dni: '11111111' }, { id: 'b', nro_pers: null, dni: '22.222.222' }];
  const c = vincularNomina(r.personal, nomina);
  assert.equal(c.porNro, 1); assert.equal(c.porDni, 1); assert.equal(c.sinCruce.length, 1);
  assert.deepEqual(c.completarNro, [{ id: 'b', nro_pers: '102' }]);
  assert.equal(r.personal.find((p) => p.nro_pers === '102').nomina_id, 'b');
});

test('sin hoja UNIFICADO avisa', () => {
  assert.throws(() => leerNovedades([{ nombre: 'Otra', filas: [] }]), /UNIFICADO/);
});

test('WS es el sector Well Services y LTN 1 es LT1N', async () => {
  const { yacSector } = await import('../src/lib/novedadesImport.js');
  assert.deepEqual(yacSector('WS'), { yacimiento: '', sector: 'Well Services' });
  assert.deepEqual(yacSector('LTN 1'), { yacimiento: 'LT1N', sector: '' });
  assert.deepEqual(yacSector('FDP'), { yacimiento: 'FDP', sector: '' });
});
