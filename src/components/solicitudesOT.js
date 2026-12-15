// Pedidos de OT: abrir una silla, cerrar una silla o mover a una persona (movimiento interno).
// OT los envía; RRHH los revisa, corrige los datos si hace falta y aprueba o rechaza.
import { html } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { todayISO, fmtDate } from '../lib/format.js';
import { openDrawer, closeDrawer, toast, confirmDialog, field, pickField, formData } from './ui.js';
import { TIPO_SOL, resumenSolicitud, pendientesOT } from '../lib/solicitudesOT.js';
import './movimientoInterno.css';

const valores = (k) => (state.positions || []).map((x) => x[k]);

// Campos de una silla (alta pedida por OT, o la nueva silla de un movimiento)
function camposSilla(d = {}, pre = '') {
  const n = (k) => pre + k;
  return html`
    ${pickField('Puesto', n('puesto'), d.puesto, valores('puesto'), { required: true })}
    ${pickField('Yacimiento', n('yacimiento'), d.yacimiento, valores('yacimiento'), { required: true })}
    ${pickField('Sector', n('sector'), d.sector, valores('sector'))}
    ${field('CECO', n('ceco'), d.ceco)}
    ${field('POS SAP', n('pos_sap'), d.pos_sap)}
    ${pickField('Diagrama', n('diagrama'), d.diagrama, valores('diagrama'))}
    ${pickField('Turno', n('turno'), d.turno, valores('turno'))}
    ${field('Encuadre', n('encuadre'), d.encuadre || 'PP', { options: ['PP', 'PJ', 'FC'] })}
    ${pickField('Jefe directo', n('jefe_directo'), d.jefe_directo, valores('jefe_directo'))}
    ${field('Inicio de la búsqueda', n('fecha_inicio'), d.fecha_inicio || todayISO(), { type: 'date' })}
    ${field('Mes objetivo', n('fecha_objetivo'), d.fecha_objetivo ? String(d.fecha_objetivo).slice(0, 7) : '', { type: 'month' })}
    ${field('Observaciones', n('observaciones'), d.observaciones, { type: 'textarea', span: 2 })}`;
}
function leerSilla(d, pre = '') {
  const o = {};
  for (const [k, v] of Object.entries(d)) if (k.startsWith(pre) && (pre || !['motivo', 'respuesta'].includes(k))) o[k.slice(pre.length)] = v;
  if (o.fecha_objetivo && /^\d{4}-\d{2}$/.test(o.fecha_objetivo)) o.fecha_objetivo += '-01';
  return o;
}

// ---- OT: pedir ----
export function pedirAbrirSilla() {
  const root = openDrawer(html`<form class="form-grid" id="ot-abrir" data-ot>
      ${camposSilla()}
      ${field('Motivo del pedido', 'motivo', '', { type: 'textarea', span: 2, required: true })}
      <div class="form-actions field--wide"><span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Enviar a RRHH</button></div>
    </form>`, { title: 'Pedir una nueva silla', sub: 'RRHH la revisa y la aprueba' });
  root.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const { error } = await sb.rpc('solicitar_ot', { p_tipo: 'abrir', p_position: null, p_nomina: null, p_datos: leerSilla(d), p_motivo: d.motivo });
    if (error) return toast(error.message, 'error');
    toast('Pedido enviado a RRHH', 'ok'); closeDrawer(); loadAll({ silent: true });
  });
}

export function pedirCerrarSilla(p) {
  const root = openDrawer(html`<form class="form-grid" id="ot-cerrar" data-ot>
      <div class="field--wide ot-silla"><strong>${p.puesto}</strong> <span class="muted">${[p.sector, p.yacimiento, p.pos_sap && `POS ${p.pos_sap}`].filter(Boolean).join(' · ')}</span>
        ${p.candidato_nombre ? html`<div class="small">En la silla: ${p.candidato_nombre} · ${state.stageMap[p.stage]?.label || p.stage}</div>` : ''}</div>
      ${field('Motivo del cierre', 'motivo', '', { type: 'textarea', span: 2, required: true })}
      <div class="form-actions field--wide"><span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Enviar a RRHH</button></div>
    </form>`, { title: 'Pedir el cierre de la silla', sub: 'RRHH la revisa y la aprueba' });
  root.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const { error } = await sb.rpc('solicitar_ot', { p_tipo: 'cerrar', p_position: p.id, p_nomina: null, p_datos: {}, p_motivo: d.motivo });
    if (error) return toast(error.message, 'error');
    toast('Pedido enviado a RRHH', 'ok'); closeDrawer(); loadAll({ silent: true });
  });
}

// ---- Lista (RRHH y OT) ----
const ESTADO = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada', anulada: 'Anulada' };

