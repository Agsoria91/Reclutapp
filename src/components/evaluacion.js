// Evaluación de entrevista: formulario propio (habilidades 1 a 5, observaciones, categoría sugerida,
// recomendación y comentario) y, para RRHH, las evaluaciones de los demás con su auditoría.
import { html, raw } from '../lib/html.js';
import { CRITERIOS, ETIQUETAS, CATEGORIAS, SUBSECTORES, puntaje, puntajeGrupo, diasEnEspera, esperaVencida } from '../lib/evaluacion.js';
import { refCandidato, salarioChip, refHtml } from './salario.js';
import { DIAGRAMAS, ordenCategoria } from '../lib/salarial.js';
import { state } from '../lib/store.js';
import { todayISO } from '../lib/format.js';
import { MOTIVOS } from '../lib/motivos.js';
import { fmtDate, fmtMoney, norm } from '../lib/format.js';

export function barraPuntaje(p, { chica = false } = {}) {
  if (!p) return html`<span class="ev-sin">Sin evaluar</span>`;
  return html`<span class="ev-barra ev--${p.tono} ${chica ? 'ev-barra--chica' : ''}" title="${p.nivel}${p.varias ? ` · promedio de ${p.calificados} evaluaciones` : ''}">
    <span class="ev-track"><span style="width:${p.pct}%"></span></span><b>${p.pct}%</b>${chica ? '' : html`<em>${p.nivel}${p.varias ? ` · promedio de ${p.calificados}` : ''}</em>`}</span>`;
}

// Semáforo: verde avanza, amarillo en espera, rojo no continúa
const DECISION = { aprobado: ['Avanza', 'ok'], espera: ['En espera', 'espera'], rechazado: ['No continúa', 'no'] };
export const decisionChip = (d) => (d && DECISION[d] ? html`<span class="ev-dec ev-dec--${DECISION[d][1]}"><i class="semaforo semaforo--${DECISION[d][1]}"></i>${DECISION[d][0]}</span>` : '');
const REFERIDO = { pendiente: 'Pendiente de RRHH', gestionado: 'RRHH ya lo gestionó', descartado: 'RRHH no lo gestiona' };
export const referidoTxt = (ev) => (ev?.referir_sector ? `Referido a ${[ev.referir_sector, ev.referir_subsector].filter(Boolean).join(' · ')}` : '');
const REVISION = { pendiente: ['Pendiente de RRHH', 'pend'], confirmada: ['Confirmado por RRHH', 'ok'], desestimada: ['No confirmado por RRHH', 'no'] };
export const revisionChip = (r) => (r && REVISION[r] ? html`<span class="ev-rev ev-rev--${REVISION[r][1]}">${REVISION[r][0]}</span>` : '');

// Remuneración pretendida contra el bruto de referencia del convenio (solo RRHH)
function salarioEstado(ev) {
  const c = state.candidates.find((x) => x.id === ev.candidate_id);
  const ref = c ? refCandidato(c, ev) : null;
  return html`${salarioChip(ev.remuneracion_pretendida, ref)}${ref ? refHtml(ref) : ''}`;
}

