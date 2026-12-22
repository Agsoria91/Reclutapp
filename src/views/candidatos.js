import { html, raw, $ } from '../lib/html.js';
import { state, stageOrder, set } from '../lib/store.js';
import { fmtInt, pct, todayISO, norm, fmtMonth } from '../lib/format.js';
import { countBy, candidateKpis, sectorMatches, diasEnEtapa, estaDemorado } from '../lib/kpis.js';
import { stagePill, filterGroup, toggleFilter, kpi, bars, toast, saveLocal, loadLocal, serializeFilters, restoreFilters, prevSize, pivot, pivotTable, pivotCSV, downloadCSV, rowsToCSV, dimSelect, animateIn } from '../components/ui.js';
import { pendientesCard, openAvisoDrawer, openPlantillas, pendientesDeAviso } from '../components/avisos.js';
import { mascot } from '../components/mascot.js';
import { mHead, mBarra, mChips, mPanel, mKpis, mTabs, subTab } from '../components/moderno.js';
import { openCandidate, nuevaEntrevista } from './ficha/ficha.js';
import { proximoPaso, listaDe, iniciales } from './ficha/cabecera.js';
// La ficha vive en ./ficha/; se reexporta para quienes la abren desde otras pantallas.
export { openCandidate, nuevaEntrevista, proximoPaso, listaDe, iniciales };

// Dimensiones de filtro cruzado: tocar una barra filtra por ese valor y todo
// lo demás se recalcula. Cada gráfico se calcula con TODOS los filtros menos
// el suyo, así se ve qué barra está elegida y cuánto pesan las otras.
const DIMS = ['area', 'sector', 'procedencia', 'stage', 'motivo', 'localidad', 'mes'];
const DIM_LABEL = { area: 'Área', sector: 'Sector', procedencia: 'Procedencia', stage: 'Etapa', motivo: 'Motivo de baja', localidad: 'Localidad', mes: 'Mes de CV' };
const KEY = 'reclutapp.cand.filters2';
const filters = restoreFilters(loadLocal(KEY, {}), DIMS);
let search = '';
let page = 1;
const PAGE = 60;

const values = {
  area: (c) => [c.area || '—'],
  sector: (c) => [c.servicio || '—'],
  procedencia: (c) => [c.procedencia || 'Sin dato'],
  stage: (c) => [state.stageMap[c.stage]?.label || c.stage],
  motivo: (c) => (c.motivos_baja?.length ? c.motivos_baja : ['—']),
  localidad: (c) => [c.localidad || 'Sin dato'],
  mes: (c) => [(c.cv_recibido || c.created_origen || '').slice(0, 7) || 'Sin fecha'],
};

function filterRows(except) {
  return state.candidates.filter((c) => DIMS.every((d) =>
    d === except || !filters[d].size || values[d](c).some((v) => filters[d].has(v))));
}
const counts = (rows, dim) => countBy(rows, (c) => values[dim](c));

function pillOptions(dim) {
  const c = counts(filterRows(dim), dim).sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es'));
  for (const v of filters[dim]) if (!c.some(([k]) => k === v)) c.push([v, 0]);
  return c;
}

// Necesidad = sillas del mapa de posiciones que corresponden a los filtros de área/sector.
function positionsForFilters() {
  return state.positions.filter((p) =>
    (!filters.area.size || filters.area.has(p.yacimiento)) &&
    (!filters.sector.size || [...filters.sector].some((s) => sectorMatches(s, p.sector))));
}

function persist() { saveLocal(KEY, serializeFilters(filters)); }
const activeCount = () => DIMS.reduce((n, d) => n + filters[d].size, 0);

// Cuadros clickeables: cada uno es un conjunto de etapas
const GRUPOS = {
  todos: () => [],
  proceso: () => state.stages.filter((s) => s.es_activa).map((s) => s.label),
  ingresados: () => [state.stageMap.ingresado?.label].filter(Boolean),
  cancelados: () => [state.stageMap.cancelado?.label].filter(Boolean),
};
const grupoActivo = () => {
  const cur = [...filters.stage].sort().join('|');
  return Object.keys(GRUPOS).find((g) => GRUPOS[g]().sort().join('|') === cur) || null;
};

