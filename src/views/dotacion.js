// Evolución de la dotación: nóminas mensuales de SAP integradas con la Nómina de la app
// (yacimiento, sector y encuadre salen de la app) contra la dotación pedida del consolidado.
// Mismos filtros y períodos que la Nómina. RRHH y lectores con permiso Dotación ven nombres,
// movimientos e historial; el resto de los lectores, solo totales.
import './dotacion.css';
import { html, raw, esc } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis } from '../components/moderno.js';
import { toast, confirmDialog, openDrawer, loadLocal, saveLocal, filterGroup, toggleFilter, multiSelectFilter, bars, animateIn } from '../components/ui.js';
import { icono } from '../components/iconos.js';
import { norm } from '../lib/format.js';
import { movimientos } from '../lib/nominaMensual.js';
import {
  totalesMeses, porDivision, mapaPedido, etiquetaMes, mesLargo, mesAnterior, COMPARTIDO, SIN_DIVISION,
  DIMS_DOT, valorDim, hayFiltros, filtrarRes, opcionesDim, periodo, movimientosPeriodo, personasPeriodo,
} from '../lib/dotacion.js';
import { historialDe, olvidarMeses } from '../components/historialDotacion.js';

const K = 'reclutapp.dotacion.';
let res = null; let pidiendo = false; let error = null;
let filas = null; let pidiendoFilas = false; // todas las filas mensuales (RRHH y permiso Dotación)
let revisarSap = null;
let meses = new Set(loadLocal(K + 'meses', []));
const filtros = Object.fromEntries(DIMS_DOT.map((d) => [d, new Set(loadLocal(K + 'f.' + d, []))]));
let tab = loadLocal(K + 'tab', 'resumen');
let filtrosAbiertos = false; let openMulti = null;
let buscar = ''; let filtroMov = 'todos';
let capKeys = null; let pidiendoCap = false; let soloCap = false; // capacitaciones por persona (DNI o clave)
const abiertas = new Set();
let vista = null;
const completo = () => state.isStaff || state.isDotacion;
const redibujar = () => { if (vista?.isConnected) render(vista); };
const guardarFiltros = () => { DIMS_DOT.forEach((d) => saveLocal(K + 'f.' + d, [...filtros[d]])); saveLocal(K + 'meses', [...meses]); };

// ---------------------------------------------------------------- datos
function pedirResumen(forzar = false) {
  if ((res && !forzar) || pidiendo) return;
  pidiendo = true;
  sb.rpc('dotacion_resumen').then(({ data, error: e }) => {
    pidiendo = false; error = e || null; res = data || { cecos: [], pedido: [], movimientos: [] };
    redibujar();
  });
}

// Todas las nóminas mensuales, un pedido por mes en paralelo. RRHH lee la tabla (DNI);
// el lector con permiso Dotación, la vista con una clave en lugar del DNI.
function pedirFilas(listaMeses) {
  if (filas || pidiendoFilas || !completo() || !listaMeses.length) return;
  pidiendoFilas = true;
  const staff = state.isStaff;
  const tabla = staff ? 'nomina_mensual' : 'nomina_mensual_dotacion';
  const cols = `mes, posicion, funcion, ceco, gerencia, yacimiento, sector, encuadre, ocupada, aprobada, nombre, ${staff ? 'dni' : 'clave'}`;
  const unMes = async (mes) => {
    const out = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error: e } = await sb.from(tabla).select(cols).eq('mes', mes).order('id').range(desde, desde + 999);
      if (e) throw e;
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  };
  Promise.all(listaMeses.map(unMes)).then((xs) => {
    const m = new Map();
    listaMeses.forEach((mes, i) => m.set(mes, staff ? xs[i] : xs[i].map((f) => ({ ...f, dni: f.clave }))));
    filas = m;
  }).catch((e) => { console.warn('nomina_mensual', e); filas = new Map(); }).finally(() => { pidiendoFilas = false; redibujar(); });
}

function pedirCapacitados() {
  if (capKeys || pidiendoCap || !completo()) return;
  pidiendoCap = true;
  const staff = state.isStaff;
  sb.from(staff ? 'capacitacion_cursantes' : 'capacitacion_cursantes_dotacion').select(staff ? 'dni' : 'clave').limit(10000).then(({ data }) => {
    const m = new Map();
    for (const r of data || []) { const k = staff ? r.dni : r.clave; m.set(k, (m.get(k) || 0) + 1); }
    capKeys = m;
  }).finally(() => { pidiendoCap = false; redibujar(); });
}

function pedirRevision(forzar = false) {
  if (!state.isStaff || (revisarSap && !forzar)) return;
  revisarSap = { cargando: true };
  sb.rpc('revisar_nomina_sap').then(({ data }) => { revisarSap = data || {}; redibujar(); });
}

