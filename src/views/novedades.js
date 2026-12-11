// Novedades (RRHH): parte diario de todo el personal, importación de la planilla mensual, estado de carga
// por facilitador, alertas, historial por persona y, con permiso Liquidador, la liquidación estimada.
import { html } from '../lib/html.js';
import { state, set } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { toast, confirmDialog, openDrawer, closeDrawer, loadLocal } from '../components/ui.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis, mTabs } from '../components/moderno.js';
import { grilla, leyenda, abrirDia, diasDelMes, hoyISO } from '../components/parte.js';
import { historialNovHtml } from '../components/historialNov.js';
import { alertaDia, fmtHora } from '../lib/horas.js';
import { totalesMes, liquidar, catMayorFuncion, NETO } from '../lib/liquidacion.js';
import { periodos, cargarPeriodo, grabarPlanilla, historialPersona, parametrosLiq, nombreMesMay, mesAnterior, mesSiguiente, limpiarCache } from '../lib/novedadesDatos.js';
import { downloadXlsx } from '../lib/xlsx.js';

let lista = null; let periodo = null; let datos = null; let cargando = false; let error = null;
let filtro = { q: '', cuadrilla: '', facilitador: '', quincena: 0, limite: 60 };
let histSel = null; let histDatos = null;
let facs = [];
let movs = null; // movimientos de personal informados por los facilitadores
let liq = { params: undefined, anterior: undefined, abierta: null, q: '' };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

async function cargar(el, { forzar = false } = {}) {
  cargando = true; error = null;
  try {
    lista = await periodos();
    facs = (await sb.from('facilitadores').select('email,nombre')).data || [];
    if (!periodo || !lista.some((x) => x.periodo === periodo)) periodo = lista[0]?.periodo || null;
    datos = periodo ? await cargarPeriodo(periodo, { forzar }) : null;
    liq.params = undefined; liq.anterior = undefined;
  } catch (e) { console.error(e); error = e.message; }
  cargando = false;
  render(vista || el);
}

let vista = null; // contenedor actual (la pantalla puede redibujarse mientras carga)
export function render(el) {
  vista = el;
  if (!state.isStaff) { el.innerHTML = String(mascot('empty', { title: 'Solo RRHH' })); return; }
  if (error) { el.innerHTML = String(mascot('error', { text: error })); return; }
  if (!lista || (periodo && datos?.periodo !== periodo)) { if (!cargando) cargar(el); el.innerHTML = String(mascot('loading')); return; }
  const per = lista.find((x) => x.periodo === periodo);
  const cerrado = per?.estado === 'cerrado';
  const nMov = state.movPendientes || 0;
  const tabs = [['estado', 'Estado de carga'], ['grilla', 'Grilla del mes'], ['alertas', 'Alertas'], ['movimientos', nMov ? `Movimientos (${nMov})` : 'Movimientos'], ['historial', 'Historial por persona'], ...(state.isLiquidador ? [['liquidacion', 'Liquidación']] : [])];
  let tab = loadLocal('reclutapp.tab.novedades', 'estado'); if (!tabs.some(([k]) => k === tab)) tab = 'estado';
  const pers = datos?.personal || [];
  const alertas = pers.flatMap((p) => p.dias.filter((d) => alertaDia(d)).map((d) => ({ p, d, al: alertaDia(d) })));
  const sinNomina = pers.filter((p) => !p.nomina_id).length;
  const conDias = pers.filter((p) => p.dias.some((d) => d.codigo || d.ing != null)).length;
  const sig = lista.length ? mesSiguiente(lista[0].periodo) : hoyISO().slice(0, 8) + '01';
  el.innerHTML = String(html`${mHead({ titulo: 'Novedades', sub: per ? `${nombreMesMay(periodo)} · ${cerrado ? 'cerrado' : 'abierto'}${per.archivo ? ` · planilla ${per.archivo}` : ''}` : 'Sin meses cargados',
    acciones: html`${lista.length ? html`<label class="nv-sel"><span>Mes</span><select id="nv-mes">${lista.map((x) => html`<option value="${x.periodo}" ${x.periodo === periodo ? 'selected' : ''}>${nombreMesMay(x.periodo)}${x.estado === 'cerrado' ? ' · cerrado' : ''}</option>`)}</select></label>` : ''}
      <button class="btn btn--ghost" id="nv-importar">Importar planilla</button>
      <button class="btn btn--ghost" id="nv-abrir" data-per="${sig}">Abrir ${nombreMesMay(sig)}</button>
      ${per ? html`<button class="btn ${cerrado ? 'btn--ghost' : 'btn--primary'}" id="nv-cerrar">${cerrado ? 'Reabrir mes' : 'Cerrar mes'}</button>` : ''}` })}
    ${!per ? html`${mascot('empty', { title: 'Sin novedades', text: 'Importá la planilla de novedades de un mes para empezar.' })}${nMov ? vistaMovimientos(el) : ''}` : html`
    ${tab === 'liquidacion' || tab === 'movimientos' ? '' : mKpis([{ icono: 'personas', label: 'Personal en el parte', valor: pers.length, sub: `${new Set(pers.map((p) => p.cuadrilla).filter(Boolean)).size} cuadrillas · ${new Set(pers.map((p) => p.facilitador).filter(Boolean)).size} facilitadores` },
      { icono: 'reloj', label: 'Con días cargados', valor: pers.length ? Math.round(conDias / pers.length * 100) : 0, sufijo: ' %', barra: pers.length ? conDias / pers.length * 100 : 0, sub: `${conDias} personas` },
      { icono: 'revisar', label: 'Alertas', valor: alertas.length, sub: 'código y horario', tono: alertas.length ? 'alerta' : '' },
      { icono: 'nomina', label: 'Sin cruce con Nómina', valor: sinNomina, sub: 'por Nº de personal o DNI', tono: sinNomina ? 'aviso' : '' }])}
    ${mTabs('novedades', tabs, tab)}
    ${{ estado: () => vistaEstado(pers), grilla: () => vistaGrilla(pers, cerrado), alertas: () => vistaAlertas(alertas), movimientos: () => vistaMovimientos(el), historial: () => vistaHistorial(pers), liquidacion: () => vistaLiquidacion(el, pers) }[tab]()}`}`);
  enlazar(el, pers, cerrado);
}