// Reporte cruzado
const REP_DIMS = [['procedencia', 'Origen'], ['localidad', 'Localidad'], ['area', 'Área'], ['sector', 'Sector / Servicio'], ['posicion', 'Posición'], ['provincia', 'Provincia'], ['stage', 'Etapa'], ['mesIngreso', 'Mes de ingreso']];
const repVal = {
  procedencia: (c) => c.procedencia, localidad: (c) => c.localidad, area: (c) => c.area, sector: (c) => c.servicio,
  posicion: (c) => c.posicion, provincia: (c) => c.provincia, stage: (c) => state.stageMap[c.stage]?.label,
  mesIngreso: (c) => (c.fecha_ingreso ? fmtMonth(c.fecha_ingreso) : null),
};
let repFilas = loadLocal('reclutapp.cand.repFilas', 'procedencia');
let repCols = loadLocal('reclutapp.cand.repCols', 'area');
const dimLabel = (k) => REP_DIMS.find((d) => d[0] === k)?.[1] || k;
const tituloSeleccion = () => {
  const g = grupoActivo();
  const base = g === 'ingresados' ? 'Ingresados' : g === 'proceso' ? 'En proceso' : g === 'cancelados' ? 'Cancelados' : 'Candidatos';
  const extra = DIMS.filter((d) => d !== 'stage' || !g).flatMap((d) => [...filters[d]]).join(', ');
  return extra ? `${base} · ${extra}` : base;
};