// ---------------------------------------------------------------- gráfico
function grafico(lista, sel) {
  const W = 1100; const H = 260; const L = 40; const R = 10; const T = 14; const B = 26;
  const valores = lista.flatMap((m) => [m.posiciones, m.personas, m.pedido ?? m.personas]);
  const paso = Math.max(10, 10 ** Math.floor(Math.log10(Math.max(10, Math.max(...valores)))) / 2);
  const min = Math.max(0, Math.floor((Math.min(...valores) * 0.92) / paso) * paso);
  const max = Math.ceil((Math.max(...valores) * 1.04) / paso) * paso || paso;
  const n = lista.length;
  const x = (i) => (n === 1 ? (L + W - R) / 2 : L + ((W - L - R) * i) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - min) / Math.max(1, max - min));
  const linea = (k) => lista.map((m, i) => (m[k] == null ? null : `${x(i).toFixed(1)} ${y(m[k]).toFixed(1)}`))
    .reduce((acc, p) => { if (p == null) { acc.corte = true; return acc; } acc.d += `${acc.corte || !acc.d ? 'M' : 'L'}${p}`; acc.corte = false; return acc; }, { d: '', corte: false }).d;
  let g = '';
  const pasoEje = (max - min) / paso > 6 ? paso * 2 : paso;
  for (let v = min; v <= max; v += pasoEje) g += `<line class="dt-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="dt-eje" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const salto = n > 18 ? 3 : n > 9 ? 2 : 1;
  lista.forEach((m, i) => { if (i % salto === 0 || i === n - 1) g += `<text class="dt-eje" x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 && n > 1 ? 'end' : i === 0 ? 'start' : 'middle'}">${etiquetaMes(m.mes)}</text>`; });
  const ancho = n > 1 ? (W - L - R) / (n - 1) : 40;
  lista.forEach((m, i) => { if (sel.has(m.mes)) g += `<rect class="dt-sel" x="${x(i) - ancho / 2}" y="${T}" width="${ancho}" height="${H - T - B}"/>`; });
  g += `<path class="dt-area" d="${linea('personas')}L${x(n - 1)} ${y(min)}L${x(0)} ${y(min)}Z"/>`;
  g += `<path class="dt-l-pos" d="${linea('posiciones')}"/><path class="dt-l-ped" d="${linea('pedido')}"/><path class="dt-l-per" d="${linea('personas')}"/>`;
  lista.forEach((m, i) => { if (sel.has(m.mes)) g += `<circle class="dt-punto" cx="${x(i)}" cy="${y(m.personas)}" r="5"/>`; });
  lista.forEach((m, k) => { g += `<rect class="dt-hit" data-mes="${m.mes}" x="${x(k) - ancho / 2}" y="${T}" width="${ancho}" height="${H - T - B}"><title>${esc(`${etiquetaMes(m.mes)}: ${m.personas} personas · ${m.posiciones} posiciones${m.pedido != null ? ` · pedido ${m.pedido}` : ''}`)}</title></rect>`; });
  return raw(`<svg class="dt-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dotación mes a mes">${g}</svg>`);
}

// ---------------------------------------------------------------- bloques
const fmtN = (v) => (v == null ? '—' : Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10).replace('.', ','));
const signo = (v) => (v > 0 ? `+${fmtN(v)}` : fmtN(v));
const tono = (dif) => (dif < 0 ? 'dt-falta' : dif > 0 ? 'dt-sobra' : 'dt-ok');
const TIPOS = { rotacion: 'Rotación', baja: 'Baja', ingreso: 'Ingreso', funcion: 'Cambio de función' };
const LECTURA = { optimizacion: ['Optimización', 'dt-ok'], hueco: ['Hueco a cubrir', 'dt-falta'] };
const SITUACION = { ingreso: ['Ingresó en el período', 'dt-sobra'], salida: ['Salió en el período', 'dt-falta'], sigue: ['En nómina', 'dt-ok'] };
const donde = (d) => (d ? [d.yacimiento, d.ceco].filter(Boolean).join(' · ') : '');
const coincide = (q, ...xs) => !q || norm(xs.filter(Boolean).join(' ')).includes(q);

function tablaDivision(filasDiv, hayPedido) {
  if (!filasDiv.length) return html`<p class="vacio">Sin datos para este mes.</p>`;
  const tot = filasDiv.reduce((a, f) => ({ pedido: a.pedido + (f.pedido || 0), personas: a.personas + f.personas }), { pedido: 0, personas: 0 });
  return html`<div class="table-wrap"><table class="tbl tbl--compact dt-div" data-no-ordenar>
    <thead><tr><th>División</th>${hayPedido ? html`<th class="num">Pedido</th>` : ''}<th class="num">Personas</th>${hayPedido ? html`<th class="num">Dif.</th>` : ''}</tr></thead>
    <tbody>${filasDiv.map((f) => {
      const ab = abiertas.has(f.division); const dif = f.personas - (f.pedido || 0);
      const nota = f.division === COMPARTIDO ? 'El consolidado reparte estos CECO en varias divisiones' : f.division === SIN_DIVISION ? 'CECO que no figuran en el consolidado' : '';
      return html`<tr class="dt-div-fila ${ab ? 'is-open' : ''}" data-div="${f.division}" tabindex="0" aria-expanded="${ab}">
          <td><span class="dt-caret">${raw('&#9656;')}</span> <b>${f.division}</b>${nota ? html`<small class="muted dt-nota">${nota}</small>` : ''}
            ${hayPedido && f.pedido ? html`<span class="dt-bar"><span style="width:${Math.min(100, (f.personas / f.pedido) * 100)}%"></span></span>` : ''}</td>
          ${hayPedido ? html`<td class="num">${fmtN(f.pedido)}</td>` : ''}<td class="num">${f.personas}</td>
          ${hayPedido ? html`<td class="num"><span class="dt-tag ${tono(dif)}">${signo(dif)}</span></td>` : ''}</tr>
        ${ab ? f.cecos.map((c) => html`<tr class="dt-ceco"><td>${c.ceco}${c.divisiones.length > 1 ? html` <small class="muted">${c.divisiones.join(' · ')}</small>` : ''}</td>
          ${hayPedido ? html`<td class="num">${fmtN(c.pedido)}</td>` : ''}<td class="num">${c.personas}</td>
          ${hayPedido ? html`<td class="num"><span class="dt-tag ${tono(c.personas - (c.pedido || 0))}">${signo(c.personas - (c.pedido || 0))}</span></td>` : ''}</tr>`) : ''}`;
    })}</tbody>
    <tfoot><tr><td><b>Total</b></td>${hayPedido ? html`<td class="num"><b>${fmtN(tot.pedido)}</b></td>` : ''}<td class="num"><b>${tot.personas}</b></td>${hayPedido ? html`<td class="num"><b>${signo(tot.personas - tot.pedido)}</b></td>` : ''}</tr></tfoot>
  </table></div>`;
}

