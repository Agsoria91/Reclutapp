// Mis sillas (rol Entrevistador) y Posiciones (rol Facilitador, mis_sillas_facilitador): las sillas de su alcance con filtros por mes objetivo y etapa,
// agrupadas por yacimiento y sector. La base envía solo datos generales (sin básico, POS ni datos personales).
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { fmtDate, fmtMonth, norm, todayISO } from '../lib/format.js';
import { stagePill, filterGroup, toggleFilter, animateIn } from '../components/ui.js';
import { mHead, mKpis, mBarra, mChips, mPanel } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';

const filtros = { etapa: new Set(), area: new Set() };
let vista = null; // cubiertas | proceso | vacantes | vencidas
let buscar = '';
let soloPend = false;   // "Mostrar solo pendientes": oculta las sillas cubiertas
let mesSel = null;      // null = todos los meses; Set = los elegidos (vacío = ninguno)
let mesAbierto = false;

const cubierta = (p) => p.stage === 'ingresado';
const enProceso = (p) => !cubierta(p) && p.stage !== 'sin_candidato' && !!p.candidato_nombre;
const vacante = (p) => !cubierta(p) && !enProceso(p);
const mesDe = (p) => (p.fecha_objetivo ? fmtMonth(p.fecha_objetivo) : 'Sin fecha');
const etapaDe = (p) => state.stageMap[p.stage]?.label || p.stage || '—';
const areaDe = (p) => [p.yacimiento, p.sector].filter(Boolean).join(' · ') || '—';
const GET = { etapa: etapaDe, area: areaDe };
const VISTAS = { cubiertas: cubierta, proceso: enProceso, vacantes: vacante, vencidas: (p, hoy) => !cubierta(p) && p.fecha_objetivo && p.fecha_objetivo.slice(0, 7) < hoy.slice(0, 7) };

const pasa = (p, except) => Object.entries(filtros).every(([k, set]) => k === except || !set.size || set.has(GET[k](p)))
  && (except === 'mes' || mesSel === null || mesSel.has(mesDe(p))) && (!soloPend || !cubierta(p));
function opciones(ps, dim) {
  const m = new Map();
  ps.filter((p) => pasa(p, dim)).forEach((p) => { const v = (dim === 'mes' ? mesDe : GET[dim])(p); m.set(v, (m.get(v) || 0) + 1); });
  for (const v of (filtros[dim] || [])) if (!m.has(v)) m.set(v, 0);
  const orden = dim === 'mes' ? (a, b) => (ps.find((p) => mesDe(p) === a)?.fecha_objetivo || '9').localeCompare(ps.find((p) => mesDe(p) === b)?.fecha_objetivo || '9')
    : dim === 'etapa' ? (a, b) => (Object.values(state.stageMap).find((s) => s.label === a)?.orden ?? 99) - (Object.values(state.stageMap).find((s) => s.label === b)?.orden ?? 99)
    : (a, b) => a.localeCompare(b, 'es');
  return [...m.entries()].sort((a, b) => orden(a[0], b[0]));
}