export function render(el) {
  if (state.loading && !state.candidates.length) { el.innerHTML = String(mascot('loading')); return; }
  if (state.error) { el.innerHTML = String(mascot('error', { text: state.error })); return; }

  const today = todayISO();
  const all = filterRows(null);
  const k = candidateKpis(all, state.stageMap, positionsForFilters(), today, state.historial || []);
  // los cuadros clickeables muestran sus totales sin el filtro de etapa
  const kg = candidateKpis(filterRows('stage'), state.stageMap, positionsForFilters(), today, state.historial || []);
  const grupo = grupoActivo();
  const staff = state.isStaff;
  // Laborales ve la lista y abre la ficha (solo lectura); las acciones de edición siguen siendo de RRHH.
  const ver = staff || state.isLaborales;
  const pv = pivot(all, repVal[repFilas], repVal[repCols]);

  // por etapa (en orden de pipeline)
  const byStage = new Map(counts(filterRows('stage'), 'stage'));
  const funnel = state.stages.filter((s) => s.code !== 'sin_candidato')
    .map((s) => [s.label, byStage.get(s.label) || 0, s.color]);
  const totStage = funnel.reduce((a, r) => a + r[1], 0);

  const rOrigen = filterRows('procedencia');
  const rMotivo = filterRows('motivo').filter((c) => c.stage === 'cancelado');
  const motivos = counts(rMotivo, 'motivo').filter(([m]) => m !== '—');
  const rLoc = filterRows('localidad');
  const rMes = filterRows('mes');
  const meses = counts(rMes, 'mes').filter(([m]) => m !== 'Sin fecha').sort((a, b) => a[0].localeCompare(b[0])).slice(-9);
  const mesMax = Math.max(1, ...meses.map((m) => m[1]));

  const chips = DIMS.flatMap((d) => [...filters[d]].map((v) => [d, v]));
  const tab = subTab('candidatos', ver ? ['listado', 'graficos', 'reporte'] : ['graficos', 'reporte'], ver ? 'listado' : 'graficos');

  el.innerHTML = String(html`
  ${mHead({ titulo: 'Candidatos', sub: `${fmtInt(kg.total)} candidatos PP · ${fmtInt(kg.activos)} en proceso`,
    acciones: staff ? html`<a class="btn btn--ghost" href="#/cargacv">Carga rápida de CVs</a><button class="btn btn--ghost" data-act="carga-masiva">Carga masiva</button><button class="btn btn--primary" data-act="new">+ Nuevo candidato</button>` : '' })}
  ${mBarra({ seccion: 'candidatos', buscar: ver ? { id: 'cand-search', placeholder: staff ? 'Buscar nombre, DNI, mail o teléfono' : 'Buscar nombre, posición o localidad', valor: search } : null,
    nFiltros: chips.length })}
  ${mChips([...(grupo && grupo !== 'todos' ? [{ attrs: 'data-kpi="todos"', texto: grupo === 'proceso' ? 'En proceso' : grupo === 'ingresados' ? 'Ingresados' : 'Cancelados' }] : []),
    ...chips.filter(([d]) => !(grupo && d === 'stage')).map(([d, v]) => ({ dim: d, valor: v, texto: `${DIM_LABEL[d]}: ${d === 'mes' && v !== 'Sin fecha' ? fmtMonth(v) : v}` }))], 'clear')}
  ${mPanel('candidatos', html`
    ${filterGroup({ dim: 'area', label: 'Área', options: pillOptions('area'), selected: filters.area })}
    ${filterGroup({ dim: 'sector', label: 'Sector', options: pillOptions('sector'), selected: filters.sector, allLabel: 'Todos' })}
    <p class="muted small" style="margin:0">Etapa, origen, localidad, motivo y mes se filtran tocando los gráficos.</p>`)}
  ${mKpis([
    { icono: 'candidatos', label: 'En proceso', valor: kg.activos, id: 'c-act', act: 'proceso', sel: grupo === 'proceso', serie: meses.map(([m, n]) => [m, n]),
      sub: html`de <b>${fmtInt(kg.total)}</b> candidatos` },
    { icono: 'alta', label: 'Ingresados', valor: kg.ingresados, id: 'c-ing', tono: 'ok', act: 'ingresados', sel: grupo === 'ingresados', sub: `${kg.conversion}% de conversión` },
    { icono: 'cobertura', label: 'Avance vs necesidad', valor: pct(k.cubiertas, k.necesidad), sufijo: '%', id: 'c-av', barra: pct(k.cubiertas, k.necesidad), sub: html`<b>${k.cubiertas}</b> de ${k.necesidad} sillas cubiertas` },
    { icono: 'reloj', label: 'Días promedio en proceso', valor: k.diasPromedioActivos ?? '—', id: 'c-dias', sub: `entrevista → ingreso: ${k.diasPromedioIngreso ?? '—'} días` },
  ])}
  ${mTabs('candidatos', [...(ver ? [['listado', 'Listado']] : []), ['graficos', 'Gráficos'], ['reporte', 'Reporte']], tab)}
  <div class="m-cuerpo">
  ${tab === 'listado' ? html`${staff ? pendientesCard() : ''}${listSection(today, all)}` : ''}
  ${tab === 'graficos' ? html`
  <section class="card">
    <h2 class="card-title">CV recibidos por mes</h2>
    <div class="cols" role="group" aria-label="CV recibidos por mes">
      ${meses.map(([m, n]) => {
        const sel = filters.mes.has(m);
        const dim = filters.mes.size && !sel;
        return html`<button type="button" class="col ${sel ? 'is-sel' : ''} ${dim ? 'is-dim' : ''}" data-filter="mes" data-value="${m}" aria-pressed="${sel}" title="${fmtMonth(m)}: ${n} CV">
          <span class="col-val">${n}</span>
          <span class="col-bar"><span class="col-fill" style="height:${prevSize('mes|' + m)}%" data-h="${(n / mesMax) * 100}" data-k="mes|${m}"></span></span>
          <span class="col-lbl">${fmtMonth(m, { short: true })}</span>
        </button>`;
      })}
    </div>
  </section>

  <section class="grid-2">
    <article class="card">
      <h2 class="card-title">Por etapa</h2>
      ${bars(funnel, { limit: 20, total: totStage, dim: 'stage', selected: filters.stage, chart: 'c-stage' })}
    </article>
    <article class="card">
      <h2 class="card-title">Origen de candidatos</h2>
      ${bars(counts(rOrigen, 'procedencia'), { color: 'green', total: rOrigen.length, dim: 'procedencia', selected: filters.procedencia, chart: 'c-orig' })}
      <h2 class="card-title mt">Motivos de baja</h2>
      ${motivos.length ? bars(motivos, { color: 'red', total: rMotivo.length, dim: 'motivo', selected: filters.motivo, chart: 'c-mot' }) : html`<p class="muted vacio">Sin bajas con motivo en esta selección.</p>`}
    </article>
    <article class="card">
      <h2 class="card-title">Localidades</h2>
      ${bars(counts(rLoc, 'localidad'), { color: 'sky', limit: 12, total: rLoc.length, dim: 'localidad', selected: filters.localidad, chart: 'c-loc' })}
    </article>
    <article class="card">
      <h2 class="card-title">Avance por área</h2>
      ${bars(avancePorArea(), { color: 'green', max: 100, fmt: (n) => n + '%', dim: 'area', selected: filters.area, chart: 'c-av' })}
      <p class="muted small">Sillas cubiertas sobre el total del mapa de posiciones.</p>
    </article>
  </section>

  ` : ''}
  ${tab === 'reporte' ? html`
  <section class="card" id="reporte">
    <header class="report-head">
      <div><h2 class="card-title" style="margin:0">Reporte: ${tituloSeleccion()}</h2>
        <p class="muted small" style="margin:4px 0 0">${fmtInt(all.length)} personas · ${dimLabel(repFilas)} × ${dimLabel(repCols)}</p></div>
      <div class="controls report-actions">
        ${dimSelect('rep-filas', 'Filas', REP_DIMS, repFilas)}
        ${dimSelect('rep-cols', 'Columnas', REP_DIMS, repCols)}
        <button class="btn btn--sm" data-act="rep-csv">Exportar reporte</button>
        ${staff ? html`<button class="btn btn--sm" data-act="rep-personas">Exportar personas</button>` : ''}
      </div>
    </header>
    ${pivotTable(pv, { rowLabel: dimLabel(repFilas) })}
  </section>

  ` : ''}
  </div>
  `);
  bind(el);
  animateIn(el);
}

