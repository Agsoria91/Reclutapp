// Evolución de la dotación: nómina mensual de SAP (posiciones, personas, vacantes,
// movimientos) contra la dotación pedida del consolidado. RRHH ve los nombres,
// importa las nóminas y revisa la Nómina de la app; Dirección ve solo totales.
import './dotacion.css';
import { html, raw, esc } from '../lib/html.js';
import { state, set } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis } from '../components/moderno.js';
import { toast, confirmDialog, openDrawer, loadLocal, saveLocal } from '../components/ui.js';
import { movimientos } from '../lib/nominaMensual.js';
import { totalesMeses, porDivision, revisarContraNomina, mapaPedido, etiquetaMes, mesLargo, mesAnterior, COMPARTIDO, SIN_DIVISION } from '../lib/dotacion.js';
import { historialDe, olvidarMeses } from '../components/historialDotacion.js';

const CLAVE = 'reclutapp.dotacion.mes';
let res = null; let pidiendo = false; let error = null;
let mesSel = loadLocal(CLAVE, null);
const filasMes = new Map(); // mes -> filas (solo RRHH, con nombres)
const pidiendoMes = new Set();
const abiertas = new Set(); // divisiones desplegadas
let filtroMov = 'todos';
let vista = null;

const redibujar = () => { if (vista?.isConnected) render(vista); };

function pedirResumen(forzar = false) {
  if ((res && !forzar) || pidiendo) return;
  pidiendo = true;
  sb.rpc('dotacion_resumen').then(({ data, error: e }) => {
    pidiendo = false; error = e || null; res = data || { cecos: [], pedido: [], movimientos: [] };
    redibujar();
  });
}

function pedirMes(mes) {
  if (!mes || filasMes.has(mes) || pidiendoMes.has(mes)) return;
  pidiendoMes.add(mes);
  (async () => {
    const out = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error: e } = await sb.from('nomina_mensual').select('mes, posicion, funcion, ceco, operacion, ocupada, dni, nombre').eq('mes', mes).order('id').range(desde, desde + 999);
      if (e) { console.warn('nomina_mensual', e); break; }
      out.push(...data);
      if (data.length < 1000) break;
    }
    filasMes.set(mes, out); pidiendoMes.delete(mes); redibujar();
  })();
}