// ---------- movimientos informados por los facilitadores ----------
const dmy = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
function vistaMovimientos(el) {
  if (!movs) {
    sb.from('nov_movimientos').select('*').order('created_at', { ascending: false }).limit(300).then(({ data, error: er }) => {
      if (er) { toast(er.message, 'error'); movs = []; } else movs = data || [];
      render(vista || el);
    });
    return mascot('loading', { compact: true, size: 90 });
  }
  const pend = movs.filter((m) => m.avisar && !m.visto_at);
  const lugar = (m, k) => [m[k + 'yacimiento'], m[k + 'sector'], m[k + 'cuadrilla'], m[k + 'diagrama']].filter(Boolean).join(' › ') || '—';
  return html`<section class="card"><div class="nv-cardh"><h2 class="card-title">Movimientos de personal <small class="muted">· ${pend.length ? `${pend.length} sin ver` : 'todo visto'}</small></h2>
    ${pend.length > 1 ? html`<button class="btn btn--sm btn--ghost" id="nv-mov-todos">Marcar todos como vistos</button>` : ''}</div>
    ${movs.length ? html`<div class="table-wrap"><table class="tbl nv-movs"><thead><tr><th>Desde</th><th>Persona</th><th>De</th><th>A</th><th>Motivo</th><th>Informó</th><th></th></tr></thead>
      <tbody>${movs.map((m) => html`<tr class="${m.avisar && !m.visto_at ? 'is-pend' : ''}"><td>${dmy(m.desde)}</td><td><b>${m.nombre || '—'}</b>${m.avisar ? html`<small>Cambio de sector o yacimiento</small>` : ''}</td>
        <td>${lugar(m, 'de_')}</td><td>${lugar(m, 'a_')}</td><td>${m.motivo}</td><td>${m.autor_nombre || m.autor_email || ''}<small>${dmy(m.created_at)}</small></td>
        <td>${m.avisar && !m.visto_at ? html`<button class="btn btn--sm btn--primary" data-mov-visto="${m.id}">Marcar como visto</button>` : m.visto_at ? html`<small>Visto ${dmy(m.visto_at)}</small>` : ''}</td></tr>`)}</tbody></table></div>`
      : html`<p class="muted small vacio">Todavía no hay movimientos.</p>`}</section>`;
}
async function marcarVistos(ids) {
  for (const id of ids) { const { error: er } = await sb.rpc('movimiento_visto', { p_id: id }); if (er) { toast(er.message, 'error'); break; } }
  movs = null;
  const { count } = await sb.from('nov_movimientos').select('id', { count: 'exact', head: true }).eq('avisar', true).is('visto_at', null);
  set({ movPendientes: count || 0 }); // redibuja la pantalla y la campanita
}