function avancePorArea() {
  const pos = state.positions.filter((p) => !filters.sector.size || [...filters.sector].some((s) => sectorMatches(s, p.sector)));
  const m = new Map();
  for (const p of pos) {
    const a = m.get(p.yacimiento) || [0, 0];
    a[1]++; if (p.stage === 'ingresado') a[0]++;
    m.set(p.yacimiento, a);
  }
  return [...m.entries()].map(([a, [c, t]]) => [`${a} (${c}/${t})`, pct(c, t), null, a]).sort((a, b) => b[1] - a[1]);
}

// Días en la etapa actual, con color según el plazo
function diasTag(c, today) {
  const d = diasEnEtapa(c, today);
  if (d?.agendado) return html`<span class="dias dias--agendado" title="Turno agendado">${fmtDia(d.agendado)}</span>`;
  return d ? html`<span class="dias dias--${d.nivel}" title="Desde ${d.desde.split('-').reverse().join('/')} · plazo ${d.plazo} días">${d.dias} d</span>` : '';
}

const fmtDia = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);

// Filtros rápidos del listado
let rapido = loadLocal('reclutapp.cand.rapido', 'todos');
// para entrar al listado con un filtro rápido ya elegido (desde "Para hoy")
export function elegirRapido(k) { rapido = k; saveLocal('reclutapp.cand.rapido', k); }
const RAPIDOS = [
  ['todos', 'Todos', () => true],
  ['avisar', 'Pendientes de avisar', (c, ids) => ids.has(c.id)],
  ['entrevista', 'En entrevista', (c) => ['cv_recibido', 'entrevista', 'entrevista_aprobada'].includes(c.stage)],
  ['medico', 'Examen médico', (c) => ['examen_medico', 'apto'].includes(c.stage)],
  ['ingreso', 'Próximo ingreso', (c) => c.stage === 'proximo_ingreso'],
  ['demorados', 'Demorados', (c) => estaDemorado(c, todayISO())],
  ['sin-silla', 'En proceso sin silla', (c) => !c._silla && state.stageMap[c.stage]?.es_activa],
  ['validados', 'Validados por el sindicato', (c) => c.stage === 'validacion_rrll' && c.validacion_sindicato],
];

