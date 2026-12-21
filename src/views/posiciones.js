import { html, raw, $ } from '../lib/html.js';
import { state, loadAll, set } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { fmtMonth, fmtMoney, todayISO, norm, pct, fmtDate } from '../lib/format.js';
import { applyFilters, countBy, positionKpis, pendingByTarget, isCovered, hasPerson, isLate, monthKey } from '../lib/kpis.js';
import {
  stagePill, filterGroup, selectFilter, multiSelectFilter, toggleFilter, pickField, kpi, openDrawer, closeDrawer, toast, toastDeshacer, formData, field,
  confirmDialog, saveLocal, loadLocal, serializeFilters, restoreFilters, datalist,
  animateIn,
} from '../components/ui.js';
import { historialSilla } from '../components/historial.js';
import { avisarCambioDeEtapa } from '../components/avisos.js';
import { mascot } from '../components/mascot.js';
import { mHead, mBarra, mChips, mPanel, mKpis, mTabs, subTab } from '../components/moderno.js';
import { openAssignFromPosition } from './asignar.js';
import { paraHoy, irA } from '../components/paraHoy.js';
import { resumenDiaRRHH } from '../components/resumenDia.js';
import { convenioFields, bindConvenio, convenioLabel } from '../components/ingreso.js';

const DIMS = ['area', 'sector', 'stage', 'cobertura', 'procedencia', 'mes'];
const KEY = 'reclutapp.pos.filters';
const saved = loadLocal(KEY, {});
export const posFilters = restoreFilters(saved, DIMS);
let search = '';
export function buscarEnPosiciones(t) { search = t; }
let soloPendientes = !!saved.soloPendientes;
// Vista elegida desde un indicador: pendientes, sin candidato o vencidas
let vista = null;
const VISTAS = {
  pend: ['Faltan cubrir', (p) => !isCovered(p)],
  sin: ['Sin candidato', (p) => !isCovered(p) && !hasPerson(p)],
  venc: ['Vencidas', (p) => isLate(p, todayISO())],
};
// para entrar con una vista ya elegida (desde "Para hoy"): pendientes del mes en curso
export function elegirVencenEsteMes() {
  posFilters.mes = new Set([monthKey(todayISO())]); vista = 'pend'; soloPendientes = false;
  persist();
}

export const posGetters = {
  area: (p) => p.yacimiento,
  sector: (p) => p.sector || '—',
  stage: (p) => state.stageMap[p.stage]?.label || p.stage,
  cobertura: (p) => p.tipo_cobertura || '—',
  // misma procedencia aunque venga escrita distinto (mayúsculas, espacios)
  procedencia: (p) => { const t = String(p.procedencia || '').trim().replace(/\s+/g, ' '); return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : 'Sin dato'; },
  // la fecha objetivo cuenta por mes/año
  mes: (p) => monthKey(p.fecha_objetivo) || 'sin-fecha',
};

export function filteredPositions({ ignoreSearch = false, ignoreVista = false } = {}) {
  let rows = applyFilters(state.positions, posFilters, posGetters);
  if (soloPendientes) rows = rows.filter((p) => !isCovered(p));
  if (vista && !ignoreVista) rows = rows.filter(VISTAS[vista][1]);
  if (!ignoreSearch && search) {
    const q = norm(search);
    rows = rows.filter((p) => norm([p.puesto, p.candidato_nombre, p.pos_sap, p.sector].join(' ')).includes(q));
  }
  return rows;
}

// Opciones de un filtro calculadas sobre lo filtrado por las OTRAS dimensiones,
// así los conteos de cada pill reflejan la combinación actual.
function optionsFor(dim) {
  const others = { ...posFilters, [dim]: new Set() };
  const rows = applyFilters(state.positions, others, posGetters);
  const counts = countBy(rows, posGetters[dim]);
  if (dim === 'stage') {
    const order = (label) => state.stages.find((s) => s.label === label)?.orden ?? 999;
    counts.sort((a, b) => order(a[0]) - order(b[0]));
  } else if (dim === 'mes') {
    counts.sort((a, b) => (a[0] === 'sin-fecha') - (b[0] === 'sin-fecha') || a[0].localeCompare(b[0]));
  } else counts.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es'));
  for (const v of posFilters[dim]) if (!counts.some(([k]) => k === v)) counts.push([v, 0]);
  return counts;
}

export function presentHash() {
  const q = new URLSearchParams();
  for (const d of DIMS) if (posFilters[d].size) q.set(d, [...posFilters[d]].join('|'));
  if (soloPendientes) q.set('pend', '1');
  return '#/presentar' + (q.toString() ? '?' + q : '');
}

let openGroups = new Set(loadLocal('reclutapp.pos.open', []));
let openMulti = null; // desplegable múltiple abierto (se mantiene abierto al re-dibujar)

function stagePresets() {
  // solo etapas que existen en el mapa, para no sumar opciones vacías
  const present = new Set(state.positions.map((p) => p.stage));
  const st = state.stages.filter((s) => present.has(s.code));
  const labels = st.map((s) => s.label);
  const ing = state.stageMap.ingresado?.label;
  const enProceso = st.filter((s) => s.es_activa).map((s) => s.label);
  return [['Todos menos Ingresado', labels.filter((l) => l !== ing)], ['Solo en proceso', enProceso]];
}