// ---------------------------------------------------------------- gráfico
function grafico(meses, sel) {
  const W = 720; const H = 250; const L = 40; const R = 10; const T = 14; const B = 26;
  const valores = meses.flatMap((m) => [m.posiciones, m.personas, m.pedido ?? m.personas]);
  const paso = 50;
  const min = Math.floor((Math.min(...valores) * 0.92) / paso) * paso;
  const max = Math.ceil((Math.max(...valores) * 1.04) / paso) * paso;
  const n = meses.length;
  const x = (i) => (n === 1 ? (L + W - R) / 2 : L + ((W - L - R) * i) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - min) / Math.max(1, max - min));
  const linea = (k) => meses.map((m, i) => (m[k] == null ? null : `${x(i).toFixed(1)} ${y(m[k]).toFixed(1)}`))
    .reduce((acc, p) => { if (p == null) { acc.corte = true; return acc; } acc.d += `${acc.corte || !acc.d ? 'M' : 'L'}${p}`; acc.corte = false; return acc; }, { d: '', corte: false }).d;
  let g = '';
  const pasoEje = (max - min) / paso > 6 ? paso * 2 : paso;
  for (let v = min; v <= max; v += pasoEje) g += `<line class="dt-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="dt-eje" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const salto = n > 18 ? 3 : n > 9 ? 2 : 1;
  meses.forEach((m, i) => { if (i % salto === 0 || i === n - 1) g += `<text class="dt-eje" x="${x(i)}" y="${H - 6}" text-anchor="middle">${etiquetaMes(m.mes)}</text>`; });
  const i = meses.findIndex((m) => m.mes === sel);
  const ancho = n > 1 ? (W - L - R) / (n - 1) : 40;
  if (i >= 0) g += `<rect class="dt-sel" x="${x(i) - ancho / 2}" y="${T}" width="${ancho}" height="${H - T - B}"/>`;
  g += `<path class="dt-area" d="${linea('personas')}L${x(n - 1)} ${y(min)}L${x(0)} ${y(min)}Z"/>`;
  g += `<path class="dt-l-pos" d="${linea('posiciones')}"/><path class="dt-l-ped" d="${linea('pedido')}"/><path class="dt-l-per" d="${linea('personas')}"/>`;
  if (i >= 0) g += `<circle class="dt-punto" cx="${x(i)}" cy="${y(meses[i].personas)}" r="5"/>`;
  meses.forEach((m, k) => { g += `<rect class="dt-hit" data-mes="${m.mes}" x="${x(k) - ancho / 2}" y="${T}" width="${ancho}" height="${H - T - B}"><title>${esc(`${etiquetaMes(m.mes)}: ${m.personas} personas · ${m.posiciones} posiciones${m.pedido != null ? ` · pedido ${m.pedido}` : ''}`)}</title></rect>`; });
  return raw(`<svg class="dt-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dotación mes a mes">${g}</svg>`);
}

// ---------------------------------------------------------------- bloques
const fmtN = (v) => (v == null ? '—' : Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10).replace('.', ','));
const signo = (v) => (v > 0 ? `+${fmtN(v)}` : fmtN(v));
const tono = (dif) => (dif < 0 ? 'dt-falta' : dif > 0 ? 'dt-sobra' : 'dt-ok');

function tablaDivision(filas, hayPedido) {
  if (!filas.length) return html`<p class="vacio">Sin datos para este mes.</p>`;
  const tot = filas.reduce((a, f) => ({ pedido: a.pedido + (f.pedido || 0), personas: a.personas + f.personas }), { pedido: 0, personas: 0 });
  return html`<div class="table-wrap"><table class="tbl tbl--compact dt-div" data-no-ordenar>
    <thead><tr><th>División</th>${hayPedido ? html`<th class="num">Pedido</th>` : ''}<th class="num">Personas</th>${hayPedido ? html`<th class="num">Dif.</th>` : ''}</tr></thead>
    <tbody>${filas.map((f) => {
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

const TIPOS = { rotacion: 'Rotación', baja: 'Baja', ingreso: 'Ingreso', funcion: 'Cambio de función' };
const LECTURA = { optimizacion: ['Optimización', 'dt-ok'], hueco: ['Hueco a cubrir', 'dt-falta'] };
const donde = (d) => (d ? [d.operacion, d.ceco].filter(Boolean).join(' · ') : '');

function listaMovimientos(mes, primero) {
  if (primero) return html`<p class="vacio">Es el primer mes cargado: no hay mes anterior para comparar.</p>`;
  const antes = filasMes.get(mesAnterior(mes)); const ahora = filasMes.get(mes);
  if (!antes || !ahora) return html`<p class="muted small">Cargando el detalle…</p>`;
  const mv = movimientos(antes, ahora, mapaPedido(res.pedido));
  const orden = ['rotacion', 'baja', 'ingreso', 'funcion'];
  const lista = mv.filter((m) => filtroMov === 'todos' || m.tipo === filtroMov).sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || (a.nombre || '').localeCompare(b.nombre || ''));
  const cuenta = (t) => mv.filter((m) => m.tipo === t).length;
  return html`<div class="dt-chips" role="group" aria-label="Tipo de movimiento">
      ${[['todos', `Todos ${mv.length}`], ...orden.map((t) => [t, `${TIPOS[t]} ${cuenta(t)}`])].map(([k, t]) => html`<button type="button" class="chip ${filtroMov === k ? 'is-on' : ''}" data-mov="${k}" aria-pressed="${filtroMov === k}">${t}</button>`)}
    </div>
    ${lista.length ? html`<div class="table-wrap dt-movs"><table class="tbl tbl--compact" data-no-ordenar>
      <thead><tr><th>Persona</th><th>Movimiento</th><th>Origen → destino</th><th>Lectura</th></tr></thead>
      <tbody>${lista.map((m) => html`<tr>
        <td><button type="button" class="linklike" data-hist="${m.dni}" data-nombre="${m.nombre}">${m.nombre}</button></td>
        <td>${TIPOS[m.tipo]}</td>
        <td class="dt-od">${m.tipo === 'funcion' ? `${m.de.funcion} → ${m.a.funcion}` : `${donde(m.de)}${m.de && m.a ? ' → ' : m.de ? ' →' : '→ '}${donde(m.a)}`}</td>
        <td>${m.lectura ? html`<span class="dt-tag ${LECTURA[m.lectura][1]}">${LECTURA[m.lectura][0]}</span>` : ''}</td></tr>`)}</tbody></table></div>`
      : html`<p class="vacio">Sin movimientos de este tipo.</p>`}`;
}

function revision(mes) {
  const filas = filasMes.get(mes);
  if (!filas) return html`<p class="muted small">Cargando…</p>`;
  const r = revisarContraNomina(filas, state.nomina || []);
  return html`<p class="dt-sub">Nómina de la app contra la nómina de ${mesLargo(mes)}, por DNI: ${r.enApp} de ${r.enSap} personas cruzadas.</p>
    <div class="dt-rev">
      <div><b>${r.faltaCeco.length}</b><span>sin CECO en la Nómina</span>
        ${r.faltaCeco.length ? html`<button type="button" class="btn btn--primary btn--sm" data-act="completar">Completar con el de SAP</button>` : ''}</div>
      <div><b>${r.cecoDistinto.length}</b><span>con otro CECO que en SAP</span></div>
    </div>
    ${r.cecoDistinto.length ? html`<div class="table-wrap"><table class="tbl tbl--compact" data-no-ordenar>
      <thead><tr><th>Persona</th><th>CECO en la Nómina</th><th>CECO en SAP</th><th></th></tr></thead>
      <tbody>${r.cecoDistinto.map((c) => html`<tr><td>${c.nombre}</td><td class="mono">${c.app}</td><td class="mono">${c.sap}${c.operacion ? html` <small class="muted">${c.operacion}</small>` : ''}</td>
        <td><button type="button" class="btn btn--ghost btn--sm" data-usar="${c.id}" data-ceco="${c.sap}">Usar el de SAP</button></td></tr>`)}</tbody></table></div>` : ''}`;
}

// ---------------------------------------------------------------- importar
async function importar(archivos) {
  const [{ leerXlsx }, { leerNominaMensual }] = await Promise.all([import('../lib/xlsxRead.js'), import('../lib/nominaMensual.js')]);
  const leidos = new Map(); const errores = [];
  for (const f of archivos) {
    try { const r = leerNominaMensual(leerXlsx(await f.arrayBuffer()), f.name); leidos.set(r.mes, r); } catch (e) { errores.push(e.message); }
  }
  if (!leidos.size) { toast(errores[0] || 'No se pudo leer ningún archivo.', 'error'); return; }
  const cargados = new Set((res?.cecos || []).map((c) => c.mes));
  const meses = [...leidos.keys()].sort();
  const reemplaza = meses.filter((m) => cargados.has(m)).length;
  const ok = await confirmDialog(`Se van a cargar ${meses.length} ${meses.length === 1 ? 'mes' : 'meses'} (${etiquetaMes(meses[0])}${meses.length > 1 ? ` a ${etiquetaMes(meses.at(-1))}` : ''}).`
    + `${reemplaza ? ` ${reemplaza} ya ${reemplaza === 1 ? 'estaba cargado y se reemplaza' : 'estaban cargados y se reemplazan'}.` : ''}`
    + `${errores.length ? ` No se pudieron leer ${errores.length}: ${errores.join(' ')}` : ''}`, { ok: 'Cargar' });
  if (!ok) return;
  let hechos = 0;
  for (const mes of meses) {
    const { filas } = leidos.get(mes);
    toast(`Cargando ${etiquetaMes(mes)} (${hechos + 1} de ${meses.length})…`, 'info', 1500);
    const del = await sb.from('nomina_mensual').delete().eq('mes', mes);
    if (del.error) { toast(del.error.message, 'error'); break; }
    let fallo = null;
    for (let i = 0; i < filas.length && !fallo; i += 500) {
      const { error: e } = await sb.from('nomina_mensual').insert(filas.slice(i, i + 500));
      fallo = e;
    }
    if (fallo) { toast(`${etiquetaMes(mes)}: ${fallo.message}`, 'error'); break; }
    filasMes.delete(mes); hechos++;
  }
  toast(`${hechos} ${hechos === 1 ? 'mes cargado' : 'meses cargados'}.`, hechos === meses.length ? 'ok' : 'error');
  olvidarMeses(); filasMes.clear(); res = null; mesSel = meses.at(-1); saveLocal(CLAVE, mesSel);
  pedirResumen(true);
}

async function actualizarCeco(cambios) {
  let n = 0;
  for (const { id, ceco } of cambios) {
    const { error: e } = await sb.from('nomina').update({ ceco }).eq('id', id);
    if (e) { toast(e.message, 'error'); break; }
    n++;
  }
  set({ nomina: state.nomina.map((x) => { const c = cambios.find((k) => String(k.id) === String(x.id)); return c ? { ...x, ceco: c.ceco } : x; }) });
  toast(`CECO actualizado en ${n} ${n === 1 ? 'persona' : 'personas'}.`, 'ok');
}

async function verHistorial(dni, nombre) {
  openDrawer(html`<div id="dt-hist"><p class="muted small">Cargando…</p></div>`, { title: nombre || 'Historial', sub: 'Historial en la estructura, mes a mes' });
  try { const h = await historialDe(dni); const box = document.getElementById('dt-hist'); if (box) box.innerHTML = String(h); } catch (e) { toast(e.message, 'error'); }
}

// ---------------------------------------------------------------- pantalla
export function render(el) {
  vista = el;
  if (!state.canRead) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Iniciá sesión con un usuario habilitado.' })); return; }
  pedirResumen();
  if (!res) { el.innerHTML = String(mascot('loading')); return; }
  const staff = state.isStaff;
  const meses = totalesMeses(res);
  const acciones = staff ? html`<label class="btn btn--ghost dt-subir">Importar nóminas<input type="file" id="dt-archivos" accept=".xlsx" multiple hidden></label>` : '';
  if (error || !meses.length) {
    el.innerHTML = String(html`${mHead({ titulo: 'Evolución de la dotación', sub: 'Nómina mensual de SAP contra la dotación pedida', acciones })}
      <p class="vacio">${error ? 'No se pudo leer la dotación.' : staff ? 'Todavía no hay nóminas mensuales cargadas. Usá "Importar nóminas" y elegí los archivos "ESTRUCTURA_PRINCIPAL (Base) MM-AAAA".' : 'Todavía no hay nóminas mensuales cargadas.'}</p>`);
    enlazar(el); return;
  }
  if (!meses.some((m) => m.mes === mesSel)) mesSel = meses.at(-1).mes;
  const i = meses.findIndex((m) => m.mes === mesSel); const m = meses[i]; const p = i > 0 ? meses[i - 1] : null;
  const contiguo = p && p.mes === mesAnterior(m.mes);
  if (staff) { pedirMes(m.mes); if (contiguo) pedirMes(p.mes); pedirMes(meses.at(-1).mes); }
  const dPos = contiguo ? m.posiciones - p.posiciones : 0; const dPer = contiguo ? m.personas - p.personas : 0;
  const brecha = m.pedido == null ? null : m.personas - m.pedido;
  const divs = porDivision(res, m.mes);
  const ultimo = meses.at(-1).mes;

  el.innerHTML = String(html`
    ${mHead({ titulo: 'Evolución de la dotación', sub: `Nómina mensual de SAP contra la dotación pedida · ${etiquetaMes(meses[0].mes)} a ${etiquetaMes(ultimo)}`, acciones })}
    <nav class="dt-meses" aria-label="Mes">${meses.map((x) => html`<button type="button" data-mes="${x.mes}" aria-pressed="${x.mes === m.mes}" class="${x.mes === m.mes ? 'is-on' : ''}">${etiquetaMes(x.mes)}<small>${x.personas}</small></button>`)}</nav>
    ${mKpis([
      { id: 'dt-pos', icono: 'posiciones', label: 'Posiciones', valor: m.posiciones, delta: dPos ? { n: dPos, txt: 'vs mes anterior' } : null, sub: `${m.aprobadas} aprobadas en la estructura` },
      { id: 'dt-per', icono: 'personas', label: 'Personas en nómina', valor: m.personas, delta: dPer ? { n: dPer, txt: 'vs mes anterior' } : null, sub: contiguo && !dPer ? 'igual que el mes anterior' : (contiguo ? '' : 'primer mes') },
      { id: 'dt-vac', icono: 'cobertura', label: 'Vacantes', valor: m.vacantes, tono: m.vacantes / Math.max(1, m.posiciones) > 0.1 ? 'aviso' : '', sub: `${Math.round((m.vacantes / Math.max(1, m.posiciones)) * 100)} % de las posiciones` },
      { id: 'dt-ped', icono: 'impacto', label: 'Contra la dotación pedida', valor: brecha == null ? '—' : signo(brecha), tono: brecha != null && brecha < 0 ? 'aviso' : '',
        sub: m.pedido == null ? 'Sin consolidado para este mes' : `Pedido ${fmtN(m.pedido)} · ${brecha >= 0 ? 'cubierto' : `faltan ${fmtN(-brecha)}`}` },
    ])}
    <div class="dt-fila">
      <section class="card"><h2 class="card-title">Dotación mes a mes</h2>
        <p class="dt-sub">Tocá un mes en el gráfico o en la línea de arriba. Lo pedido existe desde que hay consolidado.</p>
        ${grafico(meses, m.mes)}
        <div class="dt-ley"><span><i class="dt-c-pos"></i>Posiciones</span><span><i class="dt-c-per"></i>Personas</span><span><i class="dt-c-ped"></i>Dotación pedida</span></div>
      </section>
      <section class="card"><h2 class="card-title">Por división · ${etiquetaMes(m.mes)}</h2>
        <p class="dt-sub">${m.pedido != null ? 'Pedido del consolidado contra personas en nómina, por CECO. Tocá una división para ver sus CECO.' : 'Personas en nómina por CECO (sin consolidado para este mes).'}</p>
        ${tablaDivision(divs, m.pedido != null)}
      </section>
    </div>
    <div class="dt-fila ${staff ? '' : 'dt-fila--una'}">
      <section class="card"><h2 class="card-title">Movimientos de ${mesLargo(m.mes)}</h2>
        <p class="dt-sub">Comparación con la nómina del mes anterior, por DNI. La rotación es un cambio de CECO.</p>
        <div class="dt-minis"><div><b>${m.ingresos ?? '—'}</b><span>Ingresos</span></div><div><b>${m.bajas ?? '—'}</b><span>Bajas</span></div><div><b>${m.rotaciones ?? '—'}</b><span>Rotaciones</span></div></div>
        ${staff ? listaMovimientos(m.mes, !contiguo) : ''}
        <p class="dt-sub dt-pie"><b>Optimización</b>: el CECO de origen bajó lo pedido ese mismo mes, así que el movimiento no deja una silla libre. <b>Hueco a cubrir</b>: el origen siguió pidiendo lo mismo.</p>
      </section>
      ${staff ? html`<section class="card"><h2 class="card-title">Nómina de la app contra SAP</h2>${revision(ultimo)}</section>` : ''}
    </div>`);
  enlazar(el);
}

function enlazar(el) {
  el.querySelector('#dt-archivos')?.addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importar(fs); });
  el.onclick = async (e) => {
    const mes = e.target.closest('[data-mes]')?.dataset.mes;
    if (mes) { mesSel = mes; saveLocal(CLAVE, mes); filtroMov = 'todos'; render(el); return; }
    const div = e.target.closest('[data-div]')?.dataset.div;
    if (div) { if (abiertas.has(div)) abiertas.delete(div); else abiertas.add(div); render(el); return; }
    const mov = e.target.closest('[data-mov]')?.dataset.mov;
    if (mov) { filtroMov = mov; render(el); return; }
    const h = e.target.closest('[data-hist]');
    if (h) { verHistorial(h.dataset.hist, h.dataset.nombre); return; }
    if (e.target.closest('[data-act="completar"]')) {
      const r = revisarContraNomina(filasMes.get(totalesMeses(res).at(-1).mes) || [], state.nomina || []);
      if (await confirmDialog(`Se completa el CECO de ${r.faltaCeco.length} ${r.faltaCeco.length === 1 ? 'persona' : 'personas'} de la Nómina con el de la última nómina de SAP. No se cambia ningún CECO cargado.`, { ok: 'Completar' })) {
        await actualizarCeco(r.faltaCeco.map(({ id, ceco }) => ({ id, ceco }))); render(el);
      }
      return;
    }
    const u = e.target.closest('[data-usar]');
    if (u) { await actualizarCeco([{ id: u.dataset.usar, ceco: u.dataset.ceco }]); render(el); }
  };
  el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-div]')) { e.preventDefault(); e.target.click(); } };
}