function listSection(today, all) {
  const idsAvisar = new Set(pendientesDeAviso().map((c) => c.id));
  if (!RAPIDOS.some(([k]) => k === rapido)) rapido = 'todos';
  const nRap = Object.fromEntries(RAPIDOS.map(([k, , f]) => [k, all.filter((c) => f(c, idsAvisar)).length]));
  let rows = all.filter((c) => RAPIDOS.find(([k]) => k === rapido)[2](c, idsAvisar));
  if (search) {
    const q = norm(search);
    rows = rows.filter((c) => norm([c.nombre, c.dni, c.mail, c.telefono, c.posicion, c.localidad].join(' ')).includes(q));
  }
  rows = [...rows].sort((a, b) => (stageOrder(a.stage) === 99) - (stageOrder(b.stage) === 99) ||
    stageOrder(b.stage) - stageOrder(a.stage) || (b.created_origen || '').localeCompare(a.created_origen || ''));
  const shown = rows.slice(0, page * PAGE);
  const porDni = countBy(state.candidates.filter((c) => String(c.dni || '').replace(/\D/g, '')), (c) => String(c.dni).replace(/\D/g, ''));
  const nEnt = new Map(porDni);
  const entDe = (c) => nEnt.get(String(c.dni || '').replace(/\D/g, '')) || 0;
  return html`<section class="card">
    <header class="list-head">
      <h2 class="card-title">Listado <small class="muted">${rows.length} candidatos</small></h2>
      <div class="list-actions">
        ${state.isStaff ? html`<button class="btn btn--sm btn--excel" data-act="fichas" title="Una fila por persona con silla, datos personales, talles, etapas y nómina">Excel fichas completas ↓ (${rows.length})</button>` : ''}
      </div>
    </header>
    <div class="chips-rapidos" role="group" aria-label="Filtro rápido">${RAPIDOS.map(([k, t]) => html`<button type="button" class="chip-rap ${rapido === k ? 'is-on' : ''}" data-rapido="${k}" aria-pressed="${rapido === k}">${t} <span>${nRap[k]}</span></button>`)}</div>
    ${rows.length ? html`<div class="table-wrap"><table class="tbl tbl--cand tbl--tarjetas is-clickable">
      <thead><tr><th>Nombre</th><th>Etapa</th><th class="hide-sm">Área · Servicio</th><th class="hide-sm">Posición</th><th class="hide-sm">Procedencia</th><th class="hide-sm">Próximo paso</th><th>Silla</th><th class="num">En etapa</th><th class="hide-sm">CV</th></tr></thead>
      <tbody>${shown.map((c) => html`<tr data-id="${c.id}" tabindex="0">
        <td data-th="Nombre"><strong>${c.nombre}</strong>${entDe(c) > 1 ? html` <span class="tag" title="Tiene otras entrevistas">${entDe(c)} entrevistas</span>` : ''}</td>
        <td data-th="Etapa">${stagePill(c.stage, { small: true })}</td>
        <td data-th="Área" class="hide-sm">${[c.area, c.servicio].filter(Boolean).join(' · ')}</td>
        <td data-th="Posición" class="hide-sm">${c.posicion || ''}</td>
        <td data-th="Procedencia" class="hide-sm">${c.procedencia || ''}</td>
        <td data-th="Próximo paso" class="hide-sm prox-paso">${proximoPaso(c, today)}</td>
        <td data-th="Silla">${c._silla ? html`<span class="seat-chip" title="${c._silla.yacimiento} · ${c._silla.sector || ''}">${c._silla.puesto}</span>` : html`<span class="muted">—</span>`}</td>
        <td data-th="En etapa" class="num">${diasTag(c, today)}</td>
        <td data-th="CV" class="hide-sm">${c.cv_path ? raw('<span class="tag tag--match">CV</span>') : ''}</td>
      </tr>`)}</tbody></table></div>
      ${rows.length > shown.length ? html`<div class="center"><button class="btn btn--ghost" data-act="more">Ver más (${rows.length - shown.length})</button></div>` : ''}`
      : mascot('empty')}
  </section>`;
}

