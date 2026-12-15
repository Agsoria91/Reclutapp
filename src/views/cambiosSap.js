// Nómina › Cambios de SAP: lo que la última nómina mensual de SAP cambiaría en la Nómina de la app.
// Nada se aplica sin el OK de RRHH: se aprueba (se aplica) o se rechaza (no se vuelve a proponer
// mientras SAP diga lo mismo). Datos en nomina_sap_cambios; funciones detectar/aplicar/rechazar_cambios_sap.
import '../components/historialDotacion.css';
import './cambiosSap.css';
import { html, raw } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { state, set, loadAll } from '../lib/store.js';
import { fmtDate } from '../lib/format.js';
import { toast, confirmDialog } from '../components/ui.js';
import { etiquetaMes } from '../lib/dotacion.js';

export const TIPOS_SAP = [
  ['ceco', 'Cambio de CECO'], ['yacimiento', 'Yacimiento según el CECO'], ['alta', 'Altas'], ['baja', 'Bajas'],
  ['reingreso', 'Reingresos'], ['historial', 'Historial (ya no figuran)'], ['pos', 'POS'], ['nro_pers', 'Nº de personal'],
];
const TXT = Object.fromEntries(TIPOS_SAP);
const ESTADO = { aprobado: ['Aprobado', 'dt-ok'], rechazado: ['Rechazado', 'dt-falta'] };

let datos = null; // { pend, hechos }
const elegidos = new Set();
let abiertos = new Set(['ceco', 'yacimiento', 'alta', 'baja', 'reingreso']);

const mesTxt = (iso) => (iso ? etiquetaMes(String(iso).slice(0, 10)) : '');
const fecha = (iso) => (iso ? fmtDate(String(iso).slice(0, 10)) : '');

// Qué cambia, con el yacimiento en primer plano y el CECO como dato secundario.
export function descripcion(c) {
  const d = c.detalle || {};
  switch (c.tipo) {
    case 'ceco': {
      const cambiaYac = d.yac_nuevo && d.yac_actual !== d.yac_nuevo;
      return html`${cambiaYac ? html`<b class="cs-yac">${d.yac_actual || 'Sin yacimiento'} → ${d.yac_nuevo}</b> ` : html`<b class="cs-yac">${d.yac_actual || 'Sin yacimiento'}</b> `}
        <small class="muted">CECO ${c.actual || 'sin dato'} → ${c.nuevo}</small>`;
    }
    case 'yacimiento': return html`<b class="cs-yac">${c.actual || 'Sin yacimiento'} → ${c.nuevo}</b> <small class="muted">según su CECO ${d.ceco || ''}</small>`;
    case 'alta': return html`Figura en SAP desde ${mesTxt(d.primero)} <small class="muted">· ${[d.yacimiento, d.funcion, d.ceco].filter(Boolean).join(' · ')}</small>`;
    case 'historial': return html`Figuró de ${mesTxt(d.primero)} a ${mesTxt(d.ultimo)}: se carga como baja <small class="muted">· ${[d.yacimiento, d.funcion].filter(Boolean).join(' · ')}</small>`;
    case 'baja': return html`Último mes en SAP ${mesTxt(d.ultimo)}: baja al ${fecha(d.fecha_baja)} <small class="muted">· ${d.yacimiento || ''}</small>`;
    case 'reingreso': return html`Vuelve a figurar en SAP <small class="muted">· baja anterior ${fecha(d.fecha_baja)}${d.yacimiento ? ` · ${d.yacimiento}` : ''}</small>`;
    case 'pos': return html`POS ${c.actual || 'sin dato'} → ${c.nuevo}`;
    case 'nro_pers': return html`Completa el Nº de personal`;
    default: return '';
  }
}

async function leer() {
  const cols = 'id, mes, nomina_id, nombre, tipo, actual, nuevo, detalle, estado, resuelto_at';
  const [p, h] = await Promise.all([
    sb.from('nomina_sap_cambios').select(cols).eq('estado', 'pendiente').order('nombre').limit(2000),
    sb.from('nomina_sap_cambios').select(cols).neq('estado', 'pendiente').order('resuelto_at', { ascending: false }).limit(60),
  ]);
  if (p.error) throw p.error;
  datos = { pend: p.data || [], hechos: h.data || [] };
  for (const id of [...elegidos]) if (!datos.pend.some((c) => c.id === id)) elegidos.delete(id);
  if (state.sapPendientes !== datos.pend.length) set({ sapPendientes: datos.pend.length });
}

