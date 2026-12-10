import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extraerMail, extraerDni, extraerTelefono, normalizarTelefono, extraerNombre, extraerLocalidad, leerDatosCV } from '../src/lib/cvLectura.js';

test('mail', () => {
  assert.equal(extraerMail('Correo: Juan.Perez_88@Gmail.com.'), 'juan.perez_88@gmail.com');
  assert.equal(extraerMail('sin correo'), '');
});

test('DNI rotulado, por CUIL o suelto', () => {
  assert.equal(extraerDni('D.N.I.: 38.412.905'), '38412905');
  assert.equal(extraerDni('DNI N° 40118227'), '40118227');
  assert.equal(extraerDni('Documento: 7.123.456'), '7123456');
  assert.equal(extraerDni('CUIL 20-35904661-3'), '35904661');
  assert.equal(extraerDni('Nacido el 1/2/1990. 33.250.874 casado'), '33250874');
  assert.equal(extraerDni('Tel 2995123301'), '');
});

test('teléfono argentino normalizado', () => {
  assert.equal(normalizarTelefono('+54 9 299 512-3301'), '2995123301');
  assert.equal(normalizarTelefono('(0299) 15 512-3301'), '2995123301');
  assert.equal(normalizarTelefono('0299-4467788'), '2994467788');
  assert.equal(normalizarTelefono('15 512 3301'), '');
  assert.equal(extraerTelefono('DNI 38412905\nCelular: 299 15 466-2190'), '2994662190');
  assert.equal(extraerTelefono('DNI 38.412.905 nacido 1990', '38412905'), '');
});

test('nombre: rotulado, primeras líneas o archivo', () => {
  assert.deepEqual(extraerNombre('Nombre y apellido: LUCAS DANIEL FERREYRA\nDNI 1'), { nombre: 'Lucas Daniel Ferreyra', confianza: 'alta' });
  assert.deepEqual(extraerNombre('CURRICULUM VITAE\nMatías Gómez\nNeuquén'), { nombre: 'Matías Gómez', confianza: 'alta' });
  assert.deepEqual(extraerNombre('Datos personales\nTeléfono 299', 'CV_Brenda_Ojeda.pdf'), { nombre: 'Brenda Ojeda', confianza: 'baja' });
  assert.deepEqual(extraerNombre('Curriculum Vitae', 'cv final (2).pdf'), { nombre: '', confianza: 'baja' });
  assert.equal(extraerNombre('ANA MARÍA DE LA FUENTE').nombre, 'Ana María de la Fuente');
  assert.equal(extraerNombre('Operador de equipo\nJuan Paz').nombre, 'Juan Paz');
});

test('localidad: prefiere la ciudad a la provincia', () => {
  assert.equal(extraerLocalidad('Domicilio: Calle 1, Plottier, Neuquén'), 'Plottier');
  assert.equal(extraerLocalidad('Vivo en Neuquén capital'), 'Neuquén');
  assert.equal(extraerLocalidad('Barrio X, Cutral-Có'), 'Cutral Có');
  assert.equal(extraerLocalidad('Vive en Loncopué', ['Loncopué']), 'Loncopué');
  assert.equal(extraerLocalidad('Sin datos'), '');
});

test('CV completo y CV sin texto', () => {
  const t = 'CURRICULUM VITAE\nLucas Ferreyra\nDNI: 38.412.905\nCel: +54 9 299 512-3301\nlferreyra@correo.com\nCentenario, Neuquén\nExperiencia laboral...';
  assert.deepEqual(leerDatosCV(t, 'cv.pdf'), { sinTexto: false, nombre: 'Lucas Ferreyra', confianza: 'alta', dni: '38412905', telefono: '299 512-3301', mail: 'lferreyra@correo.com', localidad: 'Centenario' });
  assert.equal(leerDatosCV('   ', 'escaneo.pdf').sinTexto, true);
});

test('líneas de experiencia no son un nombre', async () => {
  const { extraerNombre } = await import('../src/lib/cvLectura.js');
  assert.deepEqual(extraerNombre('Experiencia laboral\nOperario en Empresa Demo SA\nDNI 35.904.661', 'CV final.pdf'), { nombre: '', confianza: 'baja' });
  assert.equal(extraerNombre('Jefe de Turno\nAna María de la Fuente', 'x.pdf').nombre, 'Ana María de la Fuente');
});
