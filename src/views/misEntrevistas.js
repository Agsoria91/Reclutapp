// Mis entrevistas (rol Entrevistador): candidatos de su sector, especialidad y yacimiento.
// Pendientes de entrevista + historial de todos los entrevistados de su alcance (aunque no tengan
// resultado cargado). La recomendación queda pendiente hasta que RRHH la confirma.
// La base ya recorta la lista y no envía DNI, teléfono, mail ni sueldo.
import { html } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { fmtDate, norm, todayISO } from '../lib/format.js';
import { openDrawer, closeDrawer, toast, confirmDialog, stagePill, animateIn, saveLocal, bars, prevSize, opcionesDe } from '../components/ui.js';
import { mHead, mKpis, mTabs, subTab } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';
import { puntaje, armarEvaluacion, tieneEvaluacion, avanceProceso, CRITERIOS, NIVELES, diasEnEspera, esperaVencida, ESPERA_DIAS } from '../lib/evaluacion.js';
import { feriado } from '../data/feriados.js';
import { evaluacionPane, leerEvaluacion, bindEvaluacion, guardarEvaluacion, barraPuntaje, decisionChip, revisionChip, referidoTxt } from '../components/evaluacion.js';

const ABIERTAS = new Set(['cv_recibido', 'entrevista']);
let vista = 'pend';
let buscar = '';
let alcance = null;

async function cargarAlcance(el) {
  const { data } = await sb.rpc('mi_entrevistador');
  alcance = data || {};
  render(el);
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const filtros = { etapa: '', mes: '', area: '', sub: '', motivo: '' };
let mesOff = 0;
let diaSel = null;
const mesLbl = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const iso = (d) => d.toISOString().slice(0, 10);
const masDias = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };

function avanceHtml(c) {
  const a = avanceProceso(c.stage, state.stages);
  if (a == null) return html`<span class="ev-sin">Fuera del proceso</span>`;
  return html`<span class="me-avance" title="${a}% del proceso"><span class="ev-track"><span style="width:${a}%"></span></span><b>${a}%</b></span>`;
}