// Evaluación de otra persona (solo lectura; RRHH puede auditar la recomendación)
export function tarjetaEval(ev, { auditar = false } = {}) {
  const p = puntaje(ev);
  return html`<article class="ev-otra">
    <header><b>${ev.evaluador_nombre || 'Entrevistador'}</b> <small class="muted">${ev.rol === 'rrhh' ? 'RRHH' : 'Entrevistador'} · ${fmtDate(ev.fecha)}</small>${decisionChip(ev.decision)}${revisionChip(ev.revision)}${ev.decision === 'espera' && diasEnEspera(ev, todayISO()) != null ? html`<small class="ev-espera-dias ${esperaVencida(ev, todayISO()) ? 'is-vencida' : ''}">hace ${diasEnEspera(ev, todayISO())} días</small>` : ''}</header>
    ${barraPuntaje(p, { chica: true })}
    <p class="ev-notas small">${CRITERIOS.map(([k, l]) => html`<span>${l}: <b>${ev[k] || '–'}</b></span>`)}</p>
    ${ev.categoria_sugerida || ev.motivo || ev.remuneracion_pretendida ? html`<p class="ev-notas small">${ev.categoria_sugerida ? html`<span>Nivel sugerido: <b>${ev.categoria_sugerida}</b></span>` : ''}${ev.motivo ? html`<span>Motivo: <b>${ev.motivo}</b></span>` : ''}${ev.remuneracion_pretendida ? html`<span>Remuneración bruta pretendida: <b>${fmtMoney(ev.remuneracion_pretendida)}</b>${salarioEstado(ev)}</span>` : ''}</p>` : ''}
    ${ev.referir_sector ? html`<p class="ev-referido small"><b>${referidoTxt(ev)}</b> <span class="muted">· ${REFERIDO[ev.referido_estado] || ''}</span></p>
      ${auditar && ev.referido_estado === 'pendiente' ? html`<div class="ev-auditar"><button type="button" class="btn btn--sm btn--primary" data-ref-gestionar="${ev.id}">Crear nueva entrevista</button><button type="button" class="btn btn--sm" data-ref-descartar="${ev.id}">Descartar referencia</button></div>` : ''}` : ''}
    ${(ev.etiquetas || []).length ? html`<p>${ev.etiquetas.map((t) => html`<span class="chip chip--sm">${t}</span>`)}</p>` : ''}
    ${ev.comentario ? html`<p class="ev-coment">${ev.comentario}</p>` : ''}
    ${ev.revisado_nombre ? html`<p class="small muted">Revisó ${ev.revisado_nombre}${ev.revisado_at ? ` el ${fmtDate(String(ev.revisado_at).slice(0, 10))}` : ''}</p>` : ''}
    ${auditar && ev.revision === 'pendiente' ? html`<div class="ev-auditar">
      <button type="button" class="btn btn--primary btn--sm" data-ev-revisar="confirmada" data-ev-id="${ev.id}">${ev.decision === 'rechazado' ? 'Confirmar y cancelar candidato' : 'Confirmar y avanzar'}</button>
      <button type="button" class="btn btn--sm" data-ev-revisar="desestimada" data-ev-id="${ev.id}">No confirmar</button></div>` : ''}
  </article>`;
}