export function render(el) {
  if (state.loading && !state.positions.length) { el.innerHTML = String(mascot('loading')); return; }
  if (state.error) { el.innerHTML = String(mascot('error', { text: state.error })); return; }

  const today = todayISO();
  const rows = filteredPositions();
  const base = filteredPositions({ ignoreSearch: true, ignoreVista: true });
  const cubInternos = base.filter((p) => isCovered(p) && p.tipo_cobertura === 'Movimiento interno').length;
  const k = positionKpis(base, today);
  const pend = pendingByTarget(base, today);
  const staff = state.isStaff;

  // agrupar por área › sector
  const groups = new Map();
  for (const p of rows) {
    const g = `${p.yacimiento}|||${p.sector || 'Sin sector'}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  const sortedGroups = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  const allOpen = sortedGroups.length && sortedGroups.every(([g]) => openGroups.has(g));
  const tab = subTab('posiciones', ['mapa', 'meses', 'etapas'], 'mapa');
  const desdeMapa = loadLocal('reclutapp.desdeMapa', null);

  el.innerHTML = String(html`
  ${mHead({ titulo: desdeMapa ? `Posiciones · ${[...posFilters.area].join(', ')}` : 'Posiciones', sub: `${k.total} sillas · ${pct(k.cubiertas, k.total)}% cubiertas`, acciones: html`
    ${desdeMapa ? html`<button class="btn btn--ghost" data-act="volver-mapa">← Volver al mapa</button>` : ''}
    ${staff ? html`<button class="btn btn--ghost" data-act="new">+ Nueva silla</button>` : ''}
    ${state.soloLectura ? html`<span data-ot><button class="btn btn--ghost" data-act="ot-abrir">Pedir nueva silla</button></span>` : ''}
    ${staff && (state.solicitudesOT || []).length ? html`<span data-ot><button class="btn btn--ghost" data-act="ot-pedidos">Pedidos de OT${pendOT() ? ` (${pendOT()})` : ''}</button></span>` : ''}
    <a class="btn btn--primary" href="#/reunion${linkReunion()}">Modo reunión</a>` })}
  ${desdeMapa ? paraHoy() : resumenDiaRRHH({ extra: paraHoy({ dentro: true }) })}
  ${staff ? avisoPosSap() : ''}
  ${mBarra({ seccion: 'posiciones', buscar: { id: 'pos-search', placeholder: 'Buscar puesto, persona o POS SAP', valor: search },
    nFiltros: ['area', 'sector', 'stage', 'cobertura', 'procedencia'].reduce((n, d) => n + posFilters[d].size, 0) + (soloPendientes ? 1 : 0),
    extra: multiSelectFilter({ dim: 'mes', label: 'Mes objetivo', options: optionsFor('mes'), selected: posFilters.mes, presets: monthPresets(), open: openMulti === 'mes', labelOf: mesLabel }) })}
  ${mChips([...['area', 'sector', 'stage', 'cobertura', 'procedencia', 'mes'].flatMap((d) => [...posFilters[d]].map((v) => ({ dim: d, valor: v, texto: d === 'mes' ? mesLabel(v) : d === 'stage' ? (state.stageMap[v]?.label || v) : v }))),
    ...(soloPendientes ? [{ attrs: 'data-act="pos-solo-pend"', texto: 'Solo pendientes' }] : []),
    ...(vista ? [{ attrs: 'data-act="pos-vista-off"', texto: VISTAS[vista][0] }] : [])], 'pos-clear')}
  ${mPanel('posiciones', html`
    ${filterGroup({ dim: 'area', label: 'Área', options: optionsFor('area'), selected: posFilters.area })}
    ${filterGroup({ dim: 'sector', label: 'Sector', options: optionsFor('sector'), selected: posFilters.sector, allLabel: 'Todos' })}
    <div class="filters-row">
      ${multiSelectFilter({ dim: 'stage', label: 'Estado', options: optionsFor('stage'), selected: posFilters.stage, presets: stagePresets(), open: openMulti === 'stage' })}
      ${selectFilter({ dim: 'cobertura', label: 'Cobertura', options: optionsFor('cobertura'), selected: posFilters.cobertura, allLabel: 'Todas' })}
      ${multiSelectFilter({ dim: 'procedencia', label: 'Procedencia', options: optionsFor('procedencia'), selected: posFilters.procedencia, allLabel: 'Todas', open: openMulti === 'procedencia' })}
      <label class="check"><input type="checkbox" id="pos-pend" ${raw(soloPendientes ? 'checked' : '')}> Solo pendientes</label>
    </div>`)}
  ${mKpis([
    { icono: 'posiciones', label: 'Sillas cubiertas', valor: k.cubiertas, id: 'pos-cub', barra: pct(k.cubiertas, k.total),
      delta: { n: base.filter((p) => isCovered(p) && p.fecha_ingreso && p.fecha_ingreso >= today.slice(0, 8) + '01' && p.fecha_ingreso <= today).length, txt: 'este mes', titulo: 'Sillas cubiertas con ingreso en el mes en curso' },
      sub: html`<b>${pct(k.cubiertas, k.total)}%</b> de ${k.total} · ${cubInternos} por mov. interno` },
    { icono: 'reloj', label: 'Faltan cubrir', valor: k.pendientes, id: 'pos-pend', attrs: 'data-vista="pend"', sel: vista === 'pend', sub: html`<b>${k.enProceso}</b> en proceso · <b>${k.sinCandidato}</b> sin candidato` },
    { icono: 'candidatos', label: 'Sin candidato', valor: k.sinCandidato, id: 'pos-sin', attrs: 'data-vista="sin"', sel: vista === 'sin', tono: k.sinCandidato ? 'aviso' : '', sub: 'sillas a buscar' },
    { icono: 'documento', label: 'Vencidas', valor: k.vencidas, id: 'pos-venc', attrs: 'data-vista="venc"', sel: vista === 'venc', tono: k.vencidas ? 'alerta' : 'ok', sub: 'mes objetivo pasado' },
  ])}
  ${mTabs('posiciones', [['mapa', `Mapa · ${rows.length}`], ['meses', 'Por mes objetivo'], ['etapas', 'Por etapa']], tab)}
  <div class="m-cuerpo">
  ${tab === 'etapas' ? resumenEtapas(base) : ''}
  ${tab === 'meses' ? html`<section class="card">
    <h2 class="card-title">Faltan cubrir, por mes objetivo</h2>
    ${pend.length ? pendingTable(pend, k.pendientes) : html`<p class="muted vacio">No quedan posiciones pendientes con estos filtros.</p>`}
  </section>` : tab === 'etapas' ? '' : html`<section class="card groups-card">
    <header class="list-head">
      <h2 class="card-title">Sillas por área y sector <small class="muted">${rows.length}</small></h2>
      ${sortedGroups.length ? html`<button class="btn btn--ghost btn--sm" data-act="toggle-all">${allOpen ? 'Contraer todo' : 'Expandir todo'}</button>` : ''}
    </header>
    ${rows.length ? html`<div class="groups">${sortedGroups.map(([key, ps]) => groupBlock(key, ps, today, staff))}</div>` : mascot('empty')}
  </section>`}
  </div>
  ${staff ? datalists() : ''}
  `);

  bind(el);
  animateIn(el);
}

// Por etapa: sillas que faltan cubrir (sin candidato y con personas en proceso), por sector › puesto y etapa
// (también para el lector). "Sin candidato" entra para contar los puestos que faltan (pedido del usuario, 16/12/2026).
// Las tarjetas filtran por etapa; cada sector se abre o cierra al tocarlo.
const etSel = new Set();
const etAbiertos = new Set();
function resumenEtapas(base) {
  const todas = base.filter((p) => p.stage && !['ingresado', 'cancelado'].includes(p.stage));
  const etapasTodas = state.stages.filter((s) => todas.some((p) => p.stage === s.code)).sort((a, b) => a.orden - b.orden);
  for (const c of [...etSel]) if (!etapasTodas.some((s) => s.code === c)) etSel.delete(c);
  if (!todas.length) return html`<section class="card"><h2 class="card-title">Sillas pendientes por etapa</h2><p class="muted">No hay sillas pendientes con estos filtros.</p></section>`;
  const xs = etSel.size ? todas.filter((p) => etSel.has(p.stage)) : todas;
  const etapas = etSel.size ? etapasTodas.filter((s) => etSel.has(s.code)) : etapasTodas;
  const color = (s) => `var(--st-${s.color || 'neutral'})`;
  const cuenta = (lista, code) => lista.filter((p) => p.stage === code).length;
  const sectores = [...new Set(xs.map((p) => p.sector || 'Sin sector'))].sort((a, b) => a.localeCompare(b, 'es'));
  const todosAbiertos = sectores.length && sectores.every((x) => etAbiertos.has(x));
  const burbuja = (n, s) => (n ? html`<span class="et-n" style="--et:${color(s)}">${n}</span>` : '');
  return html`
  <section class="et-cards" role="group" aria-label="Filtrar por etapa">${etapasTodas.map((s) => html`<button type="button" class="et-card ${etSel.has(s.code) ? 'is-sel' : etSel.size ? 'is-dim' : ''}" style="--et:${color(s)}" data-et-card="${s.code}" aria-pressed="${etSel.has(s.code)}"><b>${cuenta(todas, s.code)}</b><span>${s.label}</span></button>`)}</section>
  <section class="card et-tabla-card">
    <header class="list-head">
      <h2 class="card-title">Sillas pendientes por etapa <small class="muted">${xs.length}${etSel.size ? ` · ${etapas.map((s) => s.label).join(', ')}` : ' · por sector y puesto'}</small></h2>
      <div class="et-acciones">
        ${etSel.size ? html`<button type="button" class="btn btn--ghost btn--sm" data-et-limpiar>Ver todas las etapas</button>` : ''}
        <button type="button" class="btn btn--ghost btn--sm" data-et-todo>${todosAbiertos ? 'Contraer todo' : 'Expandir todo'}</button>
      </div>
    </header>
    <div class="table-wrap"><table class="tbl et-tabla">
      <thead><tr><th>Sector / Puesto</th>${etapas.map((s) => html`<th class="num" style="--et:${color(s)}">${s.label}</th>`)}<th class="num">Total</th></tr></thead>
      <tbody>${sectores.map((sec) => {
        const ps = xs.filter((p) => (p.sector || 'Sin sector') === sec);
        const abierto = etAbiertos.has(sec);
        const puestos = [...new Set(ps.map((p) => p.puesto || 'Sin puesto'))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
        return html`<tr class="et-sector ${abierto ? 'is-abierto' : ''}" data-et-sector="${sec}" tabindex="0" aria-expanded="${abierto}">
            <td><span class="et-flecha" aria-hidden="true">›</span>${sec} <small>${puestos.length} ${puestos.length === 1 ? 'puesto' : 'puestos'}</small></td>
            ${etapas.map((s) => html`<td class="num">${cuenta(ps, s.code) || ''}</td>`)}<td class="num"><b>${ps.length}</b></td></tr>
          ${abierto ? puestos.map((pu) => { const g = ps.filter((p) => (p.puesto || 'Sin puesto') === pu); return html`<tr class="et-fila"><td class="et-puesto">${pu}</td>${etapas.map((s) => html`<td class="num">${burbuja(cuenta(g, s.code), s)}</td>`)}<td class="num"><b>${g.length}</b></td></tr>`; }) : ''}`;
      })}</tbody>
      <tfoot><tr class="et-total"><td>Total</td>${etapas.map((s) => html`<td class="num">${cuenta(xs, s.code)}</td>`)}<td class="num">${xs.length}</td></tr></tfoot>
    </table></div>
  </section>`;
}

export function pendingTable(pend, totalPend) {
  const max = Math.max(...pend.map((g) => g.total));
  return html`<div class="pend">${pend.map((g) => html`<div class="pend-row ${g.vencida ? 'is-late' : ''}">
      <span class="pend-month"><strong>${g.fecha ? fmtMonth(g.fecha) : 'Sin fecha'}</strong>${g.vencida ? html` <span class="tag tag--late">vencida</span>` : ''}</span>
      <span class="pend-bar" title="${g.sinCandidato} sin candidato · ${g.enProceso} en proceso">
        <span class="pend-seg pend-seg--proc" style="width:${(g.enProceso / max) * 100}%"></span><span class="pend-seg pend-seg--sin" style="width:${(g.sinCandidato / max) * 100}%"></span>
      </span>
      <span class="pend-num"><b>${g.total}</b></span>
      <span class="pend-areas hide-sm">${g.porArea.map(([a, n]) => html`<span class="chip">${a} <b>${n}</b></span>`)}</span>
    </div>`)}
    <div class="pend-foot"><span class="legend"><i class="pend-seg--proc"></i> en proceso <i class="pend-seg--sin"></i> sin candidato</span><span>Total <b>${totalPend}</b></span></div>
  </div>`;
}

function groupBlock(key, ps, today, staff) {
  const [area, sector] = key.split('|||');
  const cub = ps.filter(isCovered).length;
  const faltan = ps.length - cub;
  const late = ps.filter((p) => isLate(p, today)).length;
  const proximo = ps.filter((p) => !isCovered(p) && p.fecha_objetivo).map((p) => p.fecha_objetivo).sort()[0];
  const open = openGroups.has(key) || !!search || !!vista;
  ps.sort((a, b) => a.puesto.localeCompare(b.puesto, 'es', { numeric: true }));
  return html`<details class="group" data-g="${key}" ${raw(open ? 'open' : '')}>
    <summary class="group-head">
      <span class="group-title"><span class="area-tag">${area}</span> ${sector}</span>
      <span class="progress" aria-hidden="true"><span style="width:${pct(cub, ps.length)}%"></span></span>
      <span class="group-meta"><b>${cub}</b>/${ps.length} cubiertas</span>
      <span class="group-meta ${faltan ? '' : 'muted'}">${faltan ? html`faltan <b>${faltan}</b>` : 'completo'}</span>
      <span class="group-meta hide-sm ${late ? 'is-late-txt' : 'muted'}">${proximo ? html`objetivo ${fmtMonth(proximo, { short: true })}` : ''}</span>
    </summary>
    <div class="table-wrap"><table class="tbl tbl--pos tbl--tarjetas is-clickable">
      <thead><tr>
        <th>Puesto</th><th>Persona asignada</th><th class="hide-sm">Procedencia</th><th class="hide-sm">Localidad</th>
        <th>Estado</th><th>Mes obj.</th>${staff ? html`<th class="hide-sm num">Básico</th>` : ''}
      </tr></thead>
      <tbody>${ps.map((p) => html`<tr data-id="${p.id}" tabindex="0">
          <td data-th="Puesto"><strong>${p.puesto}</strong>
            <small class="muted block">${[p.diagrama, p.turno, convenioLabel(p)].filter(Boolean).join(' · ')}</small></td>
          <td data-th="Persona">${hasPerson(p) ? html`${p.candidato_nombre}${(p.candidate_id || p.tiene_ficha) ? '' : html` <span class="tag" title="Sin ficha en Candidatos PP">sin ficha</span>`}` : html`<span class="muted">— vacante —</span>`}
            ${p.tipo_cobertura === 'Movimiento interno' ? html` <span class="tag tag--int">interno</span>` : ''}
            ${ternaChip(p)}</td>
          <td data-th="Procedencia" class="hide-sm">${p.procedencia || ''}</td>
          <td data-th="Localidad" class="hide-sm">${p.localidad || ''}</td>
          <td data-th="Estado">${stagePill(p.stage, { small: true })}</td>
          <td data-th="Objetivo" class="${isLate(p, today) ? 'is-late-txt' : ''}">${p.fecha_objetivo ? fmtMonth(p.fecha_objetivo, { short: true }) : ''}</td>
          ${staff ? html`<td data-th="Básico" class="hide-sm num">${fmtMoney(p.basico)}</td>` : ''}
        </tr>`)}</tbody>
    </table></div>
  </details>`;
}

// "+2 en terna": hay más candidatos en proceso para esta silla además del principal.
function ternaChip(p) {
  const n = p.cand_activos || 0;
  const extra = hasPerson(p) ? n - 1 : n;
  if (extra < 1) return '';
  const names = (p._terna || []).filter((c) => c.id !== p.candidate_id && c.stage !== 'cancelado').map((c) => c.nombre);
  const title = names.length ? `También en proceso: ${names.join(', ')}` : `${extra} candidato(s) más en proceso`;
  return html` <span class="tag tag--terna" title="${title}">+${extra} en terna</span>`;
}

function datalists() {
  const u = (f) => [...new Set(state.positions.map(f).filter(Boolean))].sort();
  return html`${datalist('dl-area', u((p) => p.yacimiento))}${datalist('dl-sector', u((p) => p.sector))}
    ${datalist('dl-jefe', u((p) => p.jefe_directo))}${datalist('dl-conv', u((p) => p.puesto_convenio))}
    ${datalist('dl-diag', u((p) => p.diagrama))}`;
}

function bind(el) {
  if (!el._bound) {
    el._bound = true;
    el.addEventListener('click', onClick);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) abrirSilla(e.target.dataset.id); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-et-sector]')) { e.preventDefault(); e.target.click(); } });
    el.addEventListener('change', (e) => {
      const m = e.target.closest('[data-multi-opt]');
      if (m) {
        const dim = m.dataset.multiOpt;
        if (m.checked) posFilters[dim].add(m.value); else posFilters[dim].delete(m.value);
        openMulti = dim; persist(); render(el); return;
      }
      const s = e.target.closest('[data-select-filter]');
      if (!s) return;
      const dim = s.dataset.selectFilter;
      posFilters[dim] = new Set(s.value ? [s.value] : []);
      persist(); render(el);
    });
    document.addEventListener('click', (e) => {
      if (openMulti && el.isConnected && !e.target.closest('.fmulti-box')) {
        openMulti = null;
        el.querySelectorAll('.fmulti-box[open]').forEach((d) => { d.open = false; });
      }
    });
    // recordar qué sectores quedaron abiertos
    el.addEventListener('toggle', (e) => {
      const d = e.target.closest?.('details[data-g]');
      if (!d || search) return;
      if (d.open) openGroups.add(d.dataset.g); else openGroups.delete(d.dataset.g);
      saveLocal('reclutapp.pos.open', [...openGroups]);
    }, true);
  }
  const s = $('#pos-search', el);
  s?.addEventListener('input', () => {
    search = s.value;
    const pos = s.selectionStart;
    render(el);
    const n = $('#pos-search', el); n.focus(); n.setSelectionRange(pos, pos);
  });
  $('#pos-pend', el)?.addEventListener('change', (e) => { soloPendientes = e.target.checked; persist(); render(el); });
}

// El modo reunión abre con el área y los meses objetivo filtrados acá.
function linkReunion() {
  const q = [];
  if (posFilters.area.size === 1) q.push('area=' + encodeURIComponent([...posFilters.area][0]));
  const ms = [...posFilters.mes].filter((m) => m !== 'sin-fecha').sort();
  if (ms.length) q.push('meses=' + ms.join(','));
  return q.length ? '?' + q.join('&') : '';
}

const pendOT = () => (state.solicitudesOT || []).filter((x) => x.estado === 'pendiente').length;
function persist() { saveLocal(KEY, { ...serializeFilters(posFilters), soloPendientes }); }

export const mesLabel = (m) => (m === 'sin-fecha' ? 'Sin fecha' : fmtMonth(m));

// Atajos del filtro de meses, calculados sobre los meses que existen en el mapa.
function monthPresets() {
  const cur = monthKey(todayISO());
  const year = cur.slice(0, 4);
  const months = [...new Set(state.positions.map((p) => monthKey(p.fecha_objetivo)).filter(Boolean))].sort();
  const out = [];
  const venc = months.filter((m) => m < cur);
  if (venc.length) out.push(['Vencidos', venc]);
  out.push(['Desde este mes', months.filter((m) => m >= cur)]);
  out.push([`Hasta Dic ${year}`, months.filter((m) => m <= `${year}-12`)]);
  return out.filter(([, v]) => v.length);
}

function onClick(e) {
  const el = e.currentTarget;
  const pr = e.target.closest('[data-multi-preset]');
  if (pr) {
    const dim = pr.dataset.multiPreset;
    posFilters[dim] = new Set(pr.dataset.values ? JSON.parse(pr.dataset.values) : []);
    openMulti = dim; persist(); render(el); return;
  }
  const sm = e.target.closest('.fmulti-box > summary');
  if (sm) {
    e.preventDefault();
    const box = sm.parentElement;
    el.querySelectorAll('.fmulti-box[open]').forEach((d) => { if (d !== box) d.open = false; });
    box.open = !box.open;
    openMulti = box.open ? box.dataset.multi : null;
    return;
  }
  const f = e.target.closest('[data-filter]');
  if (f) { toggleFilter(posFilters, f.dataset.filter, f.dataset.value); persist(); render(el); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'new') { openEditor(null); return; }
  if (act === 'ot-abrir') { import('../components/solicitudesOT.js').then((m) => m.pedirAbrirSilla()); return; }
  if (act === 'ot-pedidos') { import('../components/solicitudesOT.js').then((m) => m.abrirSolicitudes()); return; }
  if (act === 'volver-mapa') {
    const v = loadLocal('reclutapp.desdeMapa', null);
    posFilters.area = new Set(v?.prev || []); persist(); saveLocal('reclutapp.desdeMapa', null);
    location.hash = '#/mapa'; return;
  }
  if (act === 'pos-clear') { Object.keys(posFilters).forEach((d) => { posFilters[d] = new Set(); }); soloPendientes = false; vista = null; persist(); render(el); return; }
  if (act === 'pos-solo-pend') { soloPendientes = false; persist(); render(el); return; }
  const etc = e.target.closest('[data-et-card]');
  if (etc) { const k = etc.dataset.etCard; if (etSel.has(k)) etSel.delete(k); else etSel.add(k); render(el); return; }
  if (e.target.closest('[data-et-limpiar]')) { etSel.clear(); render(el); return; }
  const ets = e.target.closest('[data-et-sector]');
  if (ets) { const k = ets.dataset.etSector; if (etAbiertos.has(k)) etAbiertos.delete(k); else etAbiertos.add(k); render(el); return; }
  if (e.target.closest('[data-et-todo]')) {
    const secs = [...el.querySelectorAll('[data-et-sector]')].map((r) => r.dataset.etSector);
    const abrir = !secs.every((x) => etAbiertos.has(x));
    secs.forEach((x) => (abrir ? etAbiertos.add(x) : etAbiertos.delete(x))); render(el); return;
  }
  const hoy = e.target.closest('[data-hoy]');
  if (hoy) { irA(hoy.dataset.hoy).then((r) => { if (r === 'redibujar') { saveLocal('reclutapp.tab.posiciones', 'mapa'); render(el); } }); return; }
  if (act === 'pos-vista-off') { vista = null; render(el); return; }
  const kv = e.target.closest('[data-vista]');
  if (kv) { vista = vista === kv.dataset.vista ? null : kv.dataset.vista; render(el); return; }
  if (act === 'sap-ocultar') { saveLocal('reclutapp.pos.sapOculto', firmaRep(posSapRepetidas())); render(el); return; }
  if (act === 'toggle-all') {
    const keys = [...el.querySelectorAll('details[data-g]')].map((d) => d.dataset.g);
    const allOpen = keys.every((k) => openGroups.has(k));
    keys.forEach((k) => (allOpen ? openGroups.delete(k) : openGroups.add(k)));
    saveLocal('reclutapp.pos.open', [...openGroups]);
    render(el); return;
  }
  const tr = e.target.closest('tr[data-id]');
  if (tr) abrirSilla(tr.dataset.id);
}

// RRHH edita la silla; Laborales abre la ficha del candidato sentado (proceso + CV);
// el resto de los lectores abre el caso en solo lectura.
function abrirSilla(id) {
  if (state.isStaff) return openEditor(id);
  if (state.isLaborales) {
    const p = (state.positions || []).find((x) => x.id === id);
    if (p?.candidate_id) {
      import('./candidatos.js').then((m) => m.openCandidate(p.candidate_id));
      return;
    }
  }
  import('../components/caso.js').then((m) => m.abrirCaso(id));
}

// ---------------------------------------------------------------------------
// Editor de silla (solo RRHH)
// ---------------------------------------------------------------------------
export function openEditor(id) {
  const p = id ? state.positions.find((x) => x.id === id) : { yacimiento: [...posFilters.area][0] || '', stage: 'sin_candidato', encuadre: 'PP', tipo_cobertura: 'Búsqueda externa' };
  if (!p) return;
  const stageOpts = state.stages.filter((s) => s.code !== 'cancelado').map((s) => [s.code, s.label]);
  const linked = p.candidate_id ? state.candidates.find((c) => c.id === p.candidate_id) : null;

  const root = openDrawer(html`
    <div class="seat-box">
      <div>
        <span class="muted">Persona en la silla</span>
        <div class="seat-name">${p.candidato_nombre || html`<span class="muted">Vacante</span>`} ${p.id ? stagePill(p.stage) : ''}</div>
        ${linked ? html`<small class="muted">Vinculada a la ficha de Candidatos PP · ${linked.procedencia || ''} ${linked.localidad ? '· ' + linked.localidad : ''}</small>
          <button type="button" class="btn btn--sm cand-edit-btn" data-act="cand-edit" data-cid="${linked.id}">Editar ficha del candidato</button>`
          : p.candidato_nombre ? html`<small class="muted">Nombre cargado a mano, sin ficha de candidato.</small>` : ''}
      </div>
      ${p.id ? html`<div class="seat-actions">
        <button type="button" class="btn btn--primary" data-act="assign">${p.candidato_nombre ? 'Cambiar candidato' : 'Sentar candidato'}</button>
        ${p.candidato_nombre ? html`<button type="button" class="btn btn--ghost" data-act="free">Liberar silla</button>` : html`<button type="button" class="btn btn--ghost" data-act="mov-interno">Cubrir con movimiento interno</button>`}
      </div>` : ''}
      ${p.id && state.soloLectura ? html`<div class="seat-actions" data-ot>
        ${p.candidato_nombre ? '' : html`<button type="button" class="btn btn--primary" data-act="ot-mov">Proponer movimiento interno</button>`}
        <button type="button" class="btn btn--ghost" data-act="ot-cerrar">Pedir cierre de la silla</button>
      </div>` : ''}
    </div>
    ${p.id ? ternaBox(p) : ''}
    ${p.id ? html`<section class="hist-box">
      <header><strong>Historial de la silla</strong> <span class="muted small">quién pasó, hasta dónde llegó y cuánto tardó</span>
        <span class="spacer"></span><a class="btn btn--sm" href="#/historial?id=${p.id}">Pantalla completa / reunión</a></header>
      <div class="hist-body">${historialSilla(p, { compacto: true })}</div>
    </section>` : ''}

    <form id="pos-form" class="form-grid">
      ${pickField('Área (yacimiento)', 'yacimiento', p.yacimiento, state.positions.map((x) => x.yacimiento), { required: true })}
      ${pickField('Sector', 'sector', p.sector, state.positions.map((x) => x.sector))}
      ${field('Puesto', 'puesto', p.puesto, { required: true, span: p.id ? 2 : 1, hint: p.id ? '' : 'Con varias sillas se numeran solas (Puesto 1, 2, 3…)' })}
      ${p.id ? '' : field('Cantidad de sillas', 'cantidad', 1, { type: 'number', hint: 'Crea varias sillas iguales de una vez' })}
      ${field('POS SAP', 'pos_sap', p.pos_sap, { hint: 'Única por silla' })}
      ${field('CECO', 'ceco', p.ceco)}
      ${pickField('Jefe directo', 'jefe_directo', p.jefe_directo, [state.positions.map((x) => x.jefe_directo), state.nomina.map((x) => x.jefe)])}
      ${pickField('Diagrama', 'diagrama', p.diagrama, [state.positions.map((x) => x.diagrama), state.nomina.map((x) => x.diagrama)])}
      ${field('Turno', 'turno', p.turno)}
      ${field('Encuadre', 'encuadre', p.encuadre)}
      ${field('Tipo de cobertura', 'tipo_cobertura', p.tipo_cobertura, { options: ['Búsqueda externa', 'Movimiento interno'] })}
      ${field('Estado', 'stage', p.stage, { options: stageOpts, hint: linked ? 'Se sincroniza con la ficha del candidato.' : 'Al pasar a "Ingresado" se crea el legajo.' })}
      ${linked ? '' : field('Persona (texto libre)', 'candidato_nombre', p.candidato_nombre, { hint: 'Para movimientos internos o gente sin ficha.' })}
      ${field('Fecha inicio búsqueda', 'fecha_inicio', p.fecha_inicio, { type: 'date' })}
      ${field('Mes objetivo', 'fecha_objetivo', p.fecha_objetivo ? p.fecha_objetivo.slice(0, 7) : '', { type: 'month', hint: 'Solo importa mes y año.' })}
      ${field('Ingreso previsto', 'ingreso_previsto', p.ingreso_previsto, { type: 'date' })}
      ${field('Fecha de ingreso confirmada', 'fecha_ingreso', p.fecha_ingreso, { type: 'date' })}
      ${convenioFields(p)}
      ${field('Básico (sensible)', 'basico', p.basico, { type: 'number', step: '0.01' })}
      ${field('Id SAP', 'id_sap', p.id_sap)}
      ${field('Adicional', 'adicional', p.adicional, { span: 2 })}
      ${field('Observaciones', 'observaciones', p.observaciones, { type: 'textarea', span: 2 })}
      ${field('Revisar', 'revisar', p.revisar, { type: 'textarea', span: 2 })}
      <div class="form-actions field--wide">
        ${p.id ? html`<button type="button" class="btn btn--danger-ghost" data-act="delete">Eliminar silla</button>` : ''}
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Guardar</button>
      </div>
    </form>`, { title: p.id ? `${p.puesto} · ${p.yacimiento}` : 'Nueva silla', wide: true, modificado: p.id ? p : null });

  bindConvenio(root.querySelector('#pos-form'));
  root.querySelector('#pos-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    const cantidad = Math.max(1, Math.min(50, parseInt(data.cantidad, 10) || 1));
    delete data.cantidad;
    if (linked) delete data.candidato_nombre;
    if (data.fecha_objetivo && /^\d{4}-\d{2}$/.test(data.fecha_objetivo)) data.fecha_objetivo += '-01';
    // POS SAP: es única
    const sap = String(data.pos_sap ?? '').trim();
    if (sap) {
      if (cantidad > 1) { toast('La POS SAP es única por silla: creá las sillas sin POS SAP y cargala después en cada una.', 'error', 7000); return; }
      const otra = state.positions.find((x) => x.id !== p.id && String(x.pos_sap ?? '').trim() === sap);
      if (otra) { toast(`La POS SAP ${sap} ya está asignada a "${otra.puesto}" (${otra.yacimiento}${otra.sector ? ' · ' + otra.sector : ''}). Revisá el número.`, 'error', 8000); return; }
      const enSap = ocupanteSap(sap);
      const dniSilla = dniDeSilla({ ...p, ...data });
      if (enSap && enSap.dni !== dniSilla && !(await confirmDialog(`La POS SAP ${sap} figura ocupada en SAP por ${enSap.nombre}${enSap.puesto ? ` (${enSap.puesto})` : ''}. ¿Guardarla igual?`, { ok: 'Guardar igual' }))) return;
    }
    // pasa a Próximo ingreso con fecha prevista: ofrecer confirmarla
    if (p.id && data.stage === 'proximo_ingreso' && p.stage !== 'proximo_ingreso' && p.ingreso_previsto && p.ingreso_previsto >= todayISO() && !data.fecha_ingreso
        && await confirmDialog(`Ingreso previsto el ${fmtDate(p.ingreso_previsto)}. ¿Lo confirmo como fecha de ingreso?`, { ok: 'Confirmar fecha', cancel: 'Todavía no' })) data.fecha_ingreso = p.ingreso_previsto;
    const btn = e.submitter; btn.disabled = true;
    let q;
    if (p.id) q = sb.from('positions').update(data).eq('id', p.id);
    else if (cantidad === 1) q = sb.from('positions').insert(data);
    else q = sb.from('positions').insert(numerarSillas(data, cantidad));
    const { error } = await q;
    btn.disabled = false;
    if (error) { toast(error.message, 'error', 7000); return; }
    if (!p.id && cantidad > 1) { toast(`${cantidad} sillas creadas`, 'ok'); closeDrawer(); await loadAll({ silent: true }); return; }
    const wasIngreso = data.stage === 'ingresado' && p.stage !== 'ingresado';
    toast(wasIngreso ? '¡Ingreso confirmado! Se creó el legajo.' : 'Silla guardada', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    if (wasIngreso) celebrate();
    // la etapa de la silla se refleja en la ficha del candidato: ofrecer avisarle
    if (linked && data.stage && data.stage !== linked.stage) avisarCambioDeEtapa(linked.id, linked.stage);
  });
  root.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'assign') { closeDrawer(); openAssignFromPosition(p); }
    if (act === 'ot-mov') {
      closeDrawer();
      (await import('../components/movimientoInterno.js')).cubrirConMovimiento(p, { solicitud: true });
      return;
    }
    if (act === 'ot-cerrar') { closeDrawer(); (await import('../components/solicitudesOT.js')).pedirCerrarSilla(p); return; }
    if (act === 'mov-interno') {
      closeDrawer();
      const { cubrirConMovimiento } = await import('../components/movimientoInterno.js');
      cubrirConMovimiento(p, { alTerminar: (r) => { if (r?.nueva_silla) openEditor(r.nueva_silla); } });
      return;
    }
    if (act === 'hist-est' || act === 'hist-real') {
      root.querySelector('.hist-body').innerHTML = String(historialSilla(p, { compacto: true, conEstimados: act === 'hist-est' }));
      return;
    }
    if (act === 'terna-add') { closeDrawer(); openAssignFromPosition(p, { mode: 'terna' }); }
    if (act === 'terna-comparar') { const ids = (p._terna || []).filter((c) => c.stage !== 'cancelado').map((c) => c.id).slice(0, 4); (await import('../components/comparador.js')).abrirComparador(ids); }
    const cid = e.target.closest('[data-cid]')?.dataset.cid;
    if (act === 'cand-edit' && cid) {
      closeDrawer();
      // se carga al usarlo (evita la dependencia circular entre pantallas)
      const { openCandidate } = await import('./candidatos.js');
      openCandidate(cid, { volver: () => openEditor(p.id) });
      return;
    }
    if (act === 'terna-main' && cid) {
      const c = state.candidates.find((x) => x.id === cid);
      const ok = await confirmDialog(`¿Hacer a ${c.nombre} el candidato principal de "${p.puesto}"?${p.candidato_nombre ? ` ${p.candidato_nombre} sigue en la terna.` : ''}`, { ok: 'Hacer principal' });
      if (!ok) return;
      const { error } = await sb.rpc('assign_candidate', { p_candidate: cid, p_position: p.id, p_force: true });
      if (error) return toast(error.message, 'error');
      if (p.candidate_id) await sb.from('position_candidates').upsert({ position_id: p.id, candidate_id: p.candidate_id }, { ignoreDuplicates: true });
      toast(`${c.nombre} es ahora el principal`, 'ok'); closeDrawer(); await loadAll({ silent: true }); openEditor(p.id);
    }
    if (act === 'terna-del' && cid) {
      const { error } = await sb.from('position_candidates').delete().eq('position_id', p.id).eq('candidate_id', cid);
      if (error) return toast(error.message, 'error');
      const nom = state.candidates.find((x) => x.id === cid)?.nombre || 'Candidato';
      toastDeshacer(`${nom} quitado de la terna`, async () => {
        const { error: e1 } = await sb.from('position_candidates').upsert({ position_id: p.id, candidate_id: cid }, { ignoreDuplicates: true });
        if (e1) throw e1;
        await loadAll({ silent: true });
      });
      closeDrawer(); await loadAll({ silent: true }); openEditor(p.id);
    }
    if (act === 'free') {
      const antes = p.candidate_id;
      const { error } = await sb.rpc('unassign_position', { p_position: p.id });
      if (error) return toast(error.message, 'error');
      toastDeshacer(`Silla "${p.puesto}" liberada`, async () => {
        const { error: e1 } = await sb.rpc('assign_candidate', { p_candidate: antes, p_position: p.id, p_force: false });
        if (e1) throw e1;
        await loadAll({ silent: true });
      });
      closeDrawer(); loadAll({ silent: true });
    }
    if (act === 'delete') {
      // se borra recién si no se toca "Deshacer"
      closeDrawer();
      set({ positions: state.positions.filter((x) => x.id !== p.id) });
      toastDeshacer(`Silla "${p.puesto}" eliminada`, () => loadAll({ silent: true }), {
        alVencer: async () => {
          const { error } = await sb.from('positions').delete().eq('id', p.id);
          if (error) toast(error.message, 'error');
          loadAll({ silent: true });
        },
      });
    }
  });
}

// Terna: todos los candidatos en proceso para la silla. El principal es el que
// está "sentado"; si se cae, se promueve a otro con un clic.
function ternaBox(p) {
  const terna = (p._terna || []).slice().sort((a, b) =>
    (b.id === p.candidate_id) - (a.id === p.candidate_id) || (a.stage === 'cancelado') - (b.stage === 'cancelado') ||
    (state.stageMap[b.stage]?.orden ?? 0) - (state.stageMap[a.stage]?.orden ?? 0));
  const vivos = terna.filter((c) => c.stage !== 'cancelado');
  return html`<section class="terna-box">
    <header><strong>Terna</strong> <span class="muted small">${vivos.length} en proceso para esta silla</span>
      <span class="spacer"></span>${vivos.length >= 2 ? html`<button type="button" class="btn btn--sm" data-act="terna-comparar">Comparar terna</button>` : ''}<button type="button" class="btn btn--sm" data-act="terna-add">+ Sumar candidato</button></header>
    ${terna.length ? html`<ul class="terna-list">${terna.map((c) => {
      const main = c.id === p.candidate_id;
      const out = c.stage === 'cancelado';
      return html`<li class="${main ? 'is-main' : ''} ${out ? 'is-out' : ''}">
        <span class="terna-who"><strong>${c.nombre}</strong> ${main ? html`<span class="tag tag--match">principal</span>` : ''}
          <small class="muted block">${[c.procedencia, c.localidad].filter(Boolean).join(' · ')}</small></span>
        ${stagePill(c.stage, { small: true })}
        <span class="terna-actions">
          <button type="button" class="btn btn--ghost btn--sm" data-act="cand-edit" data-cid="${c.id}" title="Editar datos, etapa, talles, CV…">Editar ficha</button>
          ${!main && !out ? html`<button type="button" class="btn btn--ghost btn--sm" data-act="terna-main" data-cid="${c.id}">Hacer principal</button>` : ''}
          ${!main ? html`<button type="button" class="btn btn--danger-ghost btn--sm" data-act="terna-del" data-cid="${c.id}" aria-label="Quitar de la terna">Quitar</button>` : ''}
        </span></li>`;
    })}</ul>` : html`<p class="muted small vacio">Sin candidatos en la terna.</p>`}
  </section>`;
}

export function celebrate() {
  const d = document.createElement('div');
  d.className = 'celebrate';
  d.innerHTML = String(mascot('success', { size: 200 }));
  document.body.appendChild(d);
  d.addEventListener('click', () => d.remove());
  setTimeout(() => d.classList.add('is-out'), 2200);
  setTimeout(() => d.remove(), 2600);
}


// Varias sillas iguales: "Puesto 3", "Puesto 4"… continuando la numeración que
// ya exista para ese puesto en la misma área y sector.
function numerarSillas(data, cantidad) {
  const base = String(data.puesto).trim().replace(/\s+\d+$/, '');
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s+(\\d+))?$`, 'i');
  let max = 0;
  for (const x of state.positions) {
    if (x.yacimiento !== data.yacimiento || (x.sector || '') !== (data.sector || '')) continue;
    const m = re.exec(String(x.puesto).trim());
    if (m) max = Math.max(max, m[1] ? +m[1] : 1);
  }
  return Array.from({ length: cantidad }, (_, i) => ({ ...data, puesto: `${base} ${max + i + 1}` }));
}

// Maestro de SAP: quién ocupa cada POS (solo RRHH). Si esa persona ya está de
// baja en la nómina (el maestro de SAP puede estar desactualizado), la POS se
// considera libre.
const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '');
function ocupanteSap(pos) {
  const s = state.sap?.find((x) => x.pos === String(pos ?? '').trim());
  if (!s) return null;
  const enNomina = state.nomina?.filter((n) => soloDigitos(n.dni) === s.dni) || [];
  if (enNomina.length && enNomina.every((n) => n.estado === 'baja')) return null;
  return s;
}
function dniDeSilla(p) {
  const c = p.candidate_id ? state.candidates.find((x) => x.id === p.candidate_id) : null;
  const n = state.nomina?.find((x) => x.position_id === p.id);
  return soloDigitos(c?.dni || n?.dni) || null;
}