export function render(el) {
  if (!state.isEntrevistador && !state.isFacilitador) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Esta sección es para supervisores y facilitadores.' })); return; }
  if (state.loading && !(state.misSillas || []).length) { el.innerHTML = String(mascot('loading')); return; }
  const hoy = todayISO();
  const todas = state.misSillas || [];
  let ps = todas.filter((p) => pasa(p));
  const base = ps;
  if (vista) ps = ps.filter((p) => VISTAS[vista](p, hoy));
  const q = norm(buscar);
  if (q) ps = ps.filter((p) => norm([p.puesto, p.candidato_nombre, p.yacimiento, p.sector].join(' ')).includes(q));
  const chips = Object.entries(filtros).flatMap(([d, set]) => [...set].map((v) => ({ dim: d, valor: v })));
  const meses = opciones(todas, 'mes');
  const resumenMes = mesSel === null ? 'Todos' : !mesSel.size ? 'Ninguno' : mesSel.size <= 2 ? [...mesSel].join(' + ') : `${mesSel.size} meses`;
  const desplegableMes = html`<div class="fmulti"><span class="fmulti-label">Mes objetivo</span>
    <details class="fmulti-box" data-ms-mes ${mesAbierto ? html`open` : ''}>
      <summary class="${mesSel !== null ? 'is-active' : ''}">${resumenMes}</summary>
      <div class="fmulti-pop" role="group" aria-label="Mes objetivo">
        <div class="fmulti-presets">
          <button type="button" class="btn btn--ghost btn--sm" data-ms-mes-todos>Todos</button>
          <button type="button" class="btn btn--ghost btn--sm" data-ms-mes-ninguno>Ninguno</button>
        </div>
        ${meses.map(([m, n]) => html`<label class="check fmulti-opt"><input type="checkbox" data-ms-mes-opt value="${m}" ${mesSel === null || mesSel.has(m) ? html`checked` : ''}><span>${m}</span><small>${n}</small></label>`)}
      </div></details></div>`;
  const botonPend = html`<button type="button" class="btn btn--sm ${soloPend ? 'btn--primary' : ''} ms-pend" data-ms-pend aria-pressed="${soloPend}">Mostrar solo pendientes</button>`;
  const k = (id, icono, label, n, sub, tono) => ({ icono, label, valor: n, id: 'ms-' + id, sub, tono, attrs: `data-msvista="${id}"`, sel: vista === id });

  const grupos = new Map();
  [...ps].sort((a, b) => `${a.yacimiento} ${a.sector} ${a.puesto}`.localeCompare(`${b.yacimiento} ${b.sector} ${b.puesto}`, 'es', { numeric: true }))
    .forEach((p) => { const g = `${p.yacimiento || ''}|${p.sector || ''}`; if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(p); });

  el.innerHTML = String(html`
  ${mHead({ titulo: state.isEntrevistador ? 'Mis sillas' : 'Posiciones', sub: `${todas.length} ${todas.length === 1 ? 'silla' : 'sillas'} ${state.isEntrevistador ? 'a cargo' : 'de mi sector'}` })}
  ${mBarra({ seccion: 'missillas', buscar: { id: 'ms-buscar', placeholder: 'Buscar puesto o persona', valor: buscar }, nFiltros: chips.length, extra: html`${desplegableMes}${botonPend}` })}
  ${mChips(chips, 'ms-limpiar')}
  ${mPanel('missillas', html`
    ${filterGroup({ dim: 'etapa', label: 'Etapa', options: opciones(todas, 'etapa'), selected: filtros.etapa })}
    ${filterGroup({ dim: 'area', label: 'Área · sector', options: opciones(todas, 'area'), selected: filtros.area })}`)}
  ${mKpis([
    k('cubiertas', 'alta', 'Cubiertas', base.filter(cubierta).length, `de ${base.length} sillas`, 'ok'),
    k('proceso', 'candidatos', 'En proceso', base.filter(enProceso).length, 'con candidato asignado'),
    k('vacantes', 'posiciones', 'Vacantes', base.filter(vacante).length, 'sin candidato', base.some(vacante) ? 'aviso' : ''),
    k('vencidas', 'reloj', 'Vencidas', base.filter((p) => VISTAS.vencidas(p, hoy)).length, 'mes objetivo ya pasado', base.some((p) => VISTAS.vencidas(p, hoy)) ? 'alerta' : ''),
  ])}
  <div class="m-cuerpo">
  ${!ps.length ? mascot('empty', { compact: true, size: 110, text: todas.length ? 'No hay sillas con estos filtros.' : 'No tenés sillas asignadas.' })
    : [...grupos.entries()].map(([g, xs]) => { const [yac, sec] = g.split('|'); const c = xs.filter(cubierta).length; return html`<section class="card me-sillas">
      <header class="me-sillas-head"><span class="tag">${yac}</span><b>${sec || 'Sin sector'}</b><span class="spacer"></span>
        <span class="me-sillas-prog"><span class="ev-track"><span style="width:${Math.round((c / xs.length) * 100)}%"></span></span><small><b>${c}</b>/${xs.length} cubiertas</small></span></header>
      <div class="table-wrap"><table class="tbl tbl--tarjetas">
        <thead><tr><th>Puesto</th><th>Persona asignada</th><th>Etapa</th><th class="hide-sm">Terna</th><th>Mes objetivo</th><th class="hide-sm">Ingreso</th></tr></thead>
        <tbody>${xs.map((p) => html`<tr>
          <td data-th="Puesto"><strong>${p.puesto}</strong><small class="muted block">${[p.diagrama, p.turno].filter(Boolean).join(' · ')}</small></td>
          <td data-th="Persona">${p.candidato_nombre || html`<span class="muted">— vacante —</span>`}${p.procedencia ? html`<small class="muted block">${p.procedencia}</small>` : ''}</td>
          <td data-th="Etapa">${stagePill(p.stage, { small: true })}</td>
          <td data-th="Terna" class="hide-sm">${p.en_terna ? `${p.en_terna} en proceso` : ''}</td>
          <td data-th="Mes objetivo" class="${VISTAS.vencidas(p, hoy) ? 'ms-vencida' : ''}">${p.fecha_objetivo ? fmtMonth(p.fecha_objetivo) : ''}</td>
          <td data-th="Ingreso" class="hide-sm">${p.fecha_ingreso ? fmtDate(p.fecha_ingreso) : p.ingreso_previsto ? html`<span class="muted">previsto ${fmtDate(p.ingreso_previsto)}</span>` : ''}</td>
        </tr>`)}</tbody></table></div></section>`; })}
  </div>`);
  animateIn(el);

  if (!el._bound) {
    el._bound = true;
    el.addEventListener('click', (e) => {
      const f = e.target.closest('[data-filter]');
      if (f && filtros[f.dataset.filter]) { toggleFilter(filtros, f.dataset.filter, f.dataset.value); render(el); return; }
      const ch = e.target.closest('[data-chip-dim]');
      if (ch && filtros[ch.dataset.chipDim]) { filtros[ch.dataset.chipDim].delete(ch.dataset.chipValor); render(el); return; }
      if (e.target.closest('[data-act="ms-limpiar"]')) { Object.values(filtros).forEach((s) => s.clear()); render(el); return; }
      if (e.target.closest('[data-ms-pend]')) { soloPend = !soloPend; render(el); return; }
      if (e.target.closest('[data-ms-mes-todos]')) { mesSel = null; mesAbierto = true; render(el); return; }
      if (e.target.closest('[data-ms-mes-ninguno]')) { mesSel = new Set(); mesAbierto = true; render(el); return; }
      const sm = e.target.closest('[data-ms-mes] > summary');
      if (sm) { e.preventDefault(); mesAbierto = !mesAbierto; sm.parentElement.open = mesAbierto; return; }
      const v = e.target.closest('[data-msvista]');
      if (v) { vista = vista === v.dataset.msvista ? null : v.dataset.msvista; render(el); }
    });
    el.addEventListener('change', (e) => {
      const o = e.target.closest('[data-ms-mes-opt]');
      if (!o) return;
      if (mesSel === null) mesSel = new Set(opciones(state.misSillas || [], 'mes').map(([m]) => m));
      if (o.checked) mesSel.add(o.value); else mesSel.delete(o.value);
      if (mesSel.size === opciones(state.misSillas || [], 'mes').length) mesSel = null;
      mesAbierto = true; render(el);
    });
    document.addEventListener('click', (e) => {
      if (mesAbierto && el.isConnected && !e.target.closest('[data-ms-mes]')) { mesAbierto = false; el.querySelectorAll('[data-ms-mes]').forEach((d) => { d.open = false; }); }
    });
    el.addEventListener('input', (e) => {
      if (e.target.id !== 'ms-buscar') return;
      buscar = e.target.value; const pos = e.target.selectionStart;
      render(el);
      const i = el.querySelector('#ms-buscar'); i?.focus(); i?.setSelectionRange(pos, pos);
    });
  }
}
