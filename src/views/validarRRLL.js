// "Para validar" (Relaciones Laborales): candidatos en etapa Validación RRLL para validar con el sindicato.
// Laborales ve los datos que necesita (DNI, puesto de convenio, categoría y básico salen de la silla),
// abre el CV y marca "Validado" con fecha. Al marcarlo, RRHH lo ve en su campanita con la fecha.
import { html } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { todayISO } from '../lib/format.js';
import { toast, animateIn } from '../components/ui.js';
import { mHead, mKpis } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';
import { openCandidate } from './ficha/ficha.js';

let vista = null; // null = todos | 'pend' | 'val'

const dm = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '');
const money = (n) => (n == null || n === '' ? '—' : '$ ' + Number(n).toLocaleString('es-AR'));
const sillaDe = (c) => c._silla || (state.positions || []).find((p) => p.candidate_id === c.id) || null;

export function render(el) {
  if (!state.isLaborales && !state.isStaff) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Esta sección es de Relaciones Laborales.' })); return; }
  if (state.loading && !(state.candidates || []).length) { el.innerHTML = String(mascot('loading')); return; }

  const cands = (state.candidates || []).filter((c) => c.stage === 'validacion_rrll')
    .sort((a, b) => (a.validacion_sindicato ? 1 : 0) - (b.validacion_sindicato ? 1 : 0) || (a.en_entrevista || '').localeCompare(b.en_entrevista || ''));
  const pend = cands.filter((c) => !c.validacion_sindicato);
  const val = cands.filter((c) => c.validacion_sindicato);
  const rows = vista === 'pend' ? pend : vista === 'val' ? val : cands;

  el.innerHTML = String(html`
    ${mHead({ titulo: 'Para validar', sub: 'Personal en validación de Relaciones Laborales para validar con el sindicato.' })}
    ${mKpis([
      { icono: 'reloj', label: 'Para validar', valor: pend.length, tono: 'alerta', act: 'pend', sel: vista === 'pend', sub: 'pendientes del sindicato' },
      { icono: 'revisar', label: 'Validados', valor: val.length, tono: 'ok', act: 'val', sel: vista === 'val', sub: 'ya validados' },
      { icono: 'candidatos', label: 'Total en RRLL', valor: cands.length, act: 'todos', sel: !vista },
    ])}
    <section class="card">
      ${rows.length ? tabla(rows) : html`<p class="vacio">${cands.length ? 'Nada con ese filtro.' : 'No hay candidatos en validación RRLL por ahora.'}</p>`}
    </section>`);
  animateIn(el);
  if (!el._bound) { el._bound = true; enganchar(el); }
}

function tabla(rows) {
  const hoy = todayISO();
  return html`<div class="table-wrap"><table class="tbl is-clickable">
    <thead><tr>
      <th>Nombre</th><th>DNI</th><th class="hide-sm">Área · Servicio</th><th class="hide-sm">Puesto · Convenio</th>
      <th class="hide-sm">Categoría</th><th class="num">Básico</th><th class="hide-sm">Yacimiento</th><th>CV</th><th>Validación</th>
    </tr></thead>
    <tbody>${rows.map((c) => {
    const s = sillaDe(c);
    return html`<tr data-id="${c.id}" tabindex="0">
      <td data-th="Nombre"><strong>${c.nombre}</strong></td>
      <td data-th="DNI">${c.dni || '—'}</td>
      <td data-th="Área · Servicio" class="hide-sm">${[c.area, c.servicio].filter(Boolean).join(' · ') || '—'}</td>
      <td data-th="Puesto · Convenio" class="hide-sm">${s?.puesto || c.posicion || '—'}${s?.puesto_convenio ? html` <small class="muted">· ${s.puesto_convenio}</small>` : ''}</td>
      <td data-th="Categoría" class="hide-sm">${s?.categoria || '—'}</td>
      <td data-th="Básico" class="num">${money(s?.basico)}</td>
      <td data-th="Yacimiento" class="hide-sm">${s?.yacimiento || c.area || '—'}</td>
      <td data-th="CV">${c.cv_path ? html`<button type="button" class="btn btn--ghost btn--sm" data-cv="${c.id}">Ver CV</button>` : html`<span class="muted">—</span>`}</td>
      <td data-th="Validación">${c.validacion_sindicato
    ? html`<span class="tag tag--ok">Validado ${dm(c.validacion_sindicato)}</span> <button type="button" class="btn btn--ghost btn--sm" data-ot data-quitar="${c.id}">Quitar</button>`
    : html`<span class="val-marca"><input type="date" class="val-date" data-ot value="${hoy}" aria-label="Fecha de validación"><button type="button" class="btn btn--primary btn--sm" data-ot data-validar="${c.id}">Marcar validado</button></span>`}</td>
    </tr>`;
  })}</tbody></table></div>`;
}

function enganchar(el) {
  el.addEventListener('click', async (e) => {
    const cv = e.target.closest('[data-cv]');
    if (cv) {
      const c = (state.candidates || []).find((x) => x.id === cv.dataset.cv);
      if (!c?.cv_path) return;
      const { data, error } = await sb.storage.from('cvs').createSignedUrl(c.cv_path, 120);
      if (error) { toast('No se pudo abrir el CV', 'error'); return; }
      window.open(data.signedUrl, '_blank', 'noopener');
      return;
    }
    const kpi = e.target.closest('[data-kpi]');
    if (kpi) { vista = kpi.dataset.kpi === 'todos' ? null : kpi.dataset.kpi; render(el); return; }
    const marcar = e.target.closest('[data-validar]');
    if (marcar) {
      const fecha = marcar.closest('.val-marca')?.querySelector('.val-date')?.value || todayISO();
      marcar.disabled = true;
      const { error } = await sb.rpc('validar_sindicato', { p_candidate: marcar.dataset.validar, p_fecha: fecha });
      if (error) { toast('No se pudo guardar la validación', 'error'); marcar.disabled = false; return; }
      toast('Validación con el sindicato guardada', 'ok');
      await loadAll({ silent: true });
      return;
    }
    const quitar = e.target.closest('[data-quitar]');
    if (quitar) {
      quitar.disabled = true;
      const { error } = await sb.rpc('validar_sindicato', { p_candidate: quitar.dataset.quitar, p_fecha: null });
      if (error) { toast('No se pudo quitar la validación', 'error'); quitar.disabled = false; return; }
      await loadAll({ silent: true });
      return;
    }
    const tr = e.target.closest('tr[data-id]');
    if (tr && !e.target.closest('button, input')) openCandidate(tr.dataset.id);
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) openCandidate(e.target.dataset.id); });
}
