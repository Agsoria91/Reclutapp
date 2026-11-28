// Mis entrevistas (rol Entrevistador): candidatos de su sector, especialidad y yacimiento.
// Pendientes de entrevista + historial de todos los entrevistados de su alcance (aunque no tengan
// resultado cargado). La recomendación queda pendiente hasta que RRHH la confirma.
// La base ya recorta la lista y no envía DNI, teléfono, mail ni sueldo.
import { html } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { fmtDate, norm, todayISO } from '../lib/format.js';
import { openDrawer, closeDrawer, toast, confirmDialog, stagePill, animateIn, saveLocal } from '../components/ui.js';
import { mHead, mKpis, mTabs, subTab } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';
import { puntaje, armarEvaluacion, tieneEvaluacion, avanceProceso } from '../lib/evaluacion.js';
import { feriado } from '../data/feriados.js';
import { evaluacionPane, leerEvaluacion, bindEvaluacion, guardarEvaluacion, barraPuntaje, decisionChip, revisionChip } from '../components/evaluacion.js';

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
const filtros = { etapa: '', mes: '', area: '', sub: '' };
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
  const proximas = todos.filter((x) => x.c.en_entrevista && x.c.en_entrevista >= hoy && ABIERTAS.has(x.c.stage));
  const notas = todos.map((x) => x.p?.pct).filter((n) => n != null);
  const promedio = notas.length ? Math.round(notas.reduce((a, b) => a + b, 0) / notas.length) : null;
  const sub = [alcance?.sectores, alcance?.subsectores, alcance?.yacimientos, alcance?.puestos].filter((x) => x?.length).map((x) => x.join(', ')).join(' · ');
  const tab = subTab('misentrevistas', ['listado', 'agenda'], 'listado');

  el.innerHTML = String(html`
  ${mHead({ titulo: 'Mis entrevistas', sub: sub || ' ' })}
  ${mKpis([
    { icono: 'entrevistas', label: 'Por entrevistar', valor: pend.length, id: 'me-pend', attrs: 'data-mevista="pend"', sel: tab === 'listado' && vista === 'pend', sub: 'sin evaluación' },
    { icono: 'agenda', label: 'Próximas', valor: proximas.length, id: 'me-prox', attrs: 'data-mevista="prox"', sel: tab === 'listado' && vista === 'prox', sub: 'entrevistas agendadas' },
    { icono: 'candidatos', label: 'Historial', valor: hist.length, id: 'me-hist', attrs: 'data-mevista="hist"', sel: tab === 'listado' && vista === 'hist', sub: `${hist.filter((x) => x.hecha).length} con mi devolución` },
    { icono: 'reloj', label: 'Pendientes de RRHH', valor: revisar.length, id: 'me-rev', tono: revisar.length ? 'aviso' : '', attrs: 'data-mevista="rev"', sel: tab === 'listado' && vista === 'rev', sub: 'recomendaciones a confirmar' },
    { icono: 'alta', label: 'Puntaje promedio', valor: promedio ?? 0, sufijo: '%', id: 'me-prom', tono: promedio == null ? '' : promedio >= 80 ? 'ok' : promedio < 60 ? 'aviso' : '', barra: promedio ?? 0, sub: `${notas.length} ${notas.length === 1 ? 'evaluación' : 'evaluaciones'}` },
  ])}
  ${mTabs('misentrevistas', [['listado', 'Listado'], ['agenda', 'Agenda']], tab)}
  <div class="m-cuerpo">${tab === 'agenda' ? agenda(todos, hoy) : listado(todos, { pend, hist, revisar, proximas })}</div>`);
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

function listado(todos, { pend, hist, revisar, proximas }) {
  let lista = vista === 'pend' ? pend : vista === 'rev' ? revisar : vista === 'prox' ? proximas : hist;
  const q = norm(buscar);
  if (q) lista = lista.filter((x) => norm([x.c.nombre, x.c.area, x.c.servicio, x.c.subsector, x.c.posicion].join(' ')).includes(q));
  if (filtros.etapa) lista = lista.filter((x) => x.c.stage === filtros.etapa);
  if (filtros.mes) lista = lista.filter((x) => (x.c.en_entrevista || '').startsWith(filtros.mes));
  if (filtros.area) lista = lista.filter((x) => x.c.area === filtros.area);
  if (filtros.sub) lista = lista.filter((x) => (x.c.subsector || '') === filtros.sub);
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
        ${hayFiltros ? html`<button type="button" class="btn btn--sm btn--ghost" data-me-limpiar>Limpiar</button>` : ''}
      </div>
    </header>
    ${lista.length ? html`<div class="table-wrap"><table class="tbl tbl--ev tbl--tarjetas">
      <thead><tr><th>Candidato</th><th>Etapa</th><th>Avance</th><th>Entrevista</th><th>Mi evaluación</th></tr></thead>
      <tbody>${lista.map(({ c, p, ev, hecha }) => html`<tr data-me-cand="${c.id}" tabindex="0">
        <td><strong>${c.nombre}</strong><small class="muted block">${[c.posicion, c.subsector || c.servicio, c.area].filter(Boolean).join(' · ')}</small></td>
        <td>${stagePill(c.stage, { small: true })}</td>
        <td>${avanceHtml(c)}</td>
        <td>${c.en_entrevista ? fmtDate(c.en_entrevista) : html`<span class="muted">a coordinar</span>`}</td>
        <td>${hecha ? html`${barraPuntaje(p, { chica: true })}${decisionChip(ev?.decision)}${revisionChip(ev?.revision)}` : html`<span class="ev-sin">${ABIERTAS.has(c.stage) ? 'Sin evaluar' : 'Sin resultado cargado'}</span>`}</td>
      </tr>`)}</tbody></table></div>`
    : mascot('empty', { compact: true, size: 110, text: hayFiltros || q ? 'No hay candidatos con estos filtros.' : vista === 'pend' ? 'No tenés candidatos pendientes de entrevista.' : 'No hay candidatos en esta vista.' })}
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

function abrir(id) {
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
      ${c.cv_path ? html`<div><dt>CV</dt><dd><button type="button" class="btn btn--sm" data-act="cv">Ver CV</button></dd></div>` : ''}
    </dl>
    ${evaluacionPane(ev, { recomendar: true, puedeRecomendar: abierta })}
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
    const nueva = valores.decision && valores.decision !== ev?.decision;
    if (nueva && !(await confirmDialog(`${valores.decision === 'rechazado' ? '¿Recomendar no continuar' : '¿Recomendar avanzar'} con ${c.nombre}? RRHH recibe el aviso y confirma el resultado.`, { ok: 'Enviar a RRHH' }))) return;
    const btn = e.submitter; btn.disabled = true;
    try { await guardarEvaluacion(sb, c.id, fila, ev); } catch (err) { btn.disabled = false; toast(err.message || String(err), 'error'); return; }
    toast(nueva ? 'Recomendación enviada a RRHH' : 'Evaluación guardada', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
  });
}