// Cantidades de movimientos del período: de las filas (con filtros) o del resumen (sin filtros).
function conteos(per, mv) {
  if (mv) {
    const n = (t) => mv.filter((m) => m.tipo === t).length;
    return { ingresos: n('ingreso'), bajas: n('baja'), rotaciones: n('rotacion'), funcion: n('funcion') };
  }
  if (hayFiltros(filtros)) return null;
  const tm = new Map(totalesMeses(res).map((t) => [t.mes, t]));
  const s = (k) => { const xs = per.meses.map((m) => tm.get(m)?.[k]).filter((v) => v != null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; };
  return { ingresos: s('ingresos'), bajas: s('bajas'), rotaciones: s('rotaciones') };
}

function minis(c) {
  return html`<div class="dt-minis"><div><b>${c?.ingresos ?? '—'}</b><span>Ingresos</span></div><div><b>${c?.bajas ?? '—'}</b><span>Bajas</span></div><div><b>${c?.rotaciones ?? '—'}</b><span>Rotaciones</span></div></div>`;
}

function listaMovimientos(mv, varios) {
  if (!mv) return html`<p class="muted small">Cargando el detalle…</p>`;
  const q = norm(buscar);
  const orden = ['rotacion', 'baja', 'ingreso', 'funcion'];
  const base = mv.filter((m) => coincide(q, m.nombre, m.de?.ceco, m.a?.ceco, m.de?.funcion, m.a?.funcion));
  const lista = base.filter((m) => filtroMov === 'todos' || m.tipo === filtroMov)
    .sort((a, b) => b.mes.localeCompare(a.mes) || orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || (a.nombre || '').localeCompare(b.nombre || ''));
  const cuenta = (t) => base.filter((m) => m.tipo === t).length;
  return html`<div class="dt-chips" role="group" aria-label="Tipo de movimiento">
      ${[['todos', `Todos ${base.length}`], ...orden.map((t) => [t, `${TIPOS[t]} ${cuenta(t)}`])].map(([k, t]) => html`<button type="button" class="chip ${filtroMov === k ? 'is-on' : ''}" data-mov="${k}" aria-pressed="${filtroMov === k}">${t}</button>`)}
    </div>
    ${lista.length ? html`<div class="table-wrap dt-movs"><table class="tbl tbl--compact">
      <thead><tr>${varios ? html`<th>Mes</th>` : ''}<th>Persona</th><th>Movimiento</th><th>Origen → destino</th><th>Lectura</th></tr></thead>
      <tbody>${lista.map((m) => html`<tr>
        ${varios ? html`<td>${etiquetaMes(m.mes)}</td>` : ''}
        <td><button type="button" class="linklike" data-hist="${m.dni}" data-nombre="${m.nombre}">${m.nombre}</button></td>
        <td>${TIPOS[m.tipo]}</td>
        <td class="dt-od">${m.tipo === 'funcion' ? `${m.de.funcion} → ${m.a.funcion}` : `${donde(m.de)}${m.de && m.a ? ' → ' : m.de ? ' →' : '→ '}${donde(m.a)}`}</td>
        <td>${m.lectura ? html`<span class="dt-tag ${LECTURA[m.lectura][1]}">${LECTURA[m.lectura][0]}</span>` : ''}</td></tr>`)}</tbody></table></div>`
      : html`<p class="vacio">Sin movimientos para mostrar.</p>`}
    <p class="dt-sub dt-pie"><b>Optimización</b>: el CECO de origen bajó lo pedido ese mismo mes, así que el movimiento no deja una silla libre. <b>Hueco a cubrir</b>: el origen siguió pidiendo lo mismo.</p>`;
}

function listado(per) {
  if (!filas) return html`<p class="muted small">Cargando…</p>`;
  const q = norm(buscar);
  pedirCapacitados();
  const nCap = (p) => capKeys?.get(p.dni) || 0;
  const todos = personasPeriodo(filas, per, filtros).filter((p) => coincide(q, p.nombre, p.ceco, p.funcion, p.posicion, p.yacimiento, p.sector));
  const ps = soloCap ? todos.filter(nCap) : todos;
  const n = (s) => ps.filter((p) => p.situacion === s).length;
  const conCap = todos.filter(nCap).length;
  return html`<div class="dt-chips" role="group" aria-label="Capacitación">
      <button type="button" class="chip ${soloCap ? '' : 'is-on'}" data-cap="0" aria-pressed="${!soloCap}">Todos ${todos.length}</button>
      <button type="button" class="chip ${soloCap ? 'is-on' : ''}" data-cap="1" aria-pressed="${soloCap}">Capacitados ${capKeys ? conCap : '…'}</button></div>
    <p class="dt-sub">${ps.length} personas · ${n('sigue') + n('ingreso')} en nómina a ${mesLargo(per.corte)}${per.base ? ` · ${n('ingreso')} ingresaron y ${n('salida')} salieron desde ${etiquetaMes(per.base)}` : ''}</p>
    ${ps.length ? html`<div class="table-wrap"><table class="tbl tbl--tarjetas is-clickable">
      <thead><tr><th>Nombre</th><th>Yac. · Sector</th><th class="hide-sm">CECO</th><th class="hide-sm">Función</th><th class="hide-sm">POS</th><th>Capacitado</th><th>Situación</th></tr></thead>
      <tbody>${ps.map((p) => html`<tr data-hist="${p.dni}" data-nombre="${p.nombre}" tabindex="0">
        <td data-th="Nombre"><strong>${p.nombre}</strong></td>
        <td data-th="Yac. · Sector">${[p.yacimiento, p.sector].filter(Boolean).join(' · ')}</td>
        <td data-th="CECO" class="hide-sm mono">${p.ceco || ''}</td>
        <td data-th="Función" class="hide-sm">${p.funcion || ''}</td>
        <td data-th="POS" class="hide-sm mono">${p.posicion || ''}</td>
        <td data-th="Capacitado">${nCap(p) ? `${nCap(p)} ${nCap(p) === 1 ? 'curso' : 'cursos'}` : ''}</td>
        <td data-th="Situación"><span class="dt-tag ${SITUACION[p.situacion][1]}">${SITUACION[p.situacion][0]}</span>${p.situacion === 'salida' ? html` <small class="muted">último mes ${etiquetaMes(p.ultimoMes)}</small>` : ''}</td></tr>`)}</tbody></table></div>`
      : html`<p class="vacio">Sin personas para mostrar.</p>`}`;
}

function tablaMovMeses(lista, porMesMv) {
  if (porMesMv && !filas) return html`<p class="muted small">Cargando…</p>`;
  const filasT = lista.map((t) => {
    const mv = porMesMv?.get(t.mes);
    const c = mv ? { ingresos: mv.filter((m) => m.tipo === 'ingreso').length, bajas: mv.filter((m) => m.tipo === 'baja').length, rotaciones: mv.filter((m) => m.tipo === 'rotacion').length }
      : hayFiltros(filtros) ? null : t;
    return [t, c];
  }).filter(([t, c]) => c && c.ingresos != null && (porMesMv ? porMesMv.has(t.mes) : true));
  if (!filasT.length) return html`<p class="vacio">Sin movimientos para mostrar.</p>`;
  return html`<div class="table-wrap"><table class="tbl tbl--compact" data-no-ordenar>
    <thead><tr><th>Mes</th><th class="num">Ingresos</th><th class="num">Bajas</th><th class="num">Rotaciones</th><th class="num">Neto</th><th class="num">Personas</th></tr></thead>
    <tbody>${[...filasT].reverse().map(([t, c]) => html`<tr><td><b>${etiquetaMes(t.mes)}</b></td><td class="num">${c.ingresos || '·'}</td><td class="num">${c.bajas || '·'}</td>
      <td class="num">${c.rotaciones || '·'}</td><td class="num"><span class="dt-tag ${tono(c.ingresos - c.bajas)}">${signo(c.ingresos - c.bajas)}</span></td><td class="num">${t.personas}</td></tr>`)}</tbody>
  </table></div>`;
}

// RRHH: lo que no se pudo integrar solo con la última nómina de SAP
function revision() {
  if (!revisarSap || revisarSap.cargando) return html`<p class="muted small">Cargando…</p>`;
  const grupos = [
    ['no_en_sap', 'Activos en la app que no figuran en SAP', (x) => [x.yacimiento, x.sector, x.ultimo_sap ? `último mes en SAP ${etiquetaMes(x.ultimo_sap)}` : 'nunca figuró en SAP'].filter(Boolean).join(' · ')],
    ['altas_sap', 'Altas desde SAP sin fecha de ingreso', (x) => x.ceco || ''],
    ['sin_dni', 'Activos sin DNI', (x) => x.yacimiento || ''],
  ].map(([k, t, sub]) => [k, t, sub, revisarSap[k] || []]);
  const total = grupos.reduce((a, g) => a + g[3].length, 0);
  return html`<p class="dt-sub">La Nómina toma de SAP el CECO, la POS y el Nº de personal, suma a quien está en SAP y no en la app, da de baja a quien dejó de figurar y reactiva a quien vuelve${revisarSap.mes ? ` (última nómina: ${mesLargo(revisarSap.mes)})` : ''}. ${total ? 'Queda para revisar:' : 'No queda nada para revisar.'}</p>
    ${grupos.filter((g) => g[3].length).map(([k, t, sub, xs]) => html`<details class="dt-rev-g" open><summary><span>${t}</span><b>${xs.length}</b></summary>
      <ul>${xs.map((x) => html`<li><button type="button" class="linklike" data-nom="${x.id}"><b>${x.nombre}</b></button> <small class="muted">${sub(x)}</small></li>`)}</ul></details>`)}
    <div class="dt-rev-acc"><button type="button" class="btn btn--ghost btn--sm" data-act="sync">Sincronizar con SAP</button></div>`;
}

// ---------------------------------------------------------------- importar (meses nuevos)
async function importar(archivos) {
  const [{ leerXlsx }, { leerNominaMensual }] = await Promise.all([import('../lib/xlsxRead.js'), import('../lib/nominaMensual.js')]);
  const leidos = new Map(); const errores = [];
  for (const f of archivos) {
    try { const r = leerNominaMensual(leerXlsx(await f.arrayBuffer()), f.name); leidos.set(r.mes, r); } catch (e) { errores.push(e.message); }
  }
  if (!leidos.size) { toast(errores[0] || 'No se pudo leer ningún archivo.', 'error'); return; }
  const cargados = new Set((res?.cecos || []).map((c) => c.mes));
  const lista = [...leidos.keys()].sort();
  const reemplaza = lista.filter((m) => cargados.has(m)).length;
  const ok = await confirmDialog(`Se van a cargar ${lista.length} ${lista.length === 1 ? 'mes' : 'meses'} (${etiquetaMes(lista[0])}${lista.length > 1 ? ` a ${etiquetaMes(lista.at(-1))}` : ''}).`
    + `${reemplaza ? ` ${reemplaza} ya ${reemplaza === 1 ? 'estaba cargado y se reemplaza' : 'estaban cargados y se reemplazan'}.` : ''}`
    + ' Después se actualiza la Nómina con SAP: altas, bajas de quien ya no figura y reingresos.'
    + `${errores.length ? ` No se pudieron leer ${errores.length}: ${errores.join(' ')}` : ''}`, { ok: 'Cargar' });
  if (!ok) return;
  let hechos = 0;
  for (const mes of lista) {
    const { filas: fs } = leidos.get(mes);
    toast(`Cargando ${etiquetaMes(mes)} (${hechos + 1} de ${lista.length})…`, 'info', 1500);
    const del = await sb.from('nomina_mensual').delete().eq('mes', mes);
    if (del.error) { toast(del.error.message, 'error'); break; }
    let fallo = null;
    for (let i = 0; i < fs.length && !fallo; i += 500) {
      const { error: e } = await sb.from('nomina_mensual').insert(fs.slice(i, i + 500));
      fallo = e;
    }
    if (fallo) { toast(`${etiquetaMes(mes)}: ${fallo.message}`, 'error'); break; }
    hechos++;
  }
  if (hechos) await sincronizar(false);
  toast(`${hechos} ${hechos === 1 ? 'mes cargado' : 'meses cargados'}.`, hechos === lista.length ? 'ok' : 'error');
  olvidarMeses(); filas = null; res = null; revisarSap = null;
  pedirResumen(true);
}

async function sincronizar(avisar = true) {
  const { data, error: e } = await sb.rpc('sincronizar_nomina_sap');
  if (e) { toast(e, 'error'); return; }
  if (avisar) {
    const d = data || {};
    const partes = [d.ceco && `${d.ceco} CECO`, d.pos && `${d.pos} POS`, d.nro_pers && `${d.nro_pers} Nº de personal`, d.altas && `${d.altas} altas`, d.historial && `${d.historial} personas del historial (bajas)`, d.bajas && `${d.bajas} bajas`, d.reingresos && `${d.reingresos} reingresos`, d.movidos && `${d.movidos} movidos de yacimiento por CECO`, d.yac_completado && `${d.yac_completado} yacimientos completados`].filter(Boolean);
    toast(partes.length ? `Nómina actualizada con SAP: ${partes.join(', ')}.` : 'La Nómina ya coincide con SAP.', 'ok');
  }
  filas = null; res = null; revisarSap = null;
  loadAll({ silent: true }); pedirResumen(true);
}

async function verHistorial(clave, nombre) {
  const root = openDrawer(html`<div id="dt-hist"><p class="muted small">Cargando…</p></div>
    <section class="nv-nom"><h3 class="nv-sub">Capacitaciones</h3><div id="dt-cap" class="muted small">Cargando…</div></section>
    ${state.isStaff ? html`<section class="nv-nom" id="dt-aj"><h3 class="nv-sub">Corregir en la Evolución</h3><div class="muted small">Cargando…</div></section>` : ''}`,
  { title: nombre || 'Historial', sub: 'Historial en la estructura, mes a mes' });
  const pintarHist = async () => {
    try {
      const h = state.isStaff ? await historialDe(clave) : await historialDe(null, { clave });
      const box = root.querySelector('#dt-hist'); if (box) box.innerHTML = String(h);
    } catch (e) { toast(e.message, 'error'); }
  };
  pintarHist();
  import('../components/capacitacionesPersona.js').then(({ llenarCapacitaciones }) => llenarCapacitaciones(root.querySelector('#dt-cap'), state.isStaff ? clave : null, state.isStaff ? {} : { clave }));
  if (state.isStaff) ajustes(root, clave, pintarHist);
}

// RRHH: corregir yacimiento, sector o encuadre desde un mes en adelante (queda aunque se recargue SAP).
const CAMPOS_AJ = [['yacimiento', 'Yacimiento'], ['sector', 'Sector'], ['encuadre', 'Encuadre']];
async function ajustes(root, dni, alCambiar) {
  const box = root.querySelector('#dt-aj'); if (!box) return;
  const { data, error: e } = await sb.from('dotacion_ajustes').select('id, campo, desde, valor, nota, origen').eq('dni', dni).order('desde', { ascending: false });
  if (e) { box.querySelector('div').textContent = e.message; return; }
  const meses = totalesMeses(res || { cecos: [] }).map((t) => t.mes).reverse();
  const valores = (k) => [...new Set((res?.cecos || []).map((c) => c[k]).filter(Boolean))].sort();
  const ORIGEN = { manual: 'Corrección', nomina: 'Cambio en la Nómina', sap: 'Cambio de CECO' };
  box.innerHTML = String(html`<h3 class="nv-sub">Corregir en la Evolución</h3>
    <form class="dt-aj-form">
      <label>Dato<select name="campo">${CAMPOS_AJ.map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></label>
      <label>Valor<input name="valor" list="dt-aj-valores" required></label>
      <label>Desde<select name="desde">${meses.map((m) => html`<option value="${m}">${etiquetaMes(m)}</option>`)}</select></label>
      <label class="dt-aj-nota">Motivo<input name="nota"></label>
      <button type="submit" class="btn btn--primary btn--sm">Aplicar</button>
      <datalist id="dt-aj-valores">${valores('yacimiento').map((v) => html`<option value="${v}"></option>`)}</datalist>
    </form>
    ${data?.length ? html`<ul class="dt-aj-lista">${data.map((a) => html`<li><span><b>${CAMPOS_AJ.find(([k]) => k === a.campo)?.[1]}: ${a.valor}</b> desde ${etiquetaMes(a.desde)}
        <small class="muted">${[ORIGEN[a.origen], a.nota].filter(Boolean).join(' · ')}</small></span>
        <button type="button" class="btn btn--ghost btn--sm" data-quitar-aj="${a.id}">Quitar</button></li>`)}</ul>` : ''}`);
  const form = box.querySelector('form');
  form.campo.addEventListener('change', () => {
    box.querySelector('#dt-aj-valores').innerHTML = valores(form.campo.value).map((v) => `<option value="${esc(v)}"></option>`).join('');
  });
  const listo = () => { olvidarMeses(); filas = null; res = null; pedirResumen(true); ajustes(root, dni, alCambiar); alCambiar(); };
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = form.querySelector('button[type=submit]'); b.disabled = true;
    const { error: e2 } = await sb.rpc('ajustar_dotacion', { p_dni: dni, p_campo: form.campo.value, p_valor: form.valor.value, p_desde: form.desde.value, p_nota: form.nota.value || null });
    b.disabled = false;
    if (e2) { toast(e2, 'error'); return; }
    toast('Corrección aplicada.', 'ok'); loadAll({ silent: true }); listo();
  });
  box.querySelector('.dt-aj-lista')?.addEventListener('click', async (ev) => {
    const q = ev.target.closest('[data-quitar-aj]'); if (!q) return;
    const { error: e3 } = await sb.rpc('quitar_ajuste_dotacion', { p_id: Number(q.dataset.quitarAj) });
    if (e3) { toast(e3, 'error'); return; }
    toast('Corrección quitada.', 'ok'); listo();
  });
}