export function render(el) {
  if (!state.isEntrevistador) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Esta sección es para entrevistadores.' })); return; }
  if (state.loading && !state.misEntrevistas.length) { el.innerHTML = String(mascot('loading')); return; }
  if (state.error) { el.innerHTML = String(mascot('error', { text: state.error })); return; }
  if (alcance === null) { alcance = {}; cargarAlcance(el); }

  const hoy = todayISO();
  const todos = state.misEntrevistas.map((c) => ({ c, ev: c.evaluacion, p: puntaje(c.evaluacion), hecha: tieneEvaluacion(c.evaluacion) }));
  const pend = todos.filter((x) => !x.hecha && ABIERTAS.has(x.c.stage));
  const hist = todos.filter((x) => !pend.includes(x));
  const revisar = todos.filter((x) => x.ev?.revision === 'pendiente');
  const espera = todos.filter((x) => x.ev?.decision === 'espera' && ABIERTAS.has(x.c.stage));
  const vencidas = espera.filter((x) => esperaVencida(x.ev, hoy));
  avisarEspera(espera.length, vencidas.length);
  const proximas = todos.filter((x) => x.c.en_entrevista && x.c.en_entrevista >= hoy && ABIERTAS.has(x.c.stage));
  const notas = todos.map((x) => x.p?.pct).filter((n) => n != null);
  const promedio = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
  const sub = (alcance?.sillas || []).length ? `${alcance.sillas.length} ${alcance.sillas.length === 1 ? 'silla asignada' : 'sillas asignadas'}`
    : [alcance?.sectores, alcance?.subsectores, alcance?.yacimientos, alcance?.puestos].filter((x) => x?.length).map((x) => x.join(', ')).join(' · ');
  const tab = subTab('misentrevistas', ['resumen', 'listado', 'agenda', 'sillas'], 'resumen');

  el.innerHTML = String(html`
  ${mHead({ titulo: 'Mis entrevistas', sub: sub || ' ', acciones: html`<button type="button" class="btn btn--sm btn--excel" data-me-reporte>Descargar reporte</button>` })}
  ${mKpis([
    { icono: 'entrevistas', label: 'Por entrevistar', valor: pend.length, id: 'me-pend', attrs: 'data-mevista="pend"', sel: tab === 'listado' && vista === 'pend', sub: 'sin evaluación' },
    { icono: 'candidatos', label: 'Historial', valor: hist.length, id: 'me-hist', attrs: 'data-mevista="hist"', sel: tab === 'listado' && vista === 'hist', sub: `${hist.filter((x) => x.hecha).length} con mi devolución` },
    { icono: 'reloj', label: 'En espera', valor: espera.length, id: 'me-esp', tono: vencidas.length ? 'alerta' : espera.length ? 'aviso' : '', attrs: 'data-mevista="espera"', sel: tab === 'listado' && vista === 'espera', sub: vencidas.length ? `${vencidas.length} hace más de ${ESPERA_DIAS} días` : 'candidatos que te gustaron' },
    { icono: 'reloj', label: 'Pendientes de RRHH', valor: revisar.length, id: 'me-rev', tono: revisar.length ? 'aviso' : '', attrs: 'data-mevista="rev"', sel: tab === 'listado' && vista === 'rev', sub: 'recomendaciones a confirmar' },
    { icono: 'alta', label: 'Puntaje promedio', valor: promedio ?? 0, sufijo: '%', id: 'me-prom', tono: promedio == null ? '' : promedio >= 80 ? 'ok' : promedio < 60 ? 'aviso' : '', barra: promedio ?? 0, sub: `${notas.length} ${notas.length === 1 ? 'evaluación' : 'evaluaciones'}` },
  ])}
  ${mTabs('misentrevistas', [['resumen', 'Resumen'], ['listado', 'Listado'], ['agenda', 'Agenda'], ['sillas', `Mis sillas · ${(state.misSillas || []).length}`]], tab)}
  <div class="m-cuerpo">${tab === 'sillas' ? misSillas() : tab === 'agenda' ? agenda(todos, hoy) : tab === 'resumen' ? resumen(todos, hoy) : listado(todos, { pend, hist, revisar, proximas, espera })}</div>`);
  animateIn(el);

  if (!el._bound) {
    el._bound = true;
    el.addEventListener('click', (e) => {
      const v = e.target.closest('[data-mevista]');
      if (v) { vista = v.dataset.mevista; saveLocal('reclutapp.tab.misentrevistas', 'listado'); render(el); return; }
      const nav = e.target.closest('[data-me-mes]');
      if (nav) { mesOff = nav.dataset.meMes === 'hoy' ? 0 : mesOff + Number(nav.dataset.meMes); diaSel = null; render(el); return; }
      const d = e.target.closest('[data-me-dia]');
      if (d) { diaSel = d.dataset.meDia; render(el); return; }
      if (e.target.closest('[data-me-reporte]')) { descargarReporte(); return; }
      if (e.target.closest('[data-me-limpiar]')) { Object.keys(filtros).forEach((k) => { filtros[k] = ''; }); render(el); return; }
      const r = e.target.closest('[data-me-cand]');
      if (r) abrir(r.dataset.meCand);
    });
    el.addEventListener('keydown', (e) => { const r = e.target.closest?.('tr[data-me-cand]'); if (e.key === 'Enter' && r) abrir(r.dataset.meCand); });
    el.addEventListener('change', (e) => { const f = e.target.dataset?.meFiltro; if (f) { filtros[f] = e.target.value; render(el); } });
    el.addEventListener('input', (e) => {
      if (!e.target.matches('.ev-buscar')) return;
      buscar = e.target.value; const pos = e.target.selectionStart;
      render(el);
      const i = el.querySelector('.ev-buscar'); i.focus(); i.setSelectionRange(pos, pos);
    });
  }
}