// POS SAP con problema: repetidas entre sillas, u ocupadas en SAP por otra persona
export function posSapRepetidas() {
  const m = new Map();
  for (const x of state.positions) {
    const k = String(x.pos_sap ?? '').trim();
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  const reps = [...m.entries()].filter(([, xs]) => xs.length > 1);
  for (const [k, xs] of m) {
    if (xs.length > 1) continue;
    const s = ocupanteSap(k);
    if (s && s.dni !== dniDeSilla(xs[0])) reps.push([k, xs, s]);
  }
  return reps;
}

// Aviso compacto y desplegable de POS SAP repetidas. Se puede ocultar; vuelve a
// aparecer solo si cambia el conjunto de repetidas.
const firmaRep = (reps) => reps.map(([k]) => k).sort().join('|');
function avisoPosSap() {
  const reps = posSapRepetidas();
  if (!reps.length || loadLocal('reclutapp.pos.sapOculto', '') === firmaRep(reps)) return '';
  return html`<details class="sap-aviso">
    <summary><span class="pill pill--sm pill--orange">${reps.length} POS SAP repetida${reps.length === 1 ? '' : 's'} u ocupada${reps.length === 1 ? '' : 's'} en SAP</span> <span class="muted small">ver detalle</span></summary>
    <ul>${reps.map(([k, xs, s]) => html`<li><b>${k}</b> · ${xs.map((x) => `${x.puesto} (${x.yacimiento})${x.candidato_nombre ? ' · ' + x.candidato_nombre : ''}`).join(' / ')}${s ? html` · <span class="is-late-txt">ocupada en SAP por ${s.nombre}</span>` : ''}</li>`)}</ul>
    <button type="button" class="btn btn--ghost btn--sm" data-act="sap-ocultar">Ocultar aviso</button>
  </details>`;
}