// ---------------------------------------------------------------- pantalla
export function render(el) {
  vista = el;
  if (!state.canRead) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Iniciá sesión con un usuario habilitado.' })); return; }
  pedirResumen();
  if (!res) { el.innerHTML = String(mascot('loading')); return; }
  const staff = state.isStaff; const full = completo();
  const cargados = totalesMeses(res).map((t) => t.mes);
  const acciones = staff ? html`<label class="btn btn--ghost dt-subir">Subir nómina del mes<input type="file" id="dt-archivos" accept=".xlsx" multiple hidden></label>` : '';
  if (error || !cargados.length) {
    el.innerHTML = String(html`${mHead({ titulo: 'Evolución de la dotación', acciones })}
      <p class="vacio">${error ? 'No se pudo leer la dotación.' : 'Todavía no hay nóminas mensuales cargadas.'}</p>`);
    enlazar(el); return;
  }
  pedirFilas(cargados); pedirRevision();

  const per = periodo(cargados, meses);
  const rf = filtrarRes(res, filtros);
  const tot = totalesMeses(rf);
  const porMesT = new Map(tot.map((t) => [t.mes, t]));
  const vacio = { posiciones: 0, personas: 0, aprobadas: 0, vacantes: 0, pedido: null };
  const m = porMesT.get(per.corte) || { mes: per.corte, ...vacio };
  const b = per.base ? porMesT.get(per.base) || { mes: per.base, ...vacio } : null;
  const req = mapaPedido(res.pedido);
  const mv = full && filas ? movimientosPeriodo(filas, per.meses, req, filtros, movimientos) : null;
  const c = conteos(per, mv);
  const brecha = m.pedido == null ? null : m.personas - m.pedido;
  const vs = b ? `vs ${etiquetaMes(b.mes)}` : '';
  const sel = new Set(per.meses);
  const marca = per.meses.length === 1 ? sel : new Set(); // se resalta solo un mes elegido
  const graf = per.meses.length > 1 ? tot.filter((t) => sel.has(t.mes)) : tot;
  const nFiltros = DIMS_DOT.reduce((a, d) => a + filtros[d].size, 0);
  const chips = DIMS_DOT.flatMap((d) => [...filtros[d]].map((v) => [d, v]));
  const tabs = [['resumen', 'Resumen'], ['graficos', 'Gráficos'], ...(full ? [['movimientos', `Movimientos${mv ? ` · ${mv.length}` : ''}`], ['listado', 'Listado']] : [])];
  if (!tabs.some(([k]) => k === tab)) tab = 'resumen';
  const etiquetaPer = per.meses.length > 1 ? `${etiquetaMes(per.meses[0])} a ${etiquetaMes(per.corte)}` : etiquetaMes(per.corte);
  const presets = [['Último mes', cargados.slice(-1)], ['Últimos 3 meses', cargados.slice(-3)], ['Últimos 6 meses', cargados.slice(-6)], ['Últimos 12 meses', cargados.slice(-12)],
    ...[...new Set(cargados.map((x) => x.slice(0, 4)))].map((a) => [`Año ${a}`, cargados.filter((x) => x.startsWith(a))]), ['Todo', cargados]];
  // movimientos por mes para la tabla de Gráficos (meses del gráfico con mes anterior cargado)
  const mvPorMes = full && filas ? (() => {
    const ms = graf.map((t) => t.mes).filter((x) => filas.has(mesAnterior(x)));
    const out = new Map(ms.map((x) => [x, []]));
    for (const x of movimientosPeriodo(filas, ms, req, filtros, movimientos)) out.get(x.mes).push(x);
    return out;
  })() : full ? new Map() : null;
  const dimBars = (d, titulo) => html`<article class="card"><h2 class="card-title">${titulo} <small class="muted">${etiquetaMes(per.corte)}</small></h2>
    ${bars(opcionesDim(res, per.corte, filtros, d).filter(([, n]) => n), { dim: d, selected: filtros[d], chart: 'dt-' + d, limit: 12, total: m.personas })}</article>`;

  el.innerHTML = String(html`
    ${mHead({ titulo: 'Evolución de la dotación', acciones })}
    <section class="m-barra">
      ${full ? html`<label class="m-buscar">${icono('buscar')}<input type="search" id="dt-buscar" placeholder="Buscar por nombre, CECO, función o POS" value="${buscar}"></label>` : ''}
      <button type="button" class="m-btn-filtros ${filtrosAbiertos ? 'is-on' : ''}" data-act="m-filtros" aria-expanded="${filtrosAbiertos}">${icono('filtro')} Filtros${nFiltros ? html`<b>${nFiltros}</b>` : ''}</button>
      ${multiSelectFilter({ dim: 'mes', label: 'Período', options: [...cargados].reverse().map((x) => [x, totalesMeses(rf).find((t) => t.mes === x)?.personas ?? 0]), selected: meses, allLabel: 'Último mes', presets, open: openMulti === 'mes', labelOf: (x) => etiquetaMes(x) })}
    </section>
    ${chips.length || per.elegido ? html`<div class="m-chips">${per.elegido ? html`<button type="button" class="m-chip" data-multi-preset="mes" data-values="">${etiquetaPer} <span aria-hidden="true">✕</span></button>` : ''}
      ${chips.map(([d, v]) => html`<button type="button" class="m-chip" data-filter="${d}" data-value="${v}">${v} <span aria-hidden="true">✕</span></button>`)}
      <button type="button" class="m-limpiar" data-act="m-limpiar">Limpiar todo</button></div>` : ''}
    <section class="m-panel ${filtrosAbiertos ? 'is-open' : ''}" ${filtrosAbiertos ? '' : raw('hidden')}>
      ${filterGroup({ dim: 'yacimiento', label: 'Yacimiento', options: opcionesDim(res, per.corte, filtros, 'yacimiento'), selected: filtros.yacimiento, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'sector', label: 'Sector', options: opcionesDim(res, per.corte, filtros, 'sector'), selected: filtros.sector, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'encuadre', label: 'Encuadre', options: opcionesDim(res, per.corte, filtros, 'encuadre'), selected: filtros.encuadre, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'gerencia', label: 'Gerencia', options: opcionesDim(res, per.corte, filtros, 'gerencia'), selected: filtros.gerencia, allLabel: 'Todas' })}
    </section>
    ${mKpis([
      { id: 'dt-pos', icono: 'posiciones', label: `Posiciones · ${etiquetaMes(per.corte)}`, valor: m.posiciones, delta: b && m.posiciones - b.posiciones ? { n: m.posiciones - b.posiciones, txt: vs } : null, sub: `${m.aprobadas} aprobadas en la estructura` },
      { id: 'dt-per', icono: 'personas', label: 'Personas en nómina', valor: m.personas, delta: b && m.personas - b.personas ? { n: m.personas - b.personas, txt: vs } : null, sub: b && m.personas === b.personas ? `igual que ${etiquetaMes(b.mes)}` : '', serie: tot.slice(-12).map((t) => [t.mes, t.personas]) },
      { id: 'dt-vac', icono: 'cobertura', label: 'Vacantes', valor: m.vacantes, tono: m.vacantes / Math.max(1, m.posiciones) > 0.1 ? 'aviso' : '', sub: `${Math.round((m.vacantes / Math.max(1, m.posiciones)) * 100)} % de las posiciones` },
      { id: 'dt-ped', icono: 'impacto', label: 'Contra la dotación pedida', valor: brecha == null ? '—' : signo(brecha), tono: brecha != null && brecha < 0 ? 'aviso' : '',
        sub: m.pedido == null ? 'Sin consolidado para este mes' : `Pedido ${fmtN(m.pedido)} · ${brecha >= 0 ? 'cubierto' : `faltan ${fmtN(-brecha)}`}` },
    ])}
    <nav class="m-tabs" aria-label="Vistas de la evolución">
      ${tabs.map(([k, l]) => html`<button type="button" class="m-tab ${tab === k ? 'is-on' : ''}" data-act="m-tab" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`)}
    </nav>
    <div class="m-cuerpo">
    ${tab === 'resumen' ? html`
      <div class="dt-fila">
        <section class="card"><h2 class="card-title">Por división · ${etiquetaMes(per.corte)}</h2>${tablaDivision(porDivision(rf, per.corte), m.pedido != null)}</section>
        <section class="card"><h2 class="card-title">Movimientos · ${etiquetaPer}</h2>
          ${c ? minis(c) : html`<p class="muted small">Con filtros, los movimientos se ven con permiso Dotación.</p>`}
          ${full ? html`<button type="button" class="btn btn--ghost btn--sm" data-act="m-tab" data-tab="movimientos">Ver movimientos</button>` : ''}
        </section>
      </div>
      ${staff ? html`<section class="card"><h2 class="card-title">Nómina de la app y SAP</h2>${revision()}</section>` : ''}` : ''}
    ${tab === 'graficos' ? html`
      <section class="card"><h2 class="card-title">Dotación mes a mes</h2>
        ${grafico(graf, marca)}
        <div class="dt-ley"><span><i class="dt-c-pos"></i>Posiciones</span><span><i class="dt-c-per"></i>Personas</span><span><i class="dt-c-ped"></i>Dotación pedida</span></div>
      </section>
      <section class="grid-2">${dimBars('yacimiento', 'Por yacimiento')}${dimBars('sector', 'Por sector')}</section>
      <section class="grid-2">${dimBars('gerencia', 'Por gerencia')}${dimBars('encuadre', 'Encuadre')}</section>
      <section class="card"><h2 class="card-title">Ingresos, bajas y rotaciones por mes</h2>${tablaMovMeses(graf, mvPorMes)}</section>` : ''}
    ${tab === 'movimientos' && full ? html`<section class="card">${listaMovimientos(mv, per.meses.length > 1)}</section>` : ''}
    ${tab === 'listado' && full ? html`<section class="card m-lista">${listado(per)}</section>` : ''}
    </div>`);
  animateIn(el);
  enlazar(el);
}