function fila(s) {
  const r = resumenSolicitud(s);
  return html`<li class="sol-item sol-item--${s.estado}">
    <div class="sol-cab"><span class="chip">${TIPO_SOL[s.tipo]}</span> <strong>${r.titulo}</strong>
      <span class="spacer"></span><span class="sol-estado">${ESTADO[s.estado]}</span></div>
    ${r.detalle ? html`<div class="small">${r.detalle}</div>` : ''}
    <div class="small muted">Motivo: ${s.motivo || '—'} · pedido el ${fmtDate(s.created_at)} por ${String(s.creado_email || '').split('@')[0]}</div>
    ${s.estado !== 'pendiente' && s.resuelto_at ? html`<div class="small muted">${ESTADO[s.estado]} el ${fmtDate(s.resuelto_at)}${s.resuelto_por ? ` por ${s.resuelto_por}` : ''}${s.respuesta ? ` · ${s.respuesta}` : ''}</div>` : ''}
    ${s.estado === 'pendiente' ? html`<div class="sol-acc" data-ot>
      ${state.soloLectura
        ? (s.creado_por === state.session?.user?.id ? html`<button type="button" class="btn btn--ghost btn--sm" data-sol="anular" data-id="${s.id}">Anular pedido</button>` : '')
        : html`<button type="button" class="btn btn--primary btn--sm" data-sol="revisar" data-id="${s.id}">Revisar y aprobar</button>
               <button type="button" class="btn btn--danger-ghost btn--sm" data-sol="rechazar" data-id="${s.id}">Rechazar</button>`}
    </div>` : ''}
  </li>`;
}

export function abrirSolicitudes() {
  const todas = state.solicitudesOT || [];
  const pend = pendientesOT(todas);
  const res = todas.filter((s) => s.estado !== 'pendiente').slice(0, 40);
  const root = openDrawer(html`<div class="sol-lista">
      ${state.soloLectura ? html`<div class="sol-nuevo" data-ot><button type="button" class="btn btn--primary btn--sm" data-sol="nueva-silla">Pedir una nueva silla</button></div>` : ''}
      <h3>Pendientes <span class="muted">${pend.length}</span></h3>
      ${pend.length ? html`<ul>${pend.map(fila)}</ul>` : html`<p class="vacio">Sin pedidos pendientes.</p>`}
      ${res.length ? html`<h3>Resueltos</h3><ul>${res.map(fila)}</ul>` : ''}
    </div>`, { title: 'Pedidos de OT', sub: 'Abrir y cerrar sillas · movimientos internos', wide: true });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sol]'); if (!b) return;
    const s = todas.find((x) => x.id === b.dataset.id);
    if (b.dataset.sol === 'nueva-silla') { closeDrawer(); pedirAbrirSilla(); return; }
    if (b.dataset.sol === 'anular') {
      if (!(await confirmDialog('¿Anular este pedido?', { ok: 'Anular' }))) return;
      const { error } = await sb.rpc('anular_solicitud_ot', { p_id: s.id });
      if (error) return toast(error.message, 'error');
      await loadAll({ silent: true }); closeDrawer(); abrirSolicitudes(); return;
    }
    if (b.dataset.sol === 'rechazar') { closeDrawer(); resolver(s, false); return; }
    if (b.dataset.sol === 'revisar') { closeDrawer(); resolver(s, true); }
  });
}

// RRHH: revisar (con datos editables) y aprobar, o rechazar con respuesta
function resolver(s, aprobar) {
  const r = resumenSolicitud(s);
  const d = s.datos || {};
  const editable = aprobar && (s.tipo === 'abrir' || (s.tipo === 'movimiento' && d.decision === 'nueva_silla'));
  const root = openDrawer(html`<form class="form-grid" id="sol-resolver">
      <div class="field--wide ot-silla"><span class="chip">${TIPO_SOL[s.tipo]}</span> <strong>${r.titulo}</strong>
        ${r.detalle ? html`<div class="small">${r.detalle}</div>` : ''}
        <div class="small muted">Motivo de OT: ${s.motivo}</div></div>
      ${editable ? html`<p class="field--wide"><strong>${s.tipo === 'abrir' ? 'Datos de la silla' : 'Nueva silla para el puesto que deja'}</strong></p>${camposSilla(s.tipo === 'abrir' ? d : d.nueva || {}, 'n_')}` : ''}
      ${field(aprobar ? 'Comentario (opcional)' : 'Motivo del rechazo', 'respuesta', '', { type: 'textarea', span: 2, required: !aprobar })}
      <div class="form-actions field--wide"><span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn ${aprobar ? 'btn--primary' : 'btn--danger'}">${aprobar ? (s.tipo === 'cerrar' ? 'Aprobar y cerrar silla' : s.tipo === 'abrir' ? 'Aprobar y abrir silla' : 'Aprobar movimiento') : 'Rechazar pedido'}</button></div>
    </form>`, { title: aprobar ? 'Revisar pedido de OT' : 'Rechazar pedido de OT', sub: TIPO_SOL[s.tipo] });
  root.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    let datos = null;
    if (editable) datos = s.tipo === 'abrir' ? leerSilla(f, 'n_') : { nueva: leerSilla(f, 'n_') };
    if (aprobar && s.tipo === 'cerrar' && !(await confirmDialog(`Se elimina la silla "${d.puesto || ''}". ¿Confirmás?`, { ok: 'Cerrar silla', danger: true }))) return;
    const { data, error } = await sb.rpc('resolver_solicitud_ot', { p_id: s.id, p_aprobar: aprobar, p_datos: datos, p_respuesta: f.respuesta || null });
    if (error) return toast(error.message, 'error');
    toast(aprobar ? 'Pedido aprobado' : 'Pedido rechazado', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    const nueva = data?.silla || data?.nueva_silla;
    if (nueva) (await import('../views/posiciones.js')).openEditor(nueva);
  });
}
