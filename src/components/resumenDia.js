// Franja "Resumen del día" (saludo + números del día según el rol). Cálculos en lib/resumenDia.js.
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { todayISO } from '../lib/format.js';
import { saludo, fechaLarga, nombreCorto, resumenRRHH, resumenSupervisor, resumenFacilitador } from '../lib/resumenDia.js';
import { preingresoProgress } from './ingreso.js';
import { clinicaCanon } from './examen.js';
import { icono } from './iconos.js';

// destinos al tocar una tarjeta (las que no figuran no llevan a ningún lado)
const DESTINOS = {
  entrevistas: () => { location.hash = '#/agenda'; },
  turnos: () => { location.hash = '#/agenda'; },
  ingresos: async () => { const m = await import('../views/ingresos.js'); if (document.querySelector('[data-resumen="ingresos"].rd-it--aviso')) m.elegirVista('falta'); location.hash = '#/ingresos'; },
  revisar: async () => (await import('./paraHoy.js')).irA('entrevistas'),
  'sup-hoy': async () => (await import('./paraHoy.js')).irA('sup-hoy'),
  'sup-espera': async () => (await import('./paraHoy.js')).irA('sup-espera'),
  'sup-ingresos': async () => (await import('./paraHoy.js')).irA('sup-ingresos'),
};

function franja(items, { chico = false, extra = '' } = {}) {
  const hoy = todayISO();
  const nombre = nombreCorto(state.session?.user?.email);
  return html`<section class="rd ${chico ? 'rd--chico' : ''}" aria-label="Resumen del día">
    <div class="rd-hola"><b>${saludo(new Date().getHours())}${nombre ? `, ${nombre}` : ''}</b><span>${fechaLarga(hoy)}</span></div>
    <div class="rd-items">${items.map((it) => {
      const cuerpo = html`<i class="rd-ico">${icono(it.icono)}</i><span class="rd-txt"><b class="rd-n">${it.n}</b><span class="rd-t">${it.titulo}</span><small>${it.sub}</small></span>`;
      const cls = `rd-it ${it.tono ? `rd-it--${it.tono}` : ''}`;
      return DESTINOS[it.k] ? html`<button type="button" class="${cls}" data-resumen="${it.k}">${cuerpo}</button>` : html`<div class="${cls}">${cuerpo}</div>`;
    })}</div>${extra}</section>`;
}

// extra: lo que se suma debajo de las tarjetas (en Posiciones, los pendientes de "Para hoy")
export function resumenDiaRRHH({ extra = '' } = {}) {
  if (!state.isStaff) return '';
  return franja(resumenRRHH({ candidates: state.candidates, positions: state.positions, evaluaciones: state.evaluaciones || [], hoy: todayISO(),
    faltaPre: (c) => preingresoProgress(c).missing.length > 0, clinica: clinicaCanon }), { extra });
}
export function resumenDiaSupervisor() {
  return franja(resumenSupervisor({ mis: state.misEntrevistas || [], sillas: state.misSillas || [], hoy: todayISO() }), { chico: true });
}
export function resumenDiaFacilitador(datos) {
  return franja(resumenFacilitador({ ...datos, hoy: todayISO() }), { chico: true });
}

document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-resumen]');
  if (b && DESTINOS[b.dataset.resumen]) DESTINOS[b.dataset.resumen]();
});