// ---------- estado de carga ----------
function vistaEstado(pers) {
  const grupos = new Map();
  for (const p of pers) { const k = p.facilitador || 'Sin facilitador'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); }
  const dias = diasDelMes(periodo);
  const hasta = hoyISO() < periodo ? 0 : Math.min(dias.length, hoyISO().startsWith(periodo.slice(0, 7)) ? Number(hoyISO().slice(8, 10)) : dias.length);
  const envios = datos.envios || [];
  const filas = [...grupos.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([fac, ps]) => {
    const esperado = ps.length * hasta;
    const cargados = ps.reduce((a, p) => a + p.dias.filter((d) => d.codigo && Number(d.fecha.slice(8, 10)) <= hasta).length, 0);
    const al = ps.reduce((a, p) => a + p.dias.filter((d) => alertaDia(d)).length, 0);
    const env = envios.filter((e) => { const n = facs.find((x) => x.email === e.email)?.nombre; return n ? norm(n) === norm(fac) : norm(fac).includes(norm(e.email.split('@')[0]).replace(/[._]/g, ' ')); });
    const ult = ps.flatMap((p) => p.dias.map((d) => d.updated_at)).filter(Boolean).sort().at(-1);
    return { fac, ps, cuads: [...new Set(ps.map((p) => p.cuadrilla).filter(Boolean))], pct: esperado ? Math.round(cargados / esperado * 100) : 0, al, env, ult };
  });
  const fmtFH = (s) => (s ? new Date(s).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  return html`<section class="card"><h2 class="card-title">Carga por facilitador · ${nombreMesMay(periodo)}</h2><div class="table-wrap"><table class="tbl"><thead><tr><th>Facilitador</th><th>Cuadrillas</th><th class="num">Personas</th><th>Días cargados</th><th>Quincenas enviadas</th><th class="num">Alertas</th><th>Último cambio</th></tr></thead><tbody>
    ${filas.map((f) => html`<tr><td><b>${f.fac}</b></td><td>${f.cuads.join(' · ')}</td><td class="num">${f.ps.length}</td>
      <td><span class="nv-prog"><span style="width:${f.pct}%"></span></span> ${f.pct} %</td>
      <td>${f.env.length ? f.env.map((e) => html`<span class="tag tag--match">${e.quincena}.ª · ${fmtFH(e.enviado_at)}</span> `) : html`<span class="muted">—</span>`}</td>
      <td class="num">${f.al ? html`<b class="nv-rojo">${f.al}</b>` : '0'}</td><td>${fmtFH(f.ult)}</td></tr>`)}
    </tbody></table></div></section>
    ${pers.some((p) => !p.nomina_id) ? html`<section class="card"><h2 class="card-title">Sin cruce con la Nómina</h2><div class="table-wrap"><table class="tbl tbl--compact"><thead><tr><th>Nº personal</th><th>Apellido y nombre</th><th>Cuadrilla</th><th>Facilitador</th></tr></thead><tbody>
      ${pers.filter((p) => !p.nomina_id).map((p) => html`<tr><td class="mono">${p.nro_pers}</td><td>${p.nombre}</td><td>${p.cuadrilla || ''}</td><td>${p.facilitador || ''}</td></tr>`)}</tbody></table></div></section>` : ''}`;
}