function enlazar(el) {
  el.querySelector('#dt-archivos')?.addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importar(fs); });
  const s = el.querySelector('#dt-buscar');
  s?.addEventListener('input', () => { buscar = s.value; const p = s.selectionStart; render(el); const n = el.querySelector('#dt-buscar'); n?.focus(); n?.setSelectionRange(p, p); });
  el.onclick = async (e) => {
    const pr = e.target.closest('[data-multi-preset]');
    if (pr) { meses = new Set(pr.dataset.values ? JSON.parse(pr.dataset.values) : []); guardarFiltros(); openMulti = pr.closest('.fmulti-box') ? 'mes' : null; render(el); return; }
    const sm = e.target.closest('.fmulti-box > summary');
    if (sm) { e.preventDefault(); const box = sm.parentElement; box.open = !box.open; openMulti = box.open ? 'mes' : null; return; }
    if (openMulti && !e.target.closest('.fmulti-box')) { openMulti = null; el.querySelectorAll('.fmulti-box[open]').forEach((d) => { d.open = false; }); }
    const f = e.target.closest('[data-filter]');
    if (f) { toggleFilter(filtros, f.dataset.filter, f.dataset.value); guardarFiltros(); render(el); return; }
    const mes = e.target.closest('[data-mes]')?.dataset.mes;
    if (mes) { meses = new Set([mes]); guardarFiltros(); render(el); return; }
    const act = e.target.closest('[data-act]');
    if (act?.dataset.act === 'm-filtros') { filtrosAbiertos = !filtrosAbiertos; render(el); return; }
    if (act?.dataset.act === 'm-tab') { tab = act.dataset.tab; saveLocal(K + 'tab', tab); render(el); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (act?.dataset.act === 'm-limpiar') { DIMS_DOT.forEach((d) => filtros[d].clear()); meses = new Set(); guardarFiltros(); render(el); return; }
    if (act?.dataset.act === 'sync') { act.disabled = true; await sincronizar(); return; }
    const div = e.target.closest('[data-div]')?.dataset.div;
    if (div) { if (abiertas.has(div)) abiertas.delete(div); else abiertas.add(div); render(el); return; }
    const cap = e.target.closest('[data-cap]')?.dataset.cap;
    if (cap) { soloCap = cap === '1'; render(el); return; }
    const mov = e.target.closest('[data-mov]')?.dataset.mov;
    if (mov) { filtroMov = mov; render(el); return; }
    const nom = e.target.closest('[data-nom]')?.dataset.nom;
    if (nom) { (await import('./nomina.js')).abrirPersona(nom); return; }
    const h = e.target.closest('[data-hist]');
    if (h && h.dataset.hist) verHistorial(h.dataset.hist, h.dataset.nombre);
  };
  el.onchange = (e) => {
    const mo = e.target.closest('[data-multi-opt]');
    if (mo) { if (mo.checked) meses.add(mo.value); else meses.delete(mo.value); guardarFiltros(); openMulti = 'mes'; render(el); }
  };
  el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-div], tr[data-hist]')) { e.preventDefault(); e.target.click(); } };
}
