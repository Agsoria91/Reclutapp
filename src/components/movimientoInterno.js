// Cubrir una silla con un movimiento interno: se elige a la persona de la Nómina
// y se decide qué pasa con el puesto que deja (se abre una nueva silla o se optimiza).
import { html } from '../lib/html.js';
import './movimientoInterno.css';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { todayISO } from '../lib/format.js';
import { openDrawer, closeDrawer, toast, confirmDialog, field, pickField, formData } from './ui.js';

const etiqueta = (n) => [n.nombre, n.puesto || n.funcion, n.yacimiento].filter(Boolean).join(' · ');

// solicitud = true (OT): no se aplica; queda como pedido para que RRHH lo apruebe
export function cubrirConMovimiento(p, { alTerminar, solicitud = false } = {}) {
  const activos = (state.nomina || []).filter((n) => n.estado === 'activo')
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  const usadas = new Map();
  const porEtiqueta = new Map();
  for (const n of activos) {
    let e = etiqueta(n);
    usadas.set(e, (usadas.get(e) || 0) + 1);
    if (usadas.get(e) > 1) e += ` · ${n.nro_pers || usadas.get(e)}`;
    porEtiqueta.set(e, n);
  }
  const valores = (k) => state.positions.map((x) => x[k]);
  const mesObj = (d) => (d ? String(d).slice(0, 7) : '');

  const root = openDrawer(html`
    <form id="mi-form" class="form-grid mi-form" ${solicitud ? html`data-ot` : ''}>
      <label class="field field--wide" for="mi-persona"><span>Persona de la Nómina</span>
        <input id="mi-persona" list="mi-personas" required autocomplete="off" placeholder="Buscar por nombre, puesto o yacimiento">
        <datalist id="mi-personas">${[...porEtiqueta.keys()].map((e) => html`<option value="${e}"></option>`)}</datalist>
      </label>
      ${field('Fecha del movimiento', 'fecha', todayISO(), { type: 'date', required: true })}
      <div class="mi-origen field--wide" hidden></div>
      <fieldset class="field--wide mi-decision">
        <legend>¿Qué pasa con el puesto que deja? *</legend>
        <label><input type="radio" name="decision" value="nueva_silla" required> Se abre una nueva silla para cubrirlo</label>
        <label><input type="radio" name="decision" value="optimiza"> Se optimiza (no se repone)</label>
      </fieldset>
      <div class="mi-nueva field--wide form-grid" hidden></div>
      ${solicitud ? field('Motivo del pedido', 'motivo', '', { type: 'textarea', span: 2, required: true }) : html`<div class="mi-opt field--wide" hidden>${field('Motivo / nota', 'nota', '', { type: 'textarea', span: 2 })}</div>`}
      <div class="form-actions field--wide">
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary" data-mi-ok disabled>Registrar movimiento</button>
      </div>
    </form>`, { title: solicitud ? 'Proponer movimiento interno' : 'Cubrir con movimiento interno', sub: [p.puesto, p.sector, p.yacimiento].filter(Boolean).join(' · ') });

  const form = root.querySelector('#mi-form');
  const $ = (s) => root.querySelector(s);
  let persona = null;

  const origenDe = (n) => state.positions.find((x) => x.id === n.position_id) || {};
  const pintarNueva = () => {
    const n = persona || {};
    const o = origenDe(n);
    $('.mi-nueva').innerHTML = String(html`
      <p class="mi-titulo field--wide"><strong>Nueva silla para el puesto que deja</strong></p>
      ${pickField('Puesto', 'n_puesto', n.puesto || n.funcion || o.puesto, valores('puesto'), { required: true })}
      ${pickField('Yacimiento', 'n_yacimiento', n.yacimiento || o.yacimiento, valores('yacimiento'), { required: true })}
      ${pickField('Sector', 'n_sector', n.sector || o.sector, valores('sector'))}
      ${field('CECO', 'n_ceco', n.ceco || o.ceco)}
      ${field('POS SAP', 'n_pos_sap', n.pos || o.pos_sap)}
      ${pickField('Diagrama', 'n_diagrama', n.diagrama || o.diagrama, valores('diagrama'))}
      ${pickField('Turno', 'n_turno', o.turno, valores('turno'))}
      ${field('Encuadre', 'n_encuadre', n.encuadre || o.encuadre || 'PP', { options: ['PP', 'PJ', 'FC'] })}
      ${pickField('Jefe directo', 'n_jefe_directo', o.jefe_directo || n.jefe, valores('jefe_directo'))}
      ${field('Inicio de la búsqueda', 'n_fecha_inicio', $('#f-fecha').value, { type: 'date' })}
      ${field('Mes objetivo', 'n_fecha_objetivo', mesObj(o.fecha_objetivo), { type: 'month' })}
      ${field('Observaciones', 'n_observaciones', '', { type: 'textarea', span: 2 })}`);
  };
  const decision = () => form.querySelector('input[name="decision"]:checked')?.value || '';
  const refrescar = () => {
    const d = decision();
    $('.mi-nueva').hidden = d !== 'nueva_silla';
    if ($('.mi-opt')) $('.mi-opt').hidden = d !== 'optimiza';
    for (const el of $('.mi-nueva').querySelectorAll('select, input, textarea')) el.disabled = d !== 'nueva_silla';
    const ok = $('[data-mi-ok]');
    ok.disabled = !persona || !d;
    ok.textContent = solicitud ? 'Enviar a RRHH' : d === 'nueva_silla' ? 'Aprobar y abrir silla' : 'Registrar movimiento';
  };

  $('#mi-persona').addEventListener('input', (e) => {
    persona = porEtiqueta.get(e.target.value) || null;
    const box = $('.mi-origen');
    box.hidden = !persona;
    if (persona) {
      const o = origenDe(persona);
      box.innerHTML = String(html`<span class="muted small">Deja</span>
        <strong>${persona.puesto || persona.funcion || o.puesto || 'Sin puesto'}</strong>
        <span>${[persona.sector, persona.yacimiento].filter(Boolean).join(' · ')}</span>
        <span class="muted small">${[persona.ceco && `CECO ${persona.ceco}`, persona.pos && `POS ${persona.pos}`].filter(Boolean).join(' · ')}</span>`);
      if (decision() === 'nueva_silla') pintarNueva();
    }
    refrescar();
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'decision') {
      if (e.target.value === 'nueva_silla' && persona) pintarNueva();
      refrescar();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!persona) return toast('Elegí a la persona de la Nómina', 'error');
    const d = formData(form);
    const dec = decision();
    let nueva = null;
    if (dec === 'nueva_silla') {
      nueva = {};
      for (const [k, v] of Object.entries(d)) if (k.startsWith('n_')) nueva[k.slice(2)] = v;
      if (nueva.fecha_objetivo) nueva.fecha_objetivo += '-01';
    }
    if (solicitud) {
      const { error } = await sb.rpc('solicitar_ot', {
        p_tipo: 'movimiento', p_position: p.id, p_nomina: persona.id, p_motivo: d.motivo,
        p_datos: { fecha: d.fecha, decision: dec, ...(nueva ? { nueva } : {}) },
      });
      if (error) return toast(error.message, 'error');
      toast('Pedido enviado a RRHH', 'ok');
      closeDrawer();
      await loadAll({ silent: true });
      return;
    }
    const texto = dec === 'nueva_silla'
      ? `${persona.nombre} pasa a "${p.puesto}" (${p.yacimiento || ''}) y se abre una nueva silla de "${nueva.puesto}" en ${nueva.yacimiento} para reemplazarlo. ¿Aprobás?`
      : `${persona.nombre} pasa a "${p.puesto}" (${p.yacimiento || ''}) y su puesto anterior se optimiza (no se repone). ¿Confirmás?`;
    if (!(await confirmDialog(texto, { ok: dec === 'nueva_silla' ? 'Aprobar' : 'Confirmar' }))) return;
    const { data: r, error } = await sb.rpc('cubrir_con_movimiento', {
      p_position: p.id, p_nomina: persona.id, p_fecha: d.fecha, p_decision: dec, p_nueva: nueva, p_nota: d.nota || null,
    });
    if (error) return toast(error.message, 'error');
    toast(r?.nueva_silla ? 'Movimiento registrado y nueva silla abierta' : 'Movimiento registrado', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    alTerminar?.(r);
  });
  return root;
}