function listado(todos, { pend, hist, revisar, proximas, espera }) {
  let lista = vista === 'pend' ? pend : vista === 'rev' ? revisar : vista === 'prox' ? proximas : vista === 'espera' ? espera : hist;
  const q = norm(buscar);
  if (q) lista = lista.filter((x) => norm([x.c.nombre, x.c.area, x.c.servicio, x.c.subsector, x.c.posicion].join(' ')).includes(q));
  if (filtros.etapa) lista = lista.filter((x) => x.c.stage === filtros.etapa);
  if (filtros.mes) lista = lista.filter((x) => (x.c.en_entrevista || '').startsWith(filtros.mes));
  if (filtros.area) lista = lista.filter((x) => x.c.area === filtros.area);
  if (filtros.sub) lista = lista.filter((x) => (x.c.subsector || '') === filtros.sub);
  if (filtros.motivo) lista = lista.filter((x) => (x.c.motivos_baja || []).includes(filtros.motivo));
  lista = vista === 'pend' || vista === 'prox'
    ? [...lista].sort((a, b) => (a.c.en_entrevista || '9').localeCompare(b.c.en_entrevista || '9') || a.c.nombre.localeCompare(b.c.nombre, 'es'))
    : [...lista].sort((a, b) => String(b.c.en_entrevista || b.ev?.fecha || '').localeCompare(String(a.c.en_entrevista || a.ev?.fecha || '')));
  const opc = (f) => [...new Set(todos.map((x) => f(x.c)).filter(Boolean))].sort();
  const etapas = state.stages.filter((s) => opc((c) => c.stage).includes(s.code));
  const sel = (k, label, valores, texto = (v) => v, todos = 'Todos') => html`<label class="me-filtro"><span>${label}</span><select data-me-filtro="${k}">
    <option value="">${todos}</option>${valores.map((v) => html`<option value="${v}" ${filtros[k] === v ? html`selected` : ''}>${texto(v)}</option>`)}</select></label>`;
  const hayFiltros = Object.values(filtros).some(Boolean);
  return html`<section class="card">
    <header class="list-head ev-head">
      <input type="search" class="ev-buscar" placeholder="Buscar nombre o puesto" value="${buscar}" aria-label="Buscar">
      <div class="me-filtros">
        ${html`<label class="me-filtro"><span>Etapa</span><select data-me-filtro="etapa"><option value="">Todas</option>${etapas.map((s) => html`<option value="${s.code}" ${filtros.etapa === s.code ? html`selected` : ''}>${s.label}</option>`)}</select></label>`}
        ${sel('mes', 'Mes de entrevista', opc((c) => (c.en_entrevista || '').slice(0, 7)).reverse(), mesLbl)}
        ${sel('area', 'Yacimiento', opc((c) => c.area))}
        ${opc((c) => c.subsector).length > 1 ? sel('sub', 'Especialidad', opc((c) => c.subsector), (v) => v, 'Todas') : ''}
        ${(() => { const ms = [...new Set(todos.flatMap((x) => x.c.motivos_baja || []))].sort(); return ms.length ? sel('motivo', 'Motivo de baja', ms) : ''; })()}
        ${hayFiltros ? html`<button type="button" class="btn btn--sm btn--ghost" data-me-limpiar>Limpiar</button>` : ''}
      </div>
    </header>
    ${lista.length ? html`<div class="table-wrap"><table class="tbl tbl--ev tbl--tarjetas">
      <thead><tr><th>Candidato</th><th>Etapa</th><th>Avance</th><th>Entrevista</th><th>Mi evaluación</th></tr></thead>
      <tbody>${lista.map(({ c, p, ev, hecha }) => html`<tr data-me-cand="${c.id}" tabindex="0">
        <td><strong>${c.nombre}</strong><small class="muted block">${[c.posicion, c.subsector || c.servicio, c.area].filter(Boolean).join(' · ')}</small></td>
        <td>${stagePill(c.stage, { small: true })}${c.stage === 'cancelado' && (c.motivos_baja || []).length ? html`<small class="muted block">${c.motivos_baja.join(', ')}</small>` : ''}</td>
        <td>${avanceHtml(c)}</td>
        <td>${c.en_entrevista ? fmtDate(c.en_entrevista) : html`<span class="muted">a coordinar</span>`}</td>
        <td>${hecha ? html`${barraPuntaje(p, { chica: true })}${decisionChip(ev?.decision)}${revisionChip(ev?.revision)}${ev?.decision === 'espera' && diasEnEspera(ev, todayISO()) != null ? html`<small class="ev-espera-dias ${esperaVencida(ev, todayISO()) ? 'is-vencida' : ''}">hace ${diasEnEspera(ev, todayISO())} días</small>` : ''}${ev?.referir_sector ? html`<small class="muted block">${referidoTxt(ev)}</small>` : ''}` : html`<span class="ev-sin">${ABIERTAS.has(c.stage) ? 'Sin evaluar' : 'Sin resultado cargado'}</span>`}</td>
      </tr>`)}</tbody></table></div>`
    : mascot('empty', { compact: true, size: 110, text: hayFiltros || q ? 'No hay candidatos con estos filtros.' : vista === 'pend' ? 'No tenés candidatos pendientes de entrevista.' : 'No hay candidatos en esta vista.' })}
  </section>`;
}

