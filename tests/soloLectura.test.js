import test from 'node:test';
import assert from 'node:assert/strict';
import { esBotonQueGraba } from '../src/lib/soloLectura.js';

test('oculta los botones que graban', () => {
  for (const t of ['Guardar', '+ Nueva silla', 'Liberar silla', 'Aprobar', 'Pasar a candidato', 'Subir planillas', 'Registrar movimiento', '  Eliminar silla ']) {
    assert.equal(esBotonQueGraba(t), true, t);
  }
});
test('deja los que solo muestran', () => {
  for (const t of ['Ver ficha', 'Comparar terna', 'Descargar Excel', 'Modo reunión', 'Cancelar', 'Expandir todo', '', 'Historial']) {
    assert.equal(esBotonQueGraba(t), false, t);
  }
});
