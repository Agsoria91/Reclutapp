import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularDia, aHoras, fmtHora, tipoCodigo, alertaDia, largoCiclo } from '../src/lib/horas.js';

test('aHoras y fmtHora', () => {
  assert.equal(aHoras('20:30'), 20.5);
  assert.equal(aHoras(0.5), 12);
  assert.equal(aHoras(''), null);
  assert.equal(fmtHora(7.5), '07:30');
  assert.equal(fmtHora(26), '02:00');
});

test('jornada de 12 h de día: 8 comunes y 4 al 50 %', () => {
  const h = calcularDia({ codigo: 'D', ing: 8, egr: 20 }, { diagrama: '7x7' });
  assert.deepEqual([h.h_dia, h.h50, h.h100, h.noc], [8, 4, 0, 0]);
});

test('noche de 20 a 8: nocturnas de 21 a 6', () => {
  const h = calcularDia({ codigo: 'N', ing: 20, egr: 8 }, { diagrama: '7x7' });
  assert.equal(h.h_dia + h.noc, 8);
  assert.equal(h.noc + h.noc50, 9);
  assert.equal(h.h_dia + h.h50 + h.h100 + h.noc + h.noc50 + h.noc100, 12);
});

test('franco trabajado: todo al 100 % (o al 50 % si se elige)', () => {
  assert.equal(calcularDia({ codigo: 'FT', ing: 8, egr: 20 }).h100, 12);
  assert.equal(calcularDia({ codigo: 'FT', ing: 8, egr: 20, ft_pago: '50' }).h50, 12);
});

test('5x2: jornada de 9 h, sábado al 50 % hasta las 13 y domingo al 100 %', () => {
  const lun = calcularDia({ codigo: 'D', ing: 8, egr: 18 }, { diagrama: '5x2', diaSemana: 'Lun' });
  assert.deepEqual([lun.h_dia, lun.h50], [9, 1]);
  const sab = calcularDia({ codigo: 'X', ing: 9, egr: 15 }, { diagrama: '5x2', diaSemana: 'Sáb' });
  assert.deepEqual([sab.h50, sab.h100], [4, 2]);
  assert.equal(calcularDia({ codigo: 'X', ing: 9, egr: 15 }, { diagrama: '5x2', diaSemana: 'Dom' }).h100, 6);
});

test('segundo tramo pegado sigue la jornada', () => {
  const h = calcularDia({ codigo: 'D', ing: 6, egr: 12, ing2: 12, egr2: 18 }, { diagrama: '7x7' });
  assert.deepEqual([h.h_dia, h.h50], [8, 4]);
});

test('tipos de código, alertas y ciclo', () => {
  assert.equal(tipoCodigo('V'), 'vac');
  assert.equal(tipoCodigo('LM'), 'lic');
  assert.equal(tipoCodigo('FTD'), 'ft');
  assert.equal(tipoCodigo('F'), 'franco');
  assert.equal(alertaDia({ codigo: 'F', ing: 8, egr: 20 }), 'Franco con horario cargado');
  assert.equal(alertaDia({ codigo: 'D' }), 'Día trabajado sin horario');
  assert.equal(alertaDia({ codigo: 'D', ing: 8, egr: 20 }), '');
  assert.equal(largoCiclo('7x7'), 14);
  assert.equal(largoCiclo('10x5'), 15);
  assert.equal(largoCiclo('5x2'), 7);
});
