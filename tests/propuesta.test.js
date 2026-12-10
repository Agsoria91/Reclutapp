import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tieneGimnasio, datosPropuesta, tituloPropuesta, faltantesPropuesta, fmtDni, numero, textoBasico, saludoDe, nombreArchivo } from '../src/lib/propuesta.js';

test('formatos', () => {
  assert.equal(fmtDni('31637775'), '31.637.775');
  assert.equal(numero('641.105,15'), 641105.15);
  assert.equal(numero('641105.15'), 641105.15);
  assert.equal(numero(''), null);
  assert.equal(textoBasico(641105.15), '$ 641.105,15 + Adicionales de Convenio');
  assert.equal(saludoDe('DIAZ JONATAN'), 'Jonatan');
  assert.equal(saludoDe('ROSAS DIEGO NICOLAS'), 'Rosas Diego Nicolas');
  assert.equal(saludoDe('Ensayo Ejemplo, Camila'), 'Camila');
  assert.equal(nombreArchivo('Ñandú Peña, José'), 'Propuesta_EFiS_Nandu_Pena_Jose.pdf');
});
test('datos de la silla y faltantes', () => {
  const d = datosPropuesta({ nombre: 'Prueba Juan', dni: '40111059' }, { encuadre: 'PP', categoria: 'I', puesto_convenio: 'Oficial mecánico', basico: '641105.15', yacimiento: 'LT2E' }, { yacimientos: [{ codigo: 'LT2E', nombre: 'Los Toldos II Este' }] });
  assert.equal(d.convenio, 'CCT 644/12 - Petroleros Privados de Río Negro, Neuquén y La Pampa');
  assert.equal(d.lugar, 'Los Toldos II Este (LT2E)');
  assert.equal(d.nombre, 'PRUEBA JUAN');
  assert.deepEqual(faltantesPropuesta(d), []);
  assert.deepEqual(faltantesPropuesta(datosPropuesta({ nombre: 'X Y' }, {})), ['DNI', 'Categoría', 'Sueldo básico']);
});

test('gimnasio solo en Fortín de Piedra y Los Toldos II Este', () => {
  assert.equal(tieneGimnasio('Fortín de Piedra (FDP)'), true);
  assert.equal(tieneGimnasio('Los Toldos II Este (LT2E)'), true);
  assert.equal(tieneGimnasio('Los Toldos I Norte (LT1N)'), false);
  assert.equal(tieneGimnasio('Agua Salada (ASAL)'), false);
});

test('título del convenio en la propuesta: la categoría I no alcanza sola', () => {
  const puestos = [{ puesto: 'Ingresante (sin experiencia)', titulo: 'II', categoria: 'A' }, { puesto: 'Ingresante (sin experiencia)', titulo: 'III', categoria: 'I' },
    { puesto: 'Oficial electricista', titulo: 'II', categoria: 'I' }, { puesto: 'Oficial electricista', titulo: 'III', categoria: 'VIII' }];
  assert.equal(tituloPropuesta({ categoria: 'I', convenio: 'III - Servicios Especiales' }, puestos), 'III');
  assert.equal(tituloPropuesta({ categoria: 'I', puesto_convenio: 'Ingresante (sin experiencia)' }, puestos), 'III');
  assert.equal(tituloPropuesta({ categoria: 'I', puesto_convenio: 'Oficial electricista' }, puestos), 'II');
  assert.equal(tituloPropuesta({ categoria: 'C' }, []), 'II');
  assert.equal(tituloPropuesta({ categoria: 'IV' }, []), 'III');
  assert.equal(datosPropuesta({}, { categoria: 'I', convenio: 'III - Servicios Especiales' }).titulo, 'III');
});