function pintar(box) {
  const { pend, hechos } = datos;
  const grupos = TIPOS_SAP.map(([t, l]) => [t, l, pend.filter((c) => c.tipo === t)]).filter(([, , xs]) => xs.length);
  const mes = pend[0]?.mes;
  box.innerHTML = String(html`<section class="card cs">
    <div class="cs-cab">
      <div><h2 class="card-title">Cambios de la nómina SAP</h2>
        <p class="muted small">${pend.length ? `${pend.length} ${pend.length === 1 ? 'cambio' : 'cambios'} de ${mesTxt(mes)} esperan tu aprobación. Nada se aplica sin el OK.` : 'La Nómina coincide con la última nómina de SAP.'}</p></div>
      <div class="cs-acc">
        <button type="button" class="btn btn--ghost btn--sm" data-cs="buscar">Buscar cambios en SAP</button>
        ${pend.length ? html`<button type="button" class="btn btn--ghost btn--sm" data-cs="rechazar" ${raw(elegidos.size ? '' : 'disabled')}>Rechazar${elegidos.size ? ` (${elegidos.size})` : ''}</button>
          <button type="button" class="btn btn--primary btn--sm" data-cs="aprobar" ${raw(elegidos.size ? '' : 'disabled')}>Aprobar${elegidos.size ? ` (${elegidos.size})` : ''}</button>` : ''}
      </div>
    </div>
    ${grupos.map(([t, l, xs]) => {
      const todos = xs.every((c) => elegidos.has(c.id));
      return html`<details class="cs-grupo" data-cs-grupo="${t}" ${raw(abiertos.has(t) ? 'open' : '')}>
        <summary><b>${l}</b> <span class="dt-tag">${xs.length}</span></summary>
        <label class="cs-todos"><input type="checkbox" data-cs-todos="${t}" ${raw(todos ? 'checked' : '')}> Elegir todos</label>
        <ul class="cs-lista">${xs.map((c) => html`<li><input type="checkbox" data-cs-id="${c.id}" aria-label="Elegir ${c.nombre}" ${raw(elegidos.has(c.id) ? 'checked' : '')}>
          <span class="cs-nombre">${c.nomina_id ? html`<button type="button" class="linklike" data-sap-persona="${c.nomina_id}">${c.nombre}</button>` : c.nombre}</span>
          <span class="cs-det">${descripcion(c)}</span></li>`)}</ul></details>`;
    })}
    ${hechos.length ? html`<details class="cs-grupo cs-hechos"><summary><b>Revisados</b> <span class="muted small">últimos ${hechos.length}</span></summary>
      <ul class="cs-lista">${hechos.map((c) => html`<li><span class="cs-nombre">${c.nombre}</span>
        <span class="cs-det"><small class="muted">${TXT[c.tipo]} ·</small> ${descripcion(c)}</span>
        <span class="dt-tag ${ESTADO[c.estado][1]}">${ESTADO[c.estado][0]}</span> <small class="muted">${fecha(c.resuelto_at)}</small></li>`)}</ul></details>` : ''}
  </section>`);
}

export async function montarCambiosSap(box, { alCambiar } = {}) {
  if (!box) return;
  try { if (!datos) await leer(); } catch (e) { box.textContent = e.message; return; }
  pintar(box);
  const rehacer = async (cambio) => { await leer(); pintar(box); if (cambio) { loadAll({ silent: true }); alCambiar?.(); } };
  box.addEventListener('toggle', (e) => { const t = e.target.dataset?.csGrupo; if (t) { if (e.target.open) abiertos.add(t); else abiertos.delete(t); } }, true);
  box.addEventListener('change', (e) => {
    const id = e.target.dataset.csId;
    if (id) { if (e.target.checked) elegidos.add(Number(id)); else elegidos.delete(Number(id)); pintar(box); return; }
    const t = e.target.dataset.csTodos;
    if (t) { for (const c of datos.pend.filter((x) => x.tipo === t)) { if (e.target.checked) elegidos.add(c.id); else elegidos.delete(c.id); } pintar(box); }
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cs]'); if (!b) return;
    const ids = [...elegidos];
    if (b.dataset.cs === 'buscar') {
      b.disabled = true;
      const { data, error } = await sb.rpc('detectar_cambios_sap');
      if (error) { toast(error, 'error'); b.disabled = false; return; }
      toast(data?.total ? `${data.total} ${data.total === 1 ? 'cambio' : 'cambios'} para revisar.` : 'La Nómina coincide con SAP.', 'ok');
      return rehacer(false);
    }
    if (b.dataset.cs === 'aprobar') {
      if (!(await confirmDialog(`¿Aplicar ${ids.length} ${ids.length === 1 ? 'cambio' : 'cambios'} en la Nómina?`, { ok: 'Aprobar' }))) return;
      b.disabled = true;
      const { data, error } = await sb.rpc('aplicar_cambios_sap', { p_ids: ids });
      if (error) { toast(error, 'error'); b.disabled = false; return; }
      elegidos.clear(); toast(`${data?.aplicados || 0} ${data?.aplicados === 1 ? 'cambio aplicado' : 'cambios aplicados'} en la Nómina.`, 'ok');
      return rehacer(true);
    }
    if (b.dataset.cs === 'rechazar') {
      if (!(await confirmDialog(`¿Rechazar ${ids.length} ${ids.length === 1 ? 'cambio' : 'cambios'}? No se vuelven a proponer mientras SAP diga lo mismo.`, { ok: 'Rechazar', danger: true }))) return;
      b.disabled = true;
      const { error } = await sb.rpc('rechazar_cambios_sap', { p_ids: ids });
      if (error) { toast(error, 'error'); b.disabled = false; return; }
      elegidos.clear(); toast('Cambios rechazados.', 'ok');
      return rehacer(false);
    }
  });
}

// La Evolución avisa que hay una nómina nueva: se vuelve a leer al abrir la pestaña.
export function olvidarCambiosSap() { datos = null; elegidos.clear(); }