// Formulario de la evaluación propia. recomendar: muestra la recomendación (entrevistador).
export function evaluacionPane(mia, { otros = [], titulo = '', recomendar = false, puedeRecomendar = true, remuneracion = false, referir = null, deRRHH = [], candidato = null, soloVer = false } = {}) {
  const ev = mia || {};
  const todas = [...otros, ...(mia ? [mia] : [])];
  const bloqueada = ev.revision === 'confirmada' || ev.revision === 'desestimada';
  // Solo lectura (Laborales): únicamente las tarjetas de las evaluaciones, sin formulario propio.
  if (soloVer) return html`<div class="ev-pane">
    ${todas.length ? html`<section class="ev-otras">
      <div class="ev-total">${barraPuntaje(puntajeGrupo(todas))}</div>
      ${todas.map((o) => tarjetaEval(o))}
    </section>` : html`<p class="muted vacio">Todavía no hay evaluaciones cargadas para este candidato.</p>`}
  </div>`;
  return html`<div class="ev-pane">
    ${otros.length ? html`<section class="ev-otras">
      <div class="ev-total">${barraPuntaje(puntajeGrupo(todas))}</div>
      ${otros.map((o) => tarjetaEval(o, { auditar: true }))}
    </section>` : ''}
    ${deRRHH.length ? html`<section class="ev-otras"><h3 class="ev-tit">${deRRHH.length === 1 ? 'Entrevista de RRHH' : 'Entrevistas de RRHH'}</h3>${deRRHH.map((o) => tarjetaEval(o))}</section>` : ''}
    ${titulo ? html`<h3 class="ev-tit">${titulo}</h3>` : ''}
    <div class="ev-total" data-ev-total>${barraPuntaje(puntaje(ev))}</div>
    ${ev.fecha ? html`<p class="ev-quien small muted">Última actualización: ${fmtDate(ev.fecha)}</p>` : ''}
    <div class="ev-criterios">
      ${CRITERIOS.map(([k, label]) => html`<fieldset class="ev-fila"><legend>${label}</legend>
        <div class="ev-escala" role="radiogroup" aria-label="${label}">
          <label class="ev-op ev-op--nada"><input type="radio" name="ev_${k}" value="" ${raw(ev[k] ? '' : 'checked')}><span>–</span></label>
          ${[1, 2, 3, 4, 5].map((n) => html`<label class="ev-op"><input type="radio" name="ev_${k}" value="${n}" ${raw(ev[k] === n ? 'checked' : '')}><span>${n}</span></label>`)}
        </div></fieldset>`)}
    </div>
    <fieldset class="ev-fila ev-fila--tags"><legend>Observaciones rápidas</legend>
      <div class="checks">${ETIQUETAS.map((t) => html`<label class="check chip-check"><input type="checkbox" name="ev_tag" value="${t}" ${raw((ev.etiquetas || []).includes(t) ? 'checked' : '')}> ${t}</label>`)}</div>
    </fieldset>
    <fieldset class="ev-fila ev-fila--tags"><legend>Nivel sugerido (convenio de petroleros)</legend>
      <div class="checks">
        <label class="check chip-check"><input type="radio" name="ev_cat" value="" ${raw(ev.categoria_sugerida ? '' : 'checked')}> Sin sugerir</label>
        ${CATEGORIAS.map((t) => html`<label class="check chip-check"><input type="radio" name="ev_cat" value="${t}" ${raw(ev.categoria_sugerida === t ? 'checked' : '')}> ${t}</label>`)}</div>
    </fieldset>
    ${remuneracion ? camposSalario(ev, candidato) : ''}
    <label class="field field--wide"><span>Comentarios del entrevistador</span><textarea name="ev_comentario" rows="4">${ev.comentario || ''}</textarea></label>
    ${recomendar ? html`<fieldset class="ev-fila ev-fila--tags me-decision"><legend>Semáforo</legend>
      ${puedeRecomendar && !bloqueada ? html`<div class="checks semaforo-op">
        <label class="check chip-check"><input type="radio" name="ev_dec" value="" ${raw(ev.decision ? '' : 'checked')}> Sin definir</label>
        <label class="check chip-check chip-check--ok"><input type="radio" name="ev_dec" value="aprobado" ${raw(ev.decision === 'aprobado' ? 'checked' : '')}><i class="semaforo semaforo--ok"></i> Avanza</label>
        <label class="check chip-check chip-check--espera"><input type="radio" name="ev_dec" value="espera" ${raw(ev.decision === 'espera' ? 'checked' : '')}><i class="semaforo semaforo--espera"></i> En espera</label>
        <label class="check chip-check chip-check--no"><input type="radio" name="ev_dec" value="rechazado" ${raw(ev.decision === 'rechazado' ? 'checked' : '')}><i class="semaforo semaforo--no"></i> No continúa</label>
      </div>
      <label class="field me-motivo" ${raw(ev.decision === 'rechazado' ? '' : 'hidden')}><span>Motivo</span><select name="ev_motivo">${MOTIVOS.map((m) => html`<option value="${m}" ${raw(ev.motivo === m ? 'selected' : '')}>${m}</option>`)}</select></label>
      ${revisionChip(ev.revision)}`
      : html`<p>${decisionChip(ev.decision)}${revisionChip(ev.revision)}${!ev.decision ? html`<span class="muted">Sin definir</span>` : ''}</p>`}
    </fieldset>` : ''}
    ${referir ? html`<fieldset class="ev-fila ev-fila--tags ev-referir"><legend>Referir a otro puesto</legend>
      ${ev.referido_estado === 'gestionado' ? html`<p><b>${referidoTxt(ev)}</b> <span class="muted">· ${REFERIDO.gestionado}</span></p>` : html`<div class="ev-ref-campos">
        <label class="field"><span>Sector</span><select name="ev_ref_sector"><option value="">No referir</option>${referir.sectores.map((s) => html`<option value="${s}" ${raw(norm(ev.referir_sector) === norm(s) ? 'selected' : '')}>${s}</option>`)}</select></label>
        <label class="field ev-ref-sub" ${raw(subsectoresDe(ev.referir_sector).length ? '' : 'hidden')}><span>Especialidad</span><select name="ev_ref_sub"><option value="">Sin especificar</option>${subsectoresDe(ev.referir_sector || 'Mantenimiento').map((s) => html`<option value="${s}" ${raw(ev.referir_subsector === s ? 'selected' : '')}>${s}</option>`)}</select></label>
        ${ev.referido_estado ? html`<p class="small muted">${REFERIDO[ev.referido_estado]}</p>` : ''}</div>`}
    </fieldset>` : ''}
  </div>`;
}