function bind(el) {
  if (!el._bound) {
    el._bound = true;
    el.addEventListener('click', (e) => {
      const f = e.target.closest('[data-filter]');
      if (f) { toggleFilter(filters, f.dataset.filter, f.dataset.value); page = 1; persist(); render(el); return; }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'clear') { DIMS.forEach((d) => filters[d].clear()); page = 1; persist(); render(el); return; }
      const kc = e.target.closest('[data-kpi]');
      if (kc) { filters.stage = new Set(GRUPOS[kc.dataset.kpi]()); page = 1; persist(); render(el); return; }
      if (act === 'rep-csv') {
        downloadCSV(`reporte_${repFilas}_x_${repCols}_${todayISO()}.csv`, `Reporte: ${tituloSeleccion()}\r\n` + pivotCSV(pivot(filterRows(null), repVal[repFilas], repVal[repCols]), dimLabel(repFilas)));
        return;
      }
      if (act === 'fichas') {
        let rows = filterRows(null);
        if (search) { const q = norm(search); rows = rows.filter((c) => norm([c.nombre, c.dni, c.mail, c.telefono, c.posicion, c.localidad].join(' ')).includes(q)); }
        const g = grupoActivo();
        import('../lib/reporteExcel.js').then(({ descargarFichas }) => descargarFichas(rows, { sufijo: g && g !== 'todos' ? g : (activeCount() ? 'filtrado' : 'todos') }))
          .then((n) => toast(`Excel descargado: ${n} fichas`, 'ok'))
          .catch((err) => toast('No se pudo armar el Excel: ' + err.message, 'error'));
        return;
      }
      if (act === 'rep-personas') {
        const cols = [['nombre', 'Nombre'], [(c) => state.stageMap[c.stage]?.label, 'Etapa'], ['procedencia', 'Origen'], ['localidad', 'Localidad'],
          ['provincia', 'Provincia'], ['area', 'Área'], ['servicio', 'Servicio'], ['posicion', 'Posición'], [(c) => c._silla?.puesto, 'Silla'],
          ['cv_recibido', 'CV recibido'], ['fecha_ingreso', 'Fecha de ingreso']];
        downloadCSV(`personas_${tituloSeleccion().replace(/[^\wáéíóúñ]+/gi, '_')}_${todayISO()}.csv`, rowsToCSV(cols, filterRows(null)));
        return;
      }
      const rp = e.target.closest('[data-rapido]');
      if (rp) { rapido = rp.dataset.rapido; saveLocal('reclutapp.cand.rapido', rapido); page = 1; render(el); return; }
      if (act === 'more') { page++; render(el); return; }
      if (act === 'new') { openCandidate(null); return; }
      if (act === 'carga-masiva') { import('./cargaMasiva.js').then((m) => m.openCargaMasiva()); return; }
      if (act === 'avisar') { openAvisoDrawer(e.target.closest('[data-cid]').dataset.cid); return; }
      if (act === 'plantillas') { openPlantillas(); return; }
      const tr = e.target.closest('tr[data-id]');
      if (tr) openCandidate(tr.dataset.id, { lista: listaDe(tr) });
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-id]')) openCandidate(e.target.dataset.id, { lista: listaDe(e.target) }); });
    el.addEventListener('change', (e) => {
      if (e.target.id === 'rep-filas') { repFilas = e.target.value; saveLocal('reclutapp.cand.repFilas', repFilas); render(el); }
      if (e.target.id === 'rep-cols') { repCols = e.target.value; saveLocal('reclutapp.cand.repCols', repCols); render(el); }
    });
  }
  const s = $('#cand-search', el);
  s?.addEventListener('input', () => {
    search = s.value; page = 1;
    const p = s.selectionStart; render(el);
    const n = $('#cand-search', el); n.focus(); n.setSelectionRange(p, p);
  });
}
