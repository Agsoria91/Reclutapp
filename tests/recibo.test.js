import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numAR, renglones, leerRecibos, compararRecibo, personaDeRecibo, codigoParte } from '../src/lib/recibo.js';

// Página ficticia con el formato del recibo (posiciones x/y como las devuelve pdf.js)
function pagina(conceptos, { mes = '12', anio = '2026', cuil = '20-11222333-4', legajo = '00012345' } = {}) {
  const it = [
    { x: 16, y: 740, s: 'Q.' }, { x: 41, y: 740, s: 'MES' }, { x: 69, y: 740, s: 'AÑO' }, { x: 162, y: 740, s: 'APELLIDO Y NOMBRE' }, { x: 325, y: 740, s: 'N° LEGAJO' },
    { x: 510, y: 736, s: 'AÑOS MESES DIAS' },
    { x: 17, y: 725, s: 'M' }, { x: 44, y: 725, s: mes }, { x: 69, y: 725, s: anio }, { x: 142, y: 725, s: 'PRUEBA PERSONA' }, { x: 327, y: 725, s: legajo },
    { x: 19, y: 711, s: 'FECHA INGRESO' }, { x: 161, y: 711, s: 'CATEGORIA LABORAL' }, { x: 331, y: 711, s: 'C.U.I.L.' }, { x: 398, y: 711, s: 'CENTRO DE COSTO' },
    { x: 31, y: 697, s: '01.10.2026' }, { x: 103, y: 697, s: 'PROD. Y MANTEN.CAT-I-D' }, { x: 319, y: 697, s: cuil }, { x: 412, y: 697, s: 'EFF-2E0000' },
    { x: 130, y: 513, s: 'CONCEPTO' }, { x: 319, y: 513, s: 'CANTIDAD' }, { x: 416, y: 513, s: 'HABERES' }, { x: 513, y: 513, s: 'DESCUENTOS' },
  ];
  conceptos.forEach(([txt, cant, hab, desc], i) => {
    const y = 500 - i * 9;
    it.push({ x: 8, y, s: txt });
    if (cant != null) it.push({ x: 352, y, s: cant });
    if (hab != null) it.push({ x: 437, y, s: hab });
    if (desc != null) it.push({ x: 542, y, s: desc });
  });
  it.push({ x: 8, y: 280, s: 'Continúa ****' });
  return renglones(it);
}

test('numAR lee números con formato argentino', () => {
  assert.equal(numAR('1.234,56'), 1234.56);
  assert.equal(numAR('48,00'), 48);
  assert.equal(numAR('0,52-'), -0.52);
  assert.equal(numAR('EFF-2E0000'), null);
});

test('leerRecibos toma encabezado y conceptos por columna', () => {
  const [r] = leerRecibos([pagina([['1703 Horas Extras al 50%', '48,00', '100,00'], ['0010 Sueldo Basico', null, '900,00'], ['/321 Jubilacion', null, null, '50,00']])]);
  assert.equal(r.periodo, '2026-12-01');
  assert.equal(r.dni, '11222333');
  assert.equal(r.legajo, '00012345');
  assert.equal(r.ceco, 'EFF-2E0000');
  assert.deepEqual(r.conceptos.map((c) => [c.codigo, c.cantidad, c.haberes != null, c.descuentos != null]),
    [['1703', 48, true, false], ['0010', null, true, false], ['/321', null, false, true]]);
});

test('leerRecibos junta las páginas de la misma persona y separa personas distintas', () => {
  const rs = leerRecibos([pagina([['1703 Extras', '8,00', '1,00']]), pagina([['1704 Extras', '4,00', '1,00']]), pagina([['1703 Extras', '2,00', '1,00']], { cuil: '20-99888777-1' })]);
  assert.equal(rs.length, 2);
  assert.equal(rs[0].conceptos.length, 2);
  assert.equal(rs[1].dni, '99888777');
});

test('codigoParte reconoce los códigos alternativos del recibo', () => {
  assert.equal(codigoParte('3099'), '1612');
  assert.equal(codigoParte('0324'), '1070');
  assert.equal(codigoParte('1703'), '1703');
  assert.equal(codigoParte('0010'), null);
});

const dias = [
  { fecha: '2026-11-03', h50: 6, viaje: 4, vianda: 1 },
  { fecha: '2026-11-04', h50: 6, viaje: 4, vianda: 1, vianda_paro: 1 },
];

test('compararRecibo: bien liquidado cuando coinciden las cantidades', () => {
  const r = { conceptos: [{ codigo: '1703', cantidad: 12, haberes: 1 }, { codigo: '1682', cantidad: 8, haberes: 1 }, { codigo: '1612', cantidad: 3, haberes: 1 }, { codigo: '3254', cantidad: 6, haberes: 1 }, { codigo: '0010', cantidad: null, haberes: 1 }] };
  const c = compararRecibo(r, dias);
  assert.equal(c.veredicto, 'ok');
  assert.equal(c.difs, 0);
  assert.equal(c.fijos.length, 1);
  assert.match(c.resumen.texto, /Las 4 cantidades/);
  assert.equal(c.filas.find((f) => f.cod === '1612').lectura, 'Viandas + vianda paro planta.');
});

test('compararRecibo: paga de más, falta y presentismo con ausencias', () => {
  const r = { conceptos: [{ codigo: '1703', cantidad: 18, haberes: 1 }, { codigo: '1612', cantidad: 3, haberes: 1 }, { codigo: '3254', cantidad: 6, haberes: 1 }] };
  const c = compararRecibo(r, [...dias, { fecha: '2026-11-12', codigo: 'AU' }]);
  assert.equal(c.veredicto, 'dif');
  const f = Object.fromEntries(c.filas.map((x) => [x.cod, x]));
  assert.equal(f['1703'].estado, 'mas'); assert.equal(f['1703'].dif, 6);
  assert.match(f['1703'].lectura, /Las 6 h de más/);
  assert.equal(f['1682'].estado, 'falta'); assert.equal(f['1682'].dias.length, 2);
  assert.equal(f['3254'].estado, 'mas'); assert.match(f['3254'].lectura, /12\/11/);
  assert.equal(c.difs, 3);
  assert.match(c.resumen.corto, /Paga 6 h más de horas extra 50 %/);
});

test('compararRecibo: paga de menos y sin presentismo sin ausencias queda para revisar', () => {
  const c = compararRecibo({ conceptos: [{ codigo: '1703', cantidad: 10, haberes: 1 }, { codigo: '1682', cantidad: 8, haberes: 1 }, { codigo: '1612', cantidad: 3, haberes: 1 }] }, dias);
  const f = Object.fromEntries(c.filas.map((x) => [x.cod, x]));
  assert.equal(f['1703'].estado, 'menos');
  assert.equal(f['3254'].estado, 'revisar');
  assert.equal(compararRecibo({ conceptos: [] }, dias, { encuadre: 'PJ' }).filas.some((x) => x.cod === '3254'), false);
});

test('personaDeRecibo busca por DNI y si no por Nº de personal', () => {
  const pers = [{ id: 1, dni: '11222333', nro_pers: '777' }, { id: 2, dni: '', nro_pers: '12345' }];
  assert.equal(personaDeRecibo({ dni: '11222333', legajo: '1' }, pers).id, 1);
  assert.equal(personaDeRecibo({ dni: '5', legajo: '00012345' }, pers).id, 2);
  assert.equal(personaDeRecibo({ dni: '5', legajo: '9' }, pers), null);
});