// ---------- grilla ----------
const filtrar = (pers) => pers.filter((p) => (!filtro.cuadrilla || p.cuadrilla === filtro.cuadrilla) && (!filtro.facilitador || p.facilitador === filtro.facilitador) && (!filtro.q || norm(`${p.nombre} ${p.nro_pers}`).includes(norm(filtro.q))));
function barraFiltros(pers, { quincena = false } = {}) {
  const cuads = [...new Set(pers.map((p) => p.cuadrilla).filter(Boolean))].sort();
  const facs = [...new Set(pers.map((p) => p.facilitador).filter(Boolean))].sort();
  return html`<section class="m-barra"><label class="m-buscar"><input type="search" id="nv-q" placeholder="Buscar persona o Nº de personal" value="${filtro.q}"></label>
    <label class="nv-sel"><span>Facilitador</span><select id="nv-fac"><option value="">Todos</option>${facs.map((c) => html`<option ${c === filtro.facilitador ? 'selected' : ''}>${c}</option>`)}</select></label>
    <label class="nv-sel"><span>Cuadrilla</span><select id="nv-cua"><option value="">Todas</option>${cuads.map((c) => html`<option ${c === filtro.cuadrilla ? 'selected' : ''}>${c}</option>`)}</select></label>
    ${quincena ? html`<label class="nv-sel"><span>Ver</span><select id="nv-qui"><option value="0" ${filtro.quincena === 0 ? 'selected' : ''}>Todo el mes</option><option value="1" ${filtro.quincena === 1 ? 'selected' : ''}>1.ª quincena</option><option value="2" ${filtro.quincena === 2 ? 'selected' : ''}>2.ª quincena</option></select></label>` : ''}</section>`;
}
function vistaGrilla(pers, cerrado) {
  const ps = filtrar(pers);
  const q = filtro.quincena;
  return html`${barraFiltros(pers, { quincena: true })}<section class="card"><div class="nv-cardh"><h2 class="card-title">${nombreMesMay(periodo)} · ${ps.length} personas</h2>${leyenda()}</div>
    ${grilla(ps.slice(0, filtro.limite), periodo, { edit: !cerrado, desde: q === 2 ? 16 : 1, hasta: q === 1 ? 15 : 31 })}
    ${ps.length > filtro.limite ? html`<div class="form-actions"><span class="muted small">Mostrando ${filtro.limite} de ${ps.length}</span><button class="btn btn--sm btn--ghost" id="nv-mas">Mostrar más</button></div>` : ''}</section>`;
}

// ---------- alertas ----------
function vistaAlertas(alertas) {
  const ps = new Set(filtrar(alertas.map((a) => a.p)));
  const vis = alertas.filter((a) => ps.has(a.p));
  const pers = [...new Set(alertas.map((a) => a.p))];
  return html`${barraFiltros(pers)}<section class="card"><h2 class="card-title">Alertas de carga · ${vis.length}</h2>
    ${vis.length ? html`<div class="table-wrap"><table class="tbl"><thead><tr><th>Persona</th><th>Día</th><th>Código</th><th>Horario</th><th>Alerta</th><th>Facilitador</th></tr></thead><tbody>
      ${vis.slice(0, 400).map(({ p, d, al }) => html`<tr data-nv-dia="${p.id}|${d.fecha}" class="nv-click"><td><b>${p.nombre}</b><small class="muted block">${p.cuadrilla || ''}</small></td><td>${d.fecha.slice(8, 10)}/${d.fecha.slice(5, 7)}</td><td>${d.codigo || '—'}</td>
        <td>${d.ing != null ? `${fmtHora(Number(d.ing))} a ${fmtHora(Number(d.egr))}` : ''}</td><td>${al}</td><td>${p.facilitador || ''}</td></tr>`)}</tbody></table></div>` : html`<p class="muted vacio">Sin alertas.</p>`}</section>`;
}

// ---------- historial por persona ----------
function vistaHistorial(pers) {
  const q = norm(filtro.q);
  const opciones = q ? pers.filter((p) => norm(`${p.nombre} ${p.nro_pers}`).includes(q)).slice(0, 12) : [];
  const sel = histSel && pers.find((p) => p.id === histSel);
  return html`<section class="m-barra"><label class="m-buscar"><input type="search" id="nv-q" placeholder="Buscar persona o Nº de personal" value="${filtro.q}"></label></section>
    ${opciones.length ? html`<div class="nv-opc">${opciones.map((p) => html`<button type="button" class="nv-code ${p.id === histSel ? 'is-on' : ''}" data-hist="${p.id}">${p.nombre} · ${p.nro_pers}</button>`)}</div>` : ''}
    ${sel ? html`<section class="card"><h2 class="card-title">${sel.nombre} · Nº ${sel.nro_pers}${sel.cuadrilla ? ` · ${sel.cuadrilla}` : ''}${sel.nomina_id ? '' : ' · sin cruce con Nómina'}</h2>
      ${histDatos?.id === sel.id ? historialNovHtml(histDatos.d) : mascot('loading', { compact: true, size: 80 })}</section>` : html`<p class="muted">Buscá una persona para ver su historial de todos los meses cargados.</p>`}`;
}

