// Línea de tiempo del proceso (ficha del candidato y caso de Seguimiento).
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { todayISO } from '../lib/format.js';
import { lineaDeTiempo } from '../lib/lineaTiempo.js';

// Línea de tiempo: fecha real de cada paso y días entre uno y otro
// `inicio`: comienzo del proceso (entrevista o primera asignación a silla); si no se pasa, la entrevista.
export function lineaTiempoHtml(c, { inicio } = {}) {
  const { pasos, total, cerrado } = lineaDeTiempo(c, { hoy: todayISO(), stageMap: state.stageMap, ...(inicio !== undefined ? { inicio } : {}) });
  if (!pasos.some((p) => p.fecha)) return '';
  const f = (iso) => iso.split('-').reverse().join('/');
  const txt = (p) => (p.fecha ? f(p.fecha) : p.estado === 'hecho' ? 'Sin fecha' : p.estado === 'baja' ? 'Sin fecha' : 'Pendiente');
  return html`<section class="lt" aria-label="Línea de tiempo del proceso">
    <ol class="lt-pasos">${pasos.map((p) => html`<li class="lt-paso is-${p.estado}">
      ${p.dias != null ? html`<span class="lt-dias" title="Días desde el paso anterior">${p.dias} d</span>` : ''}
      <i aria-hidden="true"></i><b>${p.label}</b><small>${p.estado === 'programado' ? `Programado · ${f(p.fecha)}` : txt(p)}</small></li>`)}</ol>
    ${total != null ? html`<p class="lt-total"><b>${total} días</b> de proceso ${c.stage === 'cancelado' ? 'hasta la baja' : cerrado ? 'hasta el ingreso' : 'a hoy'}</p>` : ''}
  </section>`;
}