// Embudo: cuántos llegaron a cada paso (por la etapa actual; los dados de baja cuentan hasta la entrevista)
const orden = (code) => state.stageMap[code]?.orden ?? -1;
const llego = (c, code) => c.stage !== 'cancelado' && orden(c.stage) >= orden(code);
function pasosEmbudo(todos) {
  const cs = todos.map((x) => x.c);
  return [
    ['Candidatos', cs.length],
    ['Entrevistados', cs.filter((c) => c.en_entrevista || llego(c, 'entrevista_aprobada')).length],
    ['Aprobaron la entrevista', cs.filter((c) => llego(c, 'entrevista_aprobada')).length],
    ['Examen médico', cs.filter((c) => llego(c, 'examen_medico')).length],
    ['Ingresaron', cs.filter((c) => c.stage === 'ingresado').length],
  ];
}
function embudo(todos) {
  const pasos = pasosEmbudo(todos);
  const max = Math.max(1, pasos[0][1]);
  return html`<ol class="funnel">${pasos.map(([l, n], i) => html`<li>
    <span class="funnel-lbl">${l}</span>
    <span class="funnel-bar"><span class="bars-fill bars-fill--${['sky', 'blue', 'navy', 'orange', 'green'][i]}" style="width:${prevSize('mef|' + i)}%" data-w="${(n / max) * 100}" data-k="mef|${i}"></span></span>
    <span class="funnel-n"><b>${n}</b>${i ? html`<small>${pasos[i - 1][1] ? Math.round((n / pasos[i - 1][1]) * 100) : 0}% del paso anterior</small>` : ''}</span></li>`)}</ol>`;
}
function contarMotivos(xs) {
  const m = new Map();
  xs.forEach((x) => { const ms = (x.c.motivos_baja || []).length ? x.c.motivos_baja : ['Sin motivo cargado']; ms.forEach((k) => m.set(k, (m.get(k) || 0) + 1)); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// Reporte general en Excel: candidatos del alcance, embudo y motivos de baja (sin datos personales)
async function descargarReporte() {
  const { downloadXlsx } = await import('../lib/xlsx.js');
  const todos = state.misEntrevistas.map((c) => ({ c, ev: c.evaluacion, p: puntaje(c.evaluacion), hecha: tieneEvaluacion(c.evaluacion) }));
  const lbl = (code) => state.stageMap[code]?.label || code;
  const rec = { aprobado: 'Avanza', espera: 'En espera', rechazado: 'No continúa' };
  const rev = { pendiente: 'Pendiente de RRHH', confirmada: 'Confirmada', desestimada: 'No confirmada' };
  const filas = [...todos].sort((a, b) => String(b.c.en_entrevista || '').localeCompare(String(a.c.en_entrevista || '')));
  const pasos = pasosEmbudo(todos);
  const bajas = todos.filter((x) => x.c.stage === 'cancelado');
  downloadXlsx(`Mis_entrevistas_${todayISO()}.xlsx`, [
    { name: 'Candidatos', title: 'Candidatos de mi alcance', note: `${filas.length} candidatos`,
      columns: [['Candidato', 30], ['Puesto', 22], ['Sector', 16], ['Especialidad', 16], ['Yacimiento', 11], ['Etapa', 18], ['Avance', 9, true], ['Entrevista', 12],
        ['Mi puntaje', 10, true], ['Nivel sugerido', 22], ['Semáforo', 13], ['Referido a', 24], ['RRHH', 18], ['Motivo de baja', 26], ['Fecha de baja', 12]].map(([header, width, pct]) => ({ header, width, pct })),
      rows: filas.map(({ c, ev, p }) => { const a = avanceProceso(c.stage, state.stages);
        return [c.nombre, c.posicion, c.servicio, c.subsector, c.area, lbl(c.stage), a == null ? null : a / 100, c.en_entrevista, p ? p.pct / 100 : null,
          ev?.categoria_sugerida, rec[ev?.decision] || null, ev?.referir_sector ? [ev.referir_sector, ev.referir_subsector].filter(Boolean).join(' · ') : null, rev[ev?.revision] || null, (c.motivos_baja || []).join(', ') || null, c.fecha_baja]; }) },
    { name: 'Embudo', title: 'Embudo del proceso', columns: [{ header: 'Paso', width: 28 }, { header: 'Cantidad', width: 10 }, { header: '% del paso anterior', width: 18, pct: true }],
      rows: pasos.map(([l, n], i) => [l, n, i && pasos[i - 1][1] ? n / pasos[i - 1][1] : null]) },
    { name: 'Motivos de baja', title: 'Motivos de baja', note: `${bajas.length} bajas`, columns: [{ header: 'Motivo', width: 30 }, { header: 'Cantidad', width: 10 }, { header: '%', width: 8, pct: true }],
      rows: contarMotivos(bajas).map(([k, n]) => [k, n, bajas.length ? n / bajas.length : null]) },
  ]);
}

// Torta (anillo) con leyenda: [[etiqueta, cantidad, color]]
function torta(segs, centro) {
  const total = segs.reduce((a, [, n]) => a + n, 0);
  let acc = 0;
  const grad = total ? segs.filter(([, n]) => n).map(([, n, col]) => { const a = acc; acc += (n / total) * 100; return `${col} ${a}% ${acc}%`; }).join(', ') : 'var(--ir-tabs) 0 100%';
  return html`<div class="me-torta">
    <div class="me-anillo" style="background: conic-gradient(${grad})" role="img" aria-label="${segs.map(([l, n]) => `${l}: ${n}`).join(', ')}"><span><b>${centro ?? total}</b></span></div>
    <ul class="me-leyenda">${segs.map(([l, n, col]) => html`<li><i style="background:${col}"></i>${l}<b>${n}</b><small>${total ? Math.round((n / total) * 100) : 0}%</small></li>`)}</ul>
  </div>`;
}

// Resumen de lectura rápida: entrevistas por mes, estado de los candidatos, resultados y recomendaciones
function resumen(todos, hoy) {
  const conFecha = todos.filter((x) => x.c.en_entrevista && x.c.en_entrevista <= hoy);
  const meses = [...new Set(conFecha.map((x) => x.c.en_entrevista.slice(0, 7)))].sort().slice(-6)
    .map((m) => { const xs = conFecha.filter((x) => x.c.en_entrevista.startsWith(m)); return [m, xs.length, xs.filter((x) => x.hecha).length]; });
  const maxM = Math.max(1, ...meses.map((m) => m[1]));
  const grupo = (c) => (c.stage === 'cancelado' ? 'fuera' : c.stage === 'ingresado' ? 'ing' : ABIERTAS.has(c.stage) ? 'ent' : 'avanza');
  const cuenta = (g) => todos.filter((x) => grupo(x.c) === g).length;
  const evs = todos.filter((x) => x.hecha);
  const nivel = (n) => evs.filter((x) => x.p?.nivel === n).length;
  const evaluados = todos.map((x) => x.ev).filter((ev) => ev && CRITERIOS.some(([k]) => ev[k]));
  const promK = (k) => { const v = evaluados.map((ev) => ev[k]).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const rec = (f) => evs.filter((x) => f(x.ev)).length;
  return html`<section class="grid-2">
    <article class="card"><h2 class="card-title">Entrevistas por mes</h2>
      ${meses.length ? html`<div class="cols" role="group" aria-label="Entrevistas por mes">${meses.map(([m, n, ok]) => html`<div class="col" title="${mesLbl(m)}: ${n} entrevistas, ${ok} con devolución">
        <span class="col-val">${n}</span>
        <span class="col-bar"><span class="col-fill" style="height:${prevSize('me|' + m)}%" data-h="${(n / maxM) * 100}" data-k="me|${m}"></span></span>
        <span class="col-lbl">${MESES[Number(m.slice(5, 7)) - 1].slice(0, 3)}</span></div>`)}</div>
`
      : html`<p class="muted">Todavía no hay entrevistas con fecha.</p>`}
    </article>
    <article class="card"><h2 class="card-title">Dónde están hoy</h2>
      ${torta([['En entrevista', cuenta('ent'), 'var(--ir-sky)'], ['Avanzan en el proceso', cuenta('avanza'), 'var(--ir-lime)'], ['Ingresaron', cuenta('ing'), 'var(--ir-pri)'], ['Fuera del proceso', cuenta('fuera'), 'var(--ir-gray)']], todos.length)}
    </article>
    <article class="card"><h2 class="card-title">Embudo del proceso</h2>
      ${embudo(todos)}
    </article>
    <article class="card"><h2 class="card-title">Motivos de baja</h2>
      ${(() => { const bajas = todos.filter((x) => x.c.stage === 'cancelado'); const ms = contarMotivos(bajas);
        return bajas.length ? bars(ms, { color: 'red', total: bajas.length, chart: 'me-mot' }) : html`<p class="muted">No hay candidatos dados de baja.</p>`; })()}
    </article>
    <article class="card"><h2 class="card-title">Resultado de mis evaluaciones</h2>
      ${evs.length ? torta(NIVELES.map(([, l, t]) => [l, nivel(l), t === 'ok' ? 'var(--ir-pri)' : t === 'medio' ? '#D9A21B' : '#C9653A']), evs.length) : html`<p class="muted">Todavía no cargaste evaluaciones.</p>`}
    </article>
    <article class="card"><h2 class="card-title">Promedio por habilidad</h2>
      ${evaluados.length ? bars(CRITERIOS.map(([k, l]) => [l, Math.round(promK(k) * 10) / 10]), { max: 5, color: 'green', fmt: (n) => `${String(n).replace('.', ',')} / 5`, chart: 'me-hab' }) : html`<p class="muted">Sin calificaciones todavía.</p>`}
      <h2 class="card-title mt">Semáforo de mis entrevistas</h2>
      ${evs.some((x) => x.ev?.decision) ? bars([
        ['Avanza', rec((e) => e.decision === 'aprobado'), 'green'], ['En espera', rec((e) => e.decision === 'espera'), 'yellow'], ['No continúa', rec((e) => e.decision === 'rechazado'), 'red'],
        ['Pendientes de RRHH', rec((e) => e.revision === 'pendiente'), 'orange'], ['Confirmadas por RRHH', rec((e) => e.revision === 'confirmada'), 'navy'],
        ['No confirmadas', rec((e) => e.revision === 'desestimada'), 'sky'],
      ], { chart: 'me-rec' }) : html`<p class="muted">Todavía no hiciste recomendaciones.</p>`}
    </article>
  </section>`;
}

// Agenda del mes: entrevistas por día (fecha de entrevista que carga RRHH)
function agenda(todos, hoy) {
  const [y0, m0] = hoy.split('-').map(Number);
  const p = new Date(Date.UTC(y0, m0 - 1 + mesOff, 1));
  const y = p.getUTCFullYear(); const m = p.getUTCMonth();
  const ultimo = new Date(Date.UTC(y, m + 1, 0));
  const inicio = masDias(p, -((p.getUTCDay() + 6) % 7));
  const celdas = Array.from({ length: Math.ceil((((p.getUTCDay() + 6) % 7) + ultimo.getUTCDate()) / 7) * 7 }, (_, i) => iso(masDias(inicio, i)));
  const desde = iso(p); const hasta = iso(ultimo);
  const porDia = new Map();
  todos.filter((x) => x.c.en_entrevista && x.c.en_entrevista >= desde && x.c.en_entrevista <= hasta)
    .forEach((x) => { if (!porDia.has(x.c.en_entrevista)) porDia.set(x.c.en_entrevista, []); porDia.get(x.c.en_entrevista).push(x); });
  const delMes = [...porDia.values()].flat().length;
  if (!diaSel || diaSel < desde || diaSel > hasta) diaSel = hoy >= desde && hoy <= hasta ? hoy : desde;
  const sel = porDia.get(diaSel) || [];
  const fSel = feriado(diaSel);
  const di = (new Date(diaSel + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return html`<section class="me-ag-head">
      <b>${MESES[m]} ${y}</b><span class="muted">${delMes} ${delMes === 1 ? 'entrevista' : 'entrevistas'}</span>
      <span class="spacer"></span>
      <div class="ag-nav"><button type="button" class="btn btn--sm" data-me-mes="-1" aria-label="Mes anterior">←</button>
        <button type="button" class="btn btn--sm ${mesOff === 0 ? 'btn--primary' : ''}" data-me-mes="hoy">Este mes</button>
        <button type="button" class="btn btn--sm" data-me-mes="1" aria-label="Mes siguiente">→</button></div>
    </section>
    <section class="ag-mes-wrap">
      <div class="ag-mes" role="grid" aria-label="${MESES[m]} ${y}">
        ${DIAS.map((d, i) => html`<span class="ag-mes-dsem ${i > 4 ? 'is-finde' : ''}" role="columnheader">${d.slice(0, 3)}</span>`)}
        ${celdas.map((d, i) => {
          const fuera = d < desde || d > hasta; const xs = porDia.get(d) || []; const f = feriado(d);
          return html`<button type="button" role="gridcell" class="ag-cel ${fuera ? 'is-fuera' : ''} ${i % 7 > 4 ? 'is-finde' : ''} ${d === hoy ? 'is-hoy' : ''} ${d === diaSel ? 'is-sel' : ''} ${f ? 'is-' + f.tipo : ''}" data-me-dia="${d}" aria-pressed="${d === diaSel}" ${fuera ? html`tabindex="-1"` : ''}>
            <span class="ag-cel-n">${Number(d.slice(8))}</span>
            ${f ? html`<span class="ag-cel-fer" title="${f.nombre}">${f.tipo === 'feriado' ? 'Feriado' : 'No laborable'}</span>` : ''}
            ${xs.length ? html`<span class="ag-cel-cta ag--entrevista"><i></i>${xs.length} ${xs.length === 1 ? 'entrevista' : 'entrevistas'}</span>` : ''}
          </button>`;
        })}
      </div>
      <aside class="ag-detalle" aria-live="polite">
        <header><b>${DIAS[di]} ${Number(diaSel.slice(8))} de ${MESES[Number(diaSel.slice(5, 7)) - 1].toLowerCase()}</b>${diaSel === hoy ? html`<em>hoy</em>` : ''}</header>
        ${fSel ? html`<p class="ag-feriado ag-feriado--${fSel.tipo}">${fSel.tipo === 'feriado' ? 'Feriado' : 'No laborable'} · ${fSel.nombre}</p>` : ''}
        ${sel.length ? sel.map(({ c, hecha, p }) => html`<button type="button" class="ag-ev ag--entrevista" data-me-cand="${c.id}">
          <small>${hecha ? `Evaluado · ${p ? p.pct + '%' : 'con devolución'}` : 'Entrevista'}</small><b>${c.nombre}</b><span>${[c.posicion, c.subsector || c.servicio, c.area].filter(Boolean).join(' · ')}</span></button>`)
        : html`<p class="ag-vacio">Sin entrevistas</p>`}
      </aside>
    </section>`;
}

// Mis sillas: las sillas de su alcance agrupadas por yacimiento y sector, con su cobertura
function misSillas() {
  const ps = state.misSillas || [];
  if (!ps.length) return mascot('empty', { compact: true, size: 110, text: 'No tenés sillas asignadas.' });
  const grupos = new Map();
  [...ps].sort((a, b) => `${a.yacimiento} ${a.sector} ${a.puesto}`.localeCompare(`${b.yacimiento} ${b.sector} ${b.puesto}`, 'es', { numeric: true }))
    .forEach((p) => { const k = `${p.yacimiento || ''}|${p.sector || ''}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
  const cubierta = (p) => p.stage === 'ingresado';
  const enProceso = (p) => !cubierta(p) && p.stage !== 'sin_candidato' && !!p.candidato_nombre;
  const tot = ps.length; const cub = ps.filter(cubierta).length; const proc = ps.filter(enProceso).length;
  return html`<section class="card me-sillas-res">
      <span><b>${tot}</b> sillas</span><span><b>${cub}</b> cubiertas</span><span><b>${proc}</b> en proceso</span><span><b>${tot - cub - proc}</b> vacantes</span>
    </section>
    ${[...grupos.entries()].map(([k, xs]) => { const [yac, sec] = k.split('|'); const c = xs.filter(cubierta).length; return html`<section class="card me-sillas">
      <header class="me-sillas-head"><span class="tag">${yac}</span><b>${sec || 'Sin sector'}</b><span class="spacer"></span>
        <span class="me-sillas-prog"><span class="ev-track"><span style="width:${Math.round((c / xs.length) * 100)}%"></span></span><small><b>${c}</b>/${xs.length} cubiertas</small></span></header>
      <div class="table-wrap"><table class="tbl tbl--tarjetas">
        <thead><tr><th>Puesto</th><th>Persona asignada</th><th>Etapa</th><th class="hide-sm">Terna</th><th>Mes objetivo</th><th class="hide-sm">Ingreso</th></tr></thead>
        <tbody>${xs.map((p) => html`<tr>
          <td data-th="Puesto"><strong>${p.puesto}</strong><small class="muted block">${[p.diagrama, p.turno].filter(Boolean).join(' · ')}</small></td>
          <td data-th="Persona">${p.candidato_nombre || html`<span class="muted">— vacante —</span>`}${p.procedencia ? html`<small class="muted block">${p.procedencia}</small>` : ''}</td>
          <td data-th="Etapa">${stagePill(p.stage, { small: true })}</td>
          <td data-th="Terna" class="hide-sm">${p.en_terna ? `${p.en_terna} en proceso` : ''}</td>
          <td data-th="Mes objetivo">${p.fecha_objetivo ? mesLbl(p.fecha_objetivo.slice(0, 7)) : ''}</td>
          <td data-th="Ingreso" class="hide-sm">${p.fecha_ingreso ? fmtDate(p.fecha_ingreso) : p.ingreso_previsto ? html`<span class="muted">previsto ${fmtDate(p.ingreso_previsto)}</span>` : ''}</td>
        </tr>`)}</tbody></table></div></section>`; })}`;
}

// Aviso al abrir la app: cuántos candidatos tiene en espera (una vez por sesión)
function avisarEspera(n, vencidas = 0) {
  let ya = false;
  try { ya = sessionStorage.getItem('reclutapp.espera.avisado') === '1'; } catch { /* sin storage */ }
  if (!n || ya) return;
  try { sessionStorage.setItem('reclutapp.espera.avisado', '1'); } catch { /* sin storage */ }
  setTimeout(() => toast(`Tenés ${n} ${n === 1 ? 'candidato' : 'candidatos'} en espera${vencidas ? ` · ${vencidas} hace más de ${ESPERA_DIAS} días: definí si avanzan o no` : ''}`, vencidas ? 'error' : 'info', 8000), 600);
}

// Sectores para "Referir" (lista de la base, sin datos de personas)
let sectoresRef = [];
async function cargarSectores() {
  if (sectoresRef.length) return;
  const { data } = await sb.rpc('sectores_disponibles');
  sectoresRef = opcionesDe(data || []);
}

async function abrir(id) {
  await cargarSectores();
  const c = state.misEntrevistas.find((x) => x.id === id);
  if (!c) return;
  const ev = c.evaluacion || null;
  const abierta = ABIERTAS.has(c.stage);
  const root = openDrawer(html`<form id="me-form" class="ficha-form">
    <dl class="me-datos">
      <div><dt>Puesto</dt><dd>${c.posicion || '—'}</dd></div>
      <div><dt>Sector</dt><dd>${[c.servicio, c.subsector].filter(Boolean).join(' · ') || '—'}</dd></div>
      <div><dt>Yacimiento</dt><dd>${c.area || '—'}</dd></div>
      <div><dt>Localidad</dt><dd>${c.localidad || '—'}</dd></div>
      <div><dt>Procedencia</dt><dd>${c.procedencia || '—'}</dd></div>
      <div><dt>Entrevista</dt><dd>${c.en_entrevista ? fmtDate(c.en_entrevista) : 'a coordinar'}</dd></div>
      <div><dt>Etapa</dt><dd>${stagePill(c.stage, { small: true })}</dd></div>
      ${c.stage === 'cancelado' ? html`<div class="me-baja"><dt>Motivo de baja</dt><dd>${(c.motivos_baja || []).join(', ') || 'Sin motivo cargado'}${c.fecha_baja ? html` <small class="muted">· ${fmtDate(c.fecha_baja)}</small>` : ''}</dd></div>` : ''}
      ${c.cv_path ? html`<div><dt>CV</dt><dd><button type="button" class="btn btn--sm" data-act="cv">Ver CV</button></dd></div>` : ''}
    </dl>
    ${evaluacionPane(ev, { recomendar: true, puedeRecomendar: abierta, deRRHH: c.rrhh || [], referir: { sectores: sectoresRef } })}
    <div class="form-actions ficha-acciones"><span class="spacer"></span>
      <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
      <button type="submit" class="btn btn--primary">Guardar</button>
    </div>
  </form>`, { title: c.nombre, wide: true });

  const form = root.querySelector('#me-form');
  bindEvaluacion(root, form);
  root.querySelector('[data-act="cv"]')?.addEventListener('click', async () => {
    const { data, error } = await sb.storage.from('cvs').createSignedUrl(c.cv_path, 120);
    if (error) return toast(error.message, 'error');
    window.open(data.signedUrl, '_blank', 'noopener');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const valores = leerEvaluacion(form);
    const fila = armarEvaluacion(valores, ev, { hoy: todayISO() });
    const nueva = ['aprobado', 'rechazado'].includes(valores.decision) && valores.decision !== ev?.decision;
    if (nueva && !(await confirmDialog(`${valores.decision === 'rechazado' ? '¿Marcar que no continúa' : '¿Marcar que avanza'} ${c.nombre}? RRHH recibe el aviso y confirma el resultado.`, { ok: 'Enviar a RRHH' }))) return;
    const refNueva = valores.referir_sector && (valores.referir_sector !== ev?.referir_sector || (valores.referir_subsector || null) !== (ev?.referir_subsector || null));
    const btn = e.submitter; btn.disabled = true;
    try { await guardarEvaluacion(sb, c.id, fila, ev); } catch (err) { btn.disabled = false; toast(err.message || String(err), 'error'); return; }
    toast(nueva ? 'Resultado enviado a RRHH' : refNueva ? 'Referencia enviada a RRHH' : valores.decision === 'espera' && ev?.decision !== 'espera' ? 'Candidato en espera' : 'Evaluación guardada', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
  });
}