// ---------- liquidación (permiso Liquidador) ----------
const $$ = (n) => '$ ' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const mill = (n) => '$ ' + (n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M';
function calcularLiq(pers, params, per, hist) {
  const nom = new Map(state.nomina.map((n) => [n.id, n]));
  return pers.map((p) => {
    const n = nom.get(p.nomina_id);
    const mf = hist.find((h) => h.tipo === 'mayor_funcion' && (h.nro_pers === p.nro_pers || (p.nomina_id && h.nomina_id === p.nomina_id)));
    const tot = totalesMes(p.dias);
    const l = liquidar({ categoria: n?.categoria, desde: n?.f_reconocida || n?.fecha_ingreso, turno: p.turno, diagrama: p.diagrama, periodo: per, mayorFuncionCat: catMayorFuncion(mf?.detalle) }, tot, params);
    return { p, n, tot, l };
  });
}
function vistaLiquidacion(el, pers) {
  if (liq.params === undefined) {
    parametrosLiq(periodo).then(async (pr) => {
      liq.params = pr;
      const ant = mesAnterior(periodo);
      liq.anterior = lista.some((x) => x.periodo === ant) ? await cargarPeriodo(ant).catch(() => null) : null;
      render(vista);
    }).catch((e) => { liq.params = null; toast(e.message, 'error'); render(vista); });
    return mascot('loading', { compact: true });
  }
  if (!liq.params) return mascot('empty', { title: 'Sin parámetros', text: 'No hay básicos ni adicionales cargados para liquidar.' });
  const L = calcularLiq(pers, liq.params, periodo, datos.historial);
  const prev = liq.anterior ? new Map(calcularLiq(liq.anterior.personal, liq.params, liq.anterior.periodo, liq.anterior.historial).filter((x) => !x.l.sin).map((x) => [x.p.nro_pers, x.l.bruto])) : new Map();
  const ok = L.filter((x) => !x.l.sin);
  const masa = ok.reduce((a, x) => a + x.l.bruto, 0);
  const vis = L.filter((x) => (!filtro.cuadrilla || x.p.cuadrilla === filtro.cuadrilla) && (!filtro.facilitador || x.p.facilitador === filtro.facilitador) && (!filtro.q || norm(`${x.p.nombre} ${x.p.nro_pers}`).includes(norm(filtro.q))));
  const revisar = L.filter((x) => x.l.sin || x.l.obs?.length).length;
  liq.ultimo = { L, prev };
  return html`${mKpis([{ icono: 'nomina', label: 'Masa bruta estimada', valor: mill(masa), sub: `${ok.length} personas · ${nombreMesMay(periodo)}` },
      { icono: 'nomina', label: 'Neto estimado', valor: mill(masa * NETO), sub: `${Math.round(NETO * 100)} % del bruto` },
      { icono: 'reloj', label: 'Horas extra y nocturnas', valor: mill(ok.reduce((a, x) => a + x.l.extras, 0)), sub: 'según el parte' },
      { icono: 'revisar', label: 'Para revisar', valor: revisar, sub: 'sin categoría, ingresos, ausencias', tono: revisar ? 'aviso' : '' }])}
    ${barraFiltros(pers)}
    <section class="card"><div class="nv-cardh"><h2 class="card-title">Liquidación estimada · ${nombreMesMay(periodo)}</h2><div class="nv-acc"><span class="muted small">Parámetros vigentes desde ${liq.params.vigencia.split('-').reverse().join('/')}</span><button class="btn btn--sm btn--ghost" id="liq-excel">Exportar a Excel</button></div></div>
    <div class="table-wrap"><table class="tbl nv-liq"><thead><tr><th>Persona</th><th>Cuadrilla</th><th>Cat.</th><th>Turno</th><th class="num">Remunerativo</th><th class="num">No rem.</th><th class="num">Bruto</th><th class="num">Neto est.</th><th class="num">vs. ${liq.anterior ? nombreMesMay(liq.anterior.periodo).split(' ')[0].toLowerCase() : 'mes ant.'}</th><th>Estado</th></tr></thead><tbody>
      ${vis.slice(0, filtro.limite).map(({ p, l }) => {
        const pv = prev.get(p.nro_pers);
        const dif = pv && !l.sin ? Math.round((l.bruto - pv) / pv * 100) : null;
        const abierta = liq.abierta === p.id;
        return html`<tr class="nv-click ${abierta ? 'nv-abierta' : ''}" data-liq="${p.id}"><td><b>${p.nombre}</b><small class="muted block">Nº ${p.nro_pers}</small></td><td>${p.cuadrilla || ''}</td>
          ${l.sin ? html`<td colspan="6" class="muted">${l.sin}</td><td><span class="tag tag--late">Revisar</span></td>` : html`<td>${l.cat}</td><td>${l.turnoTxt}</td><td class="num">${$$(l.rem)}</td><td class="num">${$$(l.nr)}</td><td class="num"><b>${$$(l.bruto)}</b></td><td class="num">${$$(l.neto)}</td>
          <td class="num">${dif == null ? '' : `${dif > 0 ? '+' : dif < 0 ? '−' : ''}${Math.abs(dif)} %`}</td><td>${l.obs.length ? html`<span class="tag tag--late" title="${l.obs.join(' · ')}">Revisar</span>` : html`<span class="tag tag--match">OK</span>`}</td>`}</tr>
          ${abierta && !l.sin ? html`<tr class="nv-det"><td colspan="10">${detalleLiq(l)}</td></tr>` : ''}`;
      })}</tbody></table></div>
    ${vis.length > filtro.limite ? html`<div class="form-actions"><span class="muted small">Mostrando ${filtro.limite} de ${vis.length}</span><button class="btn btn--sm btn--ghost" id="nv-mas">Mostrar más</button></div>` : ''}</section>`;
}
function detalleLiq(l) {
  const tabla = (items, tit, total, totTxt) => html`<table class="tbl tbl--compact"><thead><tr><th>Cód.</th><th>${tit}</th><th class="num">Cant.</th><th class="num">Importe</th></tr></thead><tbody>
    ${items.map((x) => html`<tr><td>${x.cod}</td><td>${x.txt}</td><td class="num">${x.cant === '' ? '' : String(x.cant).replace('.', ',')}</td><td class="num">${$$(x.importe)}</td></tr>`)}<tr class="nv-tot" data-ord-fijo><td></td><td>${totTxt}</td><td></td><td class="num">${$$(total)}</td></tr></tbody></table>`;
  return html`<div class="nv-det-g">${tabla(l.items.filter((x) => !x.nr), 'Remunerativo', l.rem, 'Total remunerativo')}
    <div>${tabla(l.items.filter((x) => x.nr), 'No remunerativo', l.nr, 'Total no remunerativo')}
    <table class="tbl tbl--compact"><tbody><tr class="nv-tot"><td>Bruto</td><td class="num">${$$(l.bruto)}</td></tr><tr><td>Neto estimado</td><td class="num">${$$(l.neto)}</td></tr></tbody></table>
    ${l.obs.length ? html`<ul class="nv-obs">${l.obs.map((o) => html`<li>${o}</li>`)}</ul>` : ''}</div></div>`;
}
function exportarLiq() {
  const { L, prev } = liq.ultimo || {};
  if (!L) return;
  const cols = (...h) => h.map((header) => ({ header }));
  downloadXlsx(`Liquidacion_estimada_${periodo.slice(0, 7)}.xlsx`, [
    { name: 'Resumen', title: `Liquidación estimada · ${nombreMesMay(periodo)}`, note: `Parámetros vigentes desde ${liq.params.vigencia}. Estimación: no incluye SAC, vacaciones ni retenciones reales.`,
      columns: cols('Nº personal', 'Apellido y nombre', 'Cuadrilla', 'Facilitador', 'Categoría', 'Turno', 'Días trabajados', 'Hs 50 %', 'Hs 100 %', 'Hs noc.', 'Remunerativo', 'No remunerativo', 'Bruto', 'Neto estimado', 'Bruto mes anterior', 'Observaciones'),
      rows: L.map(({ p, l, tot }) => [p.nro_pers, p.nombre, p.cuadrilla || '', p.facilitador || '', l.cat || '', l.turnoTxt || '', tot.trabajados, tot.h50, tot.h100, tot.noc + tot.noc50 + tot.noc100,
        l.rem ?? '', l.nr ?? '', l.bruto ?? '', l.neto ?? '', prev.get(p.nro_pers) ?? '', l.sin || (l.obs || []).join(' · ')]) },
    { name: 'Conceptos', columns: cols('Nº personal', 'Apellido y nombre', 'Código', 'Concepto', 'Tipo', 'Cantidad', 'Importe'),
      rows: L.filter((x) => !x.l.sin).flatMap(({ p, l }) => l.items.map((x) => [p.nro_pers, p.nombre, x.cod, x.txt, x.nr ? 'No remunerativo' : 'Remunerativo', x.cant === '' ? '' : x.cant, x.importe])) },
  ]);
}

// ---------- importación ----------
function abrirImportar(el) {
  const root = openDrawer(html`<form class="form-grid" id="nv-imp">
    <label class="field field--wide"><span>Planilla de novedades (.xlsx) *</span><input type="file" name="archivo" accept=".xlsx" required></label>
    <label class="field"><span>Año *</span><input type="number" name="anio" min="2020" max="2100" value="${new Date().getFullYear()}" required></label>
    <label class="check field--wide"><input type="checkbox" name="completar" checked> Completar el Nº de personal en la Nómina cuando se cruza por DNI y falta</label>
    <div class="field--wide" id="nv-imp-res"></div>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button class="btn btn--primary" type="submit" id="nv-imp-ok">Leer planilla</button></div></form>`, { title: 'Importar planilla de novedades', wide: true });
  const f = root.querySelector('#nv-imp');
  const res = root.querySelector('#nv-imp-res');
  let leida = null;
  f.archivo.addEventListener('change', () => { leida = null; res.innerHTML = ''; f.querySelector('#nv-imp-ok').textContent = 'Leer planilla'; });
  f.anio.addEventListener('change', () => { leida = null; f.querySelector('#nv-imp-ok').textContent = 'Leer planilla'; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = f.querySelector('#nv-imp-ok'); btn.disabled = true;
    try {
      if (!leida) {
        const [{ leerXlsx }, { leerNovedades, vincularNomina }] = await Promise.all([import('../lib/xlsxRead.js'), import('../lib/novedadesImport.js')]);
        const hojas = leerXlsx(await f.archivo.files[0].arrayBuffer());
        leida = leerNovedades(hojas, { anio: Number(f.anio.value) });
        const copia = leida.personal.map((p) => ({ ...p }));
        const c = vincularNomina(copia, state.nomina);
        const existe = lista.find((x) => x.periodo === leida.periodo);
        const tipos = leida.historial.reduce((a, h) => { a[h.tipo] = (a[h.tipo] || 0) + 1; return a; }, {});
        res.innerHTML = String(html`<div class="nv-imp-res"><p><b>${nombreMesMay(leida.periodo)}</b> · ${leida.personal.length} personas · ${leida.personal.reduce((a, p) => a + p.dias.length, 0)} días · ${leida.conDatos} con datos</p>
          ${leida.conDatos ? '' : html`<p class="nv-rojo">La hoja UNIFICADO no tiene códigos ni horarios cargados.</p>`}
          <p>Cruce con la Nómina: ${c.porNro} por Nº de personal · ${c.porDni} por DNI${c.completarNro.length ? ` (${c.completarNro.length} sin Nº en la Nómina)` : ''} · <b>${c.sinCruce.length} sin cruce</b></p>
          <p>Historial: ${Object.entries(tipos).map(([k, v]) => `${k.replace('_', ' ')} ${v}`).join(' · ') || 'sin registros'}</p>
          ${existe ? html`<p class="note">${nombreMesMay(leida.periodo)} ya está cargado: se reemplazan los días del personal que viene en la planilla.</p>` : ''}</div>`);
        btn.textContent = `Importar ${nombreMesMay(leida.periodo)}`;
      } else {
        const r = await grabarPlanilla(leida, { archivo: f.archivo.files[0].name, nomina: state.nomina, completarNro: f.completar.checked, progreso: (t) => { btn.textContent = t; } });
        toast(`Importado: ${r.personas} personas, ${r.dias} días, ${r.historial} registros de historial${r.completados ? `, ${r.completados} Nº de personal completados en la Nómina` : ''}`, 'ok', 8000);
        periodo = leida.periodo; closeDrawer(); limpiarCache(); lista = null; render(vista);
      }
    } catch (err) { console.error(err); toast(err.message, 'error', 8000); leida = null; btn.textContent = 'Leer planilla'; }
    btn.disabled = false;
  });
}

function enlazar(el, pers, cerrado) {
  const redibujar = () => render(vista);
  el.querySelector('#nv-mes')?.addEventListener('change', (e) => { periodo = e.target.value; datos = null; histSel = null; filtro.limite = 60; render(vista); });
  el.querySelector('#nv-importar')?.addEventListener('click', () => abrirImportar(el));
  el.querySelectorAll('[data-mov-visto]').forEach((b) => b.addEventListener('click', () => { b.disabled = true; marcarVistos([b.dataset.movVisto]); }));
  el.querySelector('#nv-mov-todos')?.addEventListener('click', (e) => { e.currentTarget.disabled = true; marcarVistos(movs.filter((m) => m.avisar && !m.visto_at).map((m) => m.id)); });
  el.querySelector('#nv-abrir')?.addEventListener('click', async (e) => {
    const p = e.currentTarget.dataset.per;
    if (!(await confirmDialog(`¿Abrir ${nombreMesMay(p)}? Se copia el personal activo del último mes con su cuadrilla y diagrama, para que los facilitadores carguen el parte.`, { ok: 'Abrir mes' }))) return;
    const { data, error: er } = await sb.rpc('abrir_periodo', { p_periodo: p });
    if (er) { toast(er.message, 'error'); return; }
    toast(`${nombreMesMay(p)} abierto · ${data} personas`, 'ok'); periodo = p; lista = null; render(vista);
  });
  el.querySelector('#nv-cerrar')?.addEventListener('click', async () => {
    if (!(await confirmDialog(cerrado ? `¿Reabrir ${nombreMesMay(periodo)}? Los facilitadores vuelven a poder editar.` : `¿Cerrar ${nombreMesMay(periodo)}? Nadie más puede editar el parte de este mes.`, { ok: cerrado ? 'Reabrir' : 'Cerrar mes' }))) return;
    const { error: er } = await sb.from('nov_periodos').update(cerrado ? { estado: 'abierto', cerrado_at: null, cerrado_por: null } : { estado: 'cerrado', cerrado_at: new Date().toISOString(), cerrado_por: state.session.user.id }).eq('periodo', periodo);
    if (er) { toast(er.message, 'error'); return; }
    toast(cerrado ? 'Mes reabierto' : 'Mes cerrado', 'ok'); lista = null; render(vista);
  });
  el.querySelector('#nv-q')?.addEventListener('input', (e) => { filtro.q = e.target.value; filtro.limite = 60; const pos = e.target.selectionStart; redibujar(); const i = el.querySelector('#nv-q'); i?.focus(); i?.setSelectionRange(pos, pos); });
  el.querySelector('#nv-cua')?.addEventListener('change', (e) => { filtro.cuadrilla = e.target.value; redibujar(); });
  el.querySelector('#nv-fac')?.addEventListener('change', (e) => { filtro.facilitador = e.target.value; redibujar(); });
  el.querySelector('#nv-qui')?.addEventListener('change', (e) => { filtro.quincena = Number(e.target.value); redibujar(); });
  el.querySelector('#nv-mas')?.addEventListener('click', () => { filtro.limite += 100; redibujar(); });
  el.querySelector('#liq-excel')?.addEventListener('click', exportarLiq);
  el.querySelectorAll('[data-liq]').forEach((tr) => tr.addEventListener('click', () => { liq.abierta = liq.abierta === tr.dataset.liq ? null : tr.dataset.liq; redibujar(); }));
  el.querySelectorAll('[data-hist]').forEach((b) => b.addEventListener('click', async () => {
    histSel = b.dataset.hist; histDatos = null; redibujar();
    const p = pers.find((x) => x.id === histSel);
    try { histDatos = { id: p.id, d: await historialPersona({ nominaId: p.nomina_id, nroPers: p.nro_pers }) }; } catch (e) { toast(e.message, 'error'); }
    redibujar();
  }));
  el.querySelectorAll('[data-nv-dia]').forEach((b) => b.addEventListener('click', () => {
    const [id, fecha] = b.dataset.nvDia.split('|');
    const p = pers.find((x) => x.id === id);
    abrirDia(p, fecha, p.dias.find((x) => x.fecha === fecha) || {}, { soloLectura: cerrado, onGuardado: (d) => {
      const i = p.dias.findIndex((x) => x.fecha === fecha); if (i >= 0) p.dias[i] = { ...p.dias[i], ...d }; else p.dias.push(d); redibujar();
    } });
  }));
}