// Valores crudos del formulario (los radios no pasan bien por formData)
// Especialidades de un sector (hoy solo Mantenimiento las tiene)
export const subsectoresDe = (sector) => (norm(sector) === 'mantenimiento' ? SUBSECTORES : []);

export function leerEvaluacion(form) {
  const v = Object.fromEntries(CRITERIOS.map(([k]) => [k, form.querySelector(`input[name="ev_${k}"]:checked`)?.value || null]));
  v.etiquetas = [...form.querySelectorAll('input[name="ev_tag"]:checked')].map((i) => i.value);
  v.comentario = form.querySelector('[name="ev_comentario"]')?.value || '';
  v.categoria_sugerida = form.querySelector('input[name="ev_cat"]:checked')?.value || null;
  const dec = form.querySelector('input[name="ev_dec"]:checked');
  if (dec) { v.decision = dec.value || null; v.motivo = v.decision === 'rechazado' ? form.querySelector('[name="ev_motivo"]')?.value || null : null; }
  const remu = form.querySelector('[name="ev_remu"]');
  if (remu) { v.remuneracion_pretendida = remu.value; v.puesto_convenio = form.querySelector('[name="ev_pconv"]')?.value || null; v.diagrama = form.querySelector('[name="ev_diag"]')?.value || null; }
  const ref = form.querySelector('[name="ev_ref_sector"]');
  if (ref) { v.referir_sector = ref.value || null; v.referir_subsector = subsectoresDe(ref.value).length ? form.querySelector('[name="ev_ref_sub"]')?.value || null : null; }
  return v;
}

export function bindEvaluacion(root, form) {
  const total = root.querySelector('[data-ev-total]');
  if (!total) return;
  form.addEventListener('change', (e) => {
    if (e.target.name === 'ev_dec') { const m = root.querySelector('.me-motivo'); if (m) m.hidden = e.target.value !== 'rechazado'; }
    if (e.target.name === 'ev_ref_sector') { const sub = root.querySelector('.ev-ref-sub'); if (sub) sub.hidden = !subsectoresDe(e.target.value).length; }
    if (!String(e.target.name || '').startsWith('ev_')) return;
    total.innerHTML = String(barraPuntaje(puntaje(leerEvaluacion(form))));
  });
}

