// "Sillas sin titular": cuando el titular de una silla se da de baja, se avisa en la campanita
// y en Para hoy, con la terna disponible para sentar al reemplazo (solo RRHH).
import { html } from '../lib/html.js';
import { state, stageOrder } from '../lib/store.js';
import { todayISO, fmtDate } from '../lib/format.js';
import { openDrawer, closeDrawer, stagePill, loadLocal, saveLocal } from './ui.js';
import { sillasSinTitular } from '../lib/ternasCaidas.js';
import { puntajeGrupo } from '../lib/evaluacion.js';

const CLAVE = 'reclutapp.sinTitular.ocultas';
const ocultas = () => new Set(loadLocal(CLAVE, []) || []);
export const sinTitular = () => (state.isStaff ? sillasSinTitular({ positions: state.positions, historial: state.historial, candidates: state.candidates,
  hoy: todayISO(), ocultas: ocultas(), orden: (c) => stageOrder(c.stage) }) : []);

export function abrirSinTitular() {
  const xs = sinTitular();
  const fila = (c, p, libre) => {
    const pt = puntajeGrupo(c._evals || []);
    return html`<li class="stc-cand">
      <span><b>${c.nombre}</b> ${stagePill(c.stage, { small: true })}${pt ? html` <small class="muted">${pt.pct}%</small>` : ''}
        ${libre ? '' : html`<small class="muted block">Titular en ${c._silla.puesto} · ${c._silla.yacimiento}</small>`}</span>
      ${libre ? html`<button type="button" class="btn btn--sm btn--primary" data-stc-sentar="${c.id}" data-pid="${p.id}">Sentar como titular</button>` : ''}
    </li>`;
  };
  const root = openDrawer(xs.length ? html`<div class="stc">${xs.map(({ p, clave, fecha, quien, disponibles, ocupados }) => html`<section class="card stc-silla">
      <header><div><strong>${p.puesto}</strong> <small class="muted">· ${p.yacimiento} · ${p.sector || ''}</small>
        <small class="muted block">${quien ? `${quien} se dio de baja` : 'El titular se dio de baja'} el ${fmtDate(fecha)}${p.fecha_objetivo ? ` · mes objetivo ${fmtDate(p.fecha_objetivo).slice(3)}` : ''}</small></div>
        <button type="button" class="btn btn--ghost btn--sm" data-stc-ocultar="${clave}">Ocultar</button></header>
      ${disponibles.length || ocupados.length ? html`<ul class="stc-lista">${disponibles.map((c) => fila(c, p, true))}${ocupados.map((c) => fila(c, p, false))}</ul>`
        : html`<p class="muted small vacio">No hay candidatos en la terna.</p>`}
      <div class="form-actions"><span class="spacer"></span><button type="button" class="btn btn--sm" data-stc-buscar="${p.id}">Buscar otro candidato</button></div>
    </section>`)}</div>` : html`<p class="muted vacio">No hay sillas que hayan quedado sin titular.</p>`, { title: 'Sillas sin titular por baja', wide: true });
  root.addEventListener('click', async (e) => {
    const s = e.target.closest('[data-stc-sentar]');
    if (s) {
      const c = state.candidates.find((x) => x.id === s.dataset.stcSentar); const p = state.positions.find((x) => x.id === s.dataset.pid);
      if (c && p && await (await import('../views/asignar.js')).sentar(c, p)) abrirSinTitular();
      return;
    }
    const o = e.target.closest('[data-stc-ocultar]');
    if (o) { saveLocal(CLAVE, [...ocultas(), o.dataset.stcOcultar]); abrirSinTitular(); return; }
    const b = e.target.closest('[data-stc-buscar]');
    if (b) { const p = state.positions.find((x) => x.id === b.dataset.stcBuscar); closeDrawer(); if (p) (await import('../views/asignar.js')).openAssignFromPosition(p); }
  });
}
