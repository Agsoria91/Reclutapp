import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estados, sillasLibres, destinos, resumen, completarVacios, fichaNueva, seGuarda } from '../src/lib/cargaRapida.js';

const existentes = new Set(['33250874']);
const existe = (d) => existentes.has(d);

const filas = [
  { nombre: 'Lucas Ferreyra', dni: '38.412.905', confianza: 'alta' },
  { nombre: 'Matías Gómez', dni: '40118227', confianza: 'alta' },
  { nombre: '', dni: '35904661', confianza: 'baja' },
  { nombre: 'Ramiro Sosa', dni: '33250874', confianza: 'alta' },
  { nombre: '', dni: '', sinTexto: true },
  { nombre: 'Brenda Ojeda', dni: '', confianza: 'alta' },
  { nombre: 'Lucas Ferreyra', dni: '38412905', confianza: 'alta' },
  { nombre: 'Juan Paz', dni: '39002371', confianza: 'baja' },
  { nombre: 'Juan Paz', dni: '39002372', confianza: 'baja', editadoNombre: true },
  { nombre: 'Quitado', dni: '1', quitada: true },
];

test('estado de cada fila', () => {
  assert.deepEqual(estados(filas, existe), ['listo', 'listo', 'revisar', 'existe', 'sin_texto', 'sin_dni', 'repetido', 'revisar', 'listo', 'quitada']);
  assert.equal(estados([{ nombre: 'Ana Ruiz', dni: '', sinTexto: true }], existe)[0], 'sin_dni', 'sin texto pero completado a mano');
});

const P = [
  { id: 'a', yacimiento: 'LT2E', sector: 'Well Services', puesto: 'Operador de equipo', fecha_objetivo: '2027-02-01', tipo_cobertura: 'Búsqueda externa' },
  { id: 'b', yacimiento: 'LT2E', sector: 'Well Services', puesto: 'Operador de equipo', fecha_objetivo: '2027-01-01', tipo_cobertura: 'Búsqueda externa' },
  { id: 'c', yacimiento: 'LT2E', sector: 'Well Services', puesto: 'Operador de equipo', candidato_nombre: 'Ocupada' },
  { id: 'd', yacimiento: 'LT2E', sector: 'Well Services', puesto: 'Operador de equipo', tipo_cobertura: 'Movimiento interno' },
  { id: 'e', yacimiento: 'LT2E', sector: 'Mantenimiento', puesto: 'Operador de equipo' },
  { id: 'f', yacimiento: 'FDP', sector: 'Well Services', puesto: 'Operador de equipo' },
  { id: 'g', yacimiento: 'LT2E', sector: 'Well Services', puesto: 'Soldador' },
];

test('sillas libres de la búsqueda', () => {
  assert.deepEqual(sillasLibres(P, { area: 'LT2E', servicio: 'Well Services', posicion: 'Operador de equipo' }).map((p) => p.id), ['b', 'a']);
  assert.deepEqual(sillasLibres(P, { area: 'LT2E', servicio: 'Well Services' }).map((p) => p.id), ['b', 'a', 'g']);
  assert.deepEqual(sillasLibres(P, {}), []);
});

test('destinos y resumen', () => {
  const ests = estados(filas, existe);
  const sillas = sillasLibres(P, { area: 'LT2E', servicio: 'Well Services', posicion: 'Operador de equipo' });
  const ds = destinos(filas, ests, sillas, { sentar: true });
  assert.deepEqual(ds.map((d) => d.tipo), ['silla', 'silla', 'no', 'existe', 'no', 'stock', 'no', 'stock', 'stock', 'no']);
  assert.equal(ds[0].silla.id, 'b');
  assert.deepEqual(destinos(filas, ests, sillas, { sentar: false }).map((d) => d.tipo)[0], 'stock');
  const r = resumen(filas, ests, ds);
  assert.deepEqual(r, { archivos: 9, listos: 3, revisar: 3, sinTexto: 1, existe: 1, repetidos: 1, nuevas: 5, completa: 1, sillas: 2, stock: 3, guardar: 6 });
  assert.equal(seGuarda({ nombre: '' }, 'revisar'), false);
});

test('ficha existente: completa solo lo vacío', () => {
  assert.deepEqual(completarVacios({ telefono: '299', mail: '', localidad: null }, { telefono: '111', mail: 'a@b.com', localidad: 'Plottier' }), { mail: 'a@b.com', localidad: 'Plottier' });
});

test('ficha nueva', () => {
  const f = fichaNueva({ nombre: ' Lucas Ferreyra ', dni: '38.412.905', telefono: '', mail: 'x@y.com', localidad: 'Centenario' },
    { area: 'LT2E', servicio: '', posicion: 'Operador', procedencia: 'Sindicato', cv_recibido: '' }, '2026-12-10');
  assert.deepEqual(f, { nombre: 'Lucas Ferreyra', dni: '38412905', telefono: null, mail: 'x@y.com', localidad: 'Centenario', area: 'LT2E', servicio: null, posicion: 'Operador', procedencia: 'Sindicato', stage: 'cv_recibido', cv_recibido: '2026-12-10', motivos_baja: [], cancelado: false, entrevista_ok: false, listo_ingreso: false });
});