// Guarda (o borra) la evaluación propia. Devuelve true si hubo cambios.
export async function guardarEvaluacion(sb, candidateId, fila, previa) {
  if (fila === undefined || fila?.sinCambios) return false;
  if (fila === null) {
    const { error } = await sb.from('evaluaciones').delete().eq('id', previa.id);
    if (error) throw error;
    return true;
  }
  const datos = { actitud: fila.actitud, tecnico: fila.tecnico, experiencia: fila.experiencia, seguridad: fila.seguridad, etiquetas: fila.etiquetas, comentario: fila.comentario, categoria_sugerida: fila.categoria_sugerida, fecha: fila.fecha };
  if ('decision' in fila) { datos.decision = fila.decision; datos.motivo = fila.motivo; }
  if ('remuneracion_pretendida' in fila) { datos.remuneracion_pretendida = fila.remuneracion_pretendida; datos.puesto_convenio = fila.puesto_convenio || null; datos.diagrama = fila.diagrama || null; }
  if ('referir_sector' in fila) { datos.referir_sector = fila.referir_sector; datos.referir_subsector = fila.referir_subsector; }
  const { error } = previa?.id
    ? await sb.from('evaluaciones').update(datos).eq('id', previa.id)
    : await sb.from('evaluaciones').insert({ ...datos, candidate_id: candidateId });
  if (error) throw error;
  return true;
}

// Entrevista de RRHH: puesto de convenio, diagrama y remuneración pretendida con su referencia en vivo
function camposSalario(ev, c) {
  const s = c?._silla;
  const pcs = [...(state.puestosConvenio || [])].sort((a, b) => a.titulo.localeCompare(b.titulo) || ordenCategoria(a.categoria, b.categoria) || a.puesto.localeCompare(b.puesto, 'es'));
  const sel = ev.puesto_convenio || '';
  const grupo = (t, nombre) => html`<optgroup label="${nombre}">${pcs.filter((p) => p.titulo === t).map((p) => { const v = `${p.titulo}|${p.puesto}`; return html`<option value="${v}" ${raw(v === sel ? 'selected' : '')}>${p.categoria} · ${p.puesto}</option>`; })}</optgroup>`;
  const ref = c ? refCandidato(c, ev) : null;
  return html`<div class="ev-salario">
    <label class="field"><span>Puesto de convenio</span><select name="ev_pconv"><option value="">${s?.puesto_convenio ? `De la silla: ${s.puesto_convenio}` : s?.categoria ? `De la silla: categoría ${s.categoria}` : 'Sin definir'}</option>
      ${grupo('II', 'Título II · Mantenimiento y Producción')}${grupo('III', 'Título III · Servicios Especiales')}</select></label>
    <label class="field"><span>Diagrama</span><select name="ev_diag"><option value="">${s ? 'De la silla' : 'Sin definir'}</option>${DIAGRAMAS.map(([k, l]) => html`<option value="${k}" ${raw(ev.diagrama === k ? 'selected' : '')}>${l}</option>`)}</select></label>
    <label class="field ev-remu"><span>Remuneración bruta pretendida</span><input name="ev_remu" type="text" inputmode="numeric" value="${ev.remuneracion_pretendida ? fmtMoney(ev.remuneracion_pretendida) : ''}" placeholder="$" autocomplete="off"></label>
    <p class="ev-ref" data-ev-ref data-cand="${c?.id || ''}">${salarioChip(ev.remuneracion_pretendida, ref)}${refHtml(ref)}</p>
  </div>`;
}

// Recalcula la referencia mientras RRHH completa los campos
if (typeof document !== 'undefined' && !document._salBound) {
  document._salBound = true;
  const actualizar = (e) => {
    const f = e.target.closest?.('form'); const box = f?.querySelector('[data-ev-ref]');
    if (!box || !['ev_pconv', 'ev_diag', 'ev_remu'].includes(e.target.name)) return;
    const c = state.candidates.find((x) => x.id === box.dataset.cand);
    const n = Number(String(f.ev_remu.value || '').replace(/[^\d]/g, '')) || null;
    const ref = c ? refCandidato(c, { puesto_convenio: f.ev_pconv.value || null, diagrama: f.ev_diag.value || null }) : null;
    box.innerHTML = String(html`${salarioChip(n, ref)}${refHtml(ref)}`);
  };
  document.addEventListener('input', actualizar);
  document.addEventListener('change', actualizar);
}
