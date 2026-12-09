import test from 'node:test';
import assert from 'node:assert/strict';
import { validarPostulacion, coincidencia, diagramaWeb, postulaATodo, aLimpiar, requisitosTexto, estudiosDescarta, residenciaTexto, enNomina, vinculoTexto } from '../src/lib/postulacion.js';

const ok = { busqueda_id: 'b1', estudios: 'sec_completo', provincia: 'Neuquén', residencia: 'nyc', nombre: 'Persona Ficticia', dni: '30.123.456', telefono: '299 512-3456', localidad: 'Añelo', experiencia: '2a5', licencia: 'profesional', vinculo: 'no', acepta: true };

test('validación por paso y secundario incompleto', () => {
  assert.deepEqual(validarPostulacion(ok), {});
  assert.equal(validarPostulacion({ ...ok, estudios: 'sec_incompleto' }, 1).estudios, 'ESTUDIOS');
  assert.ok(estudiosDescarta('sec_incompleto'));
  assert.ok(validarPostulacion({ ...ok, busqueda_id: '' }, 1).busqueda);
  assert.deepEqual(validarPostulacion({ ...ok, busqueda_id: '', area_interes: 'Plantas' }, 1), {});
  const e = validarPostulacion({ ...ok, dni: '123', mail: 'x@', acepta: false }, 2);
  assert.ok(e.dni && e.mail && e.acepta);
  assert.equal(validarPostulacion({ ...ok, dni: '123' }, 1).dni, undefined);
});

test('provincia y residencia', () => {
  assert.ok(validarPostulacion({ ...ok, provincia: '' }, 1).provincia);
  assert.ok(validarPostulacion({ ...ok, residencia: '' }, 1).residencia);
  assert.ok(validarPostulacion({ ...ok, residencia: 'no_vive' }, 1).residencia);
  assert.deepEqual(validarPostulacion({ ...ok, provincia: 'Río Negro', residencia: '' }, 1), {});
  assert.equal(residenciaTexto({ provincia: 'Río Negro', residencia: 'no_vive' }), 'Río Negro');
  assert.equal(residenciaTexto({ provincia: 'Neuquén', residencia: 'mas2' }), 'Neuquén · más de 2 años');
  assert.equal(residenciaTexto({ residencia: 'nyc' }), 'Neuquén · nacido y criado');
});

test('familiar o conocido en EFiS', () => {
  assert.ok(validarPostulacion({ ...ok, vinculo: '' }, 2).vinculo);
  const e = validarPostulacion({ ...ok, vinculo: 'si' }, 2);
  assert.ok(e.vinculo_nombre && e.vinculo_relacion);
  assert.deepEqual(validarPostulacion({ ...ok, vinculo: 'si', vinculo_nombre: 'Ana Gómez', vinculo_relacion: 'Otro familiar' }, 2), {});
  assert.equal(vinculoTexto({ vinculo_interno: true, vinculo_nombre: 'Ana Gómez', vinculo_relacion: 'Otro familiar' }), 'Ana Gómez · Otro familiar');
  assert.equal(vinculoTexto({ vinculo_interno: false }), '');
  const nom = [{ nombre: 'GOMEZ, Ana María', estado: 'activo' }, { nombre: 'Gómez Ana', estado: 'baja' }, { nombre: 'Pérez Juan', estado: 'activo' }];
  assert.equal(enNomina('ana gomez', nom).length, 1);
  assert.equal(enNomina('Ana', nom).length, 0);
  assert.equal(enNomina('Juan Perez', nom)[0].nombre, 'Pérez Juan');
});

test('diagrama de la silla a opción web', () => {
  assert.equal(diagramaWeb('2x1'), '10x5');
  assert.equal(diagramaWeb('7x7'), '7x7');
  assert.equal(diagramaWeb('LaV'), '5x2');
  assert.equal(diagramaWeb(''), '');
});

test('coincidencia alta, media y baja', () => {
  const b = { exp_min: '2a5', licencia: 'profesional', diagrama: '7x7' };
  assert.equal(coincidencia({ experiencia: 'gt5', licencia: 'profesional', diagramas: ['7x7'], residencia: 'nyc' }, b).nivel, 'alta');
  assert.equal(coincidencia({ experiencia: 'lt2', licencia: 'profesional', diagramas: ['7x7'], residencia: 'mas2' }, b).nivel, 'media');
  const c = coincidencia({ experiencia: 'sin', licencia: 'no', diagramas: ['10x5'], residencia: 'no_vive' }, b);
  assert.equal(c.nivel, 'baja');
  assert.equal(c.faltas.length, 4);
  assert.equal(coincidencia({ experiencia: 'sin', licencia: 'no', diagramas: [], residencia: '1a2' }, null).nivel, 'alta');
});

test('postula a todo y limpieza', () => {
  const l = [{ dni: '1', creada: '2026-12-01' }, { dni: '1', creada: '2026-11-20' }, { dni: '1', creada: '2026-12-07' }, { dni: '2', creada: '2026-12-07' }];
  assert.ok(postulaATodo(l, '1', '2026-12-08'));
  assert.ok(!postulaATodo(l, '1', '2027-01-15'));
  const r = aLimpiar([
    { estado: 'descartada', cv_path: 'a.pdf', revisada: '2026-08-01' },
    { estado: 'descartada', cv_path: 'b.pdf', revisada: '2026-11-30' },
    { estado: 'banco', actualizada: '2025-11-01' },
  ], '2026-12-08');
  assert.equal(r.cvDescartadas.length, 1);
  assert.equal(r.bancoVencido.length, 1);
});

test('requisitos en texto', () => {
  assert.deepEqual(requisitosTexto({ exp_min: 'sin', licencia: 'no' }), []);
  assert.deepEqual(requisitosTexto({ exp_min: '2a5', licencia: 'profesional' }), ['Experiencia: 2 a 5 años', 'Licencia profesional']);
});
