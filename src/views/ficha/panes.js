// Pestañas de la ficha del candidato (Proceso y silla, Evaluación, Examen médico, Datos y CV)
// y piezas del proceso: entrevistas de la persona, línea de etapas y línea de tiempo.
import { html, raw } from '../../lib/html.js';
import { state } from '../../lib/store.js';
import { MOTIVOS } from '../../lib/motivos.js';
import { lineaDeTiempo, PASOS } from '../../lib/lineaTiempo.js';
import { todayISO } from '../../lib/format.js';
import { inicioProceso } from '../../lib/impacto.js';
import { SUBSECTORES } from '../../lib/evaluacion.js';
import { otrasEntrevistas } from '../../lib/entrevistasPersona.js';
import { evaluacionPane } from '../../components/evaluacion.js';
import { field, pickField } from '../../components/ui.js';
import { preingresoFields } from '../../components/ingreso.js';
import { examenFields } from '../../components/examen.js';

export const PESTANAS = [['proceso', 'Proceso y silla'], ['evaluacion', 'Evaluación'], ['medico', 'Examen médico'], ['datos', 'Datos y CV']];

// Si ya ingresó: su fila en la Nómina (por la ficha o por DNI).
export function nominaDe(c) {
  if (!c?.id) return null;
  const d = String(c.dni || '').replace(/\D/g, '');
  return (state.nomina || []).find((n) => n.candidate_id === c.id) || (d ? (state.nomina || []).find((n) => String(n.dni || '').replace(/\D/g, '') === d) : null) || null;
}

export function paneProceso(c, stageOpts) {
  return html`<div class="ficha-pane" data-pane="proceso">
    ${c.id ? etapasLinea(c) : ''}
    ${c.id && c.validacion_sindicato ? html`<p class="val-sind"><span aria-hidden="true">✓</span><span><b>Validado con el sindicato</b> el ${dm(c.validacion_sindicato)}${c.validacion_sindicato_por ? ` · ${c.validacion_sindicato_por}` : ''}</span></p>` : ''}
    ${state.isLaborales && c.id ? html`<div class="val-datos" aria-label="Datos para validación">
      <span><small class="muted">DNI</small> ${c.dni || '—'}</span>
      <span><small class="muted">Puesto de convenio</small> ${c._silla?.puesto_convenio || '—'}</span>
      <span><small class="muted">Categoría</small> ${c._silla?.categoria || '—'}</span>
      <span><small class="muted">Básico</small> ${c._silla?.basico != null ? '$ ' + Number(c._silla.basico).toLocaleString('es-AR') : '—'}</span>
    </div>` : ''}
    ${c.id ? html`<div class="seat-box">
      <div><span class="muted">Silla</span>
        <div class="seat-name">${c._silla ? html`${c._silla.puesto} <small class="muted">· ${c._silla.yacimiento} · ${c._silla.sector || ''}</small>` : html`<span class="muted">Sin silla asignada</span>`}</div>
      </div>
      <div class="seat-actions">
        ${c.stage !== 'cancelado' ? html`<button type="button" class="btn btn--primary" data-act="seat">${c._silla ? 'Cambiar de silla' : 'Sentar en una silla'}</button>
          <button type="button" class="btn" data-act="terna">Sumar a una terna</button>` : ''}
      </div>
      ${(c._ternas || []).filter((p) => p.candidate_id !== c.id).length ? html`<div class="field--wide small muted">También en la terna de:
        ${(c._ternas || []).filter((p) => p.candidate_id !== c.id).map((p) => html`<span class="chip">${p.puesto} · ${p.yacimiento}${p.candidato_nombre ? ` (principal: ${p.candidato_nombre})` : ''}</span>`)}</div>` : ''}
      ${entrevistasBox(c)}
    </div>
    ${nominaDe(c) ? html`<section class="nv-nom" id="cand-est"><h3 class="nv-sub">Historial en la estructura (SAP)</h3><div class="muted small">Cargando…</div></section>
      <section class="nv-nom" id="cand-mov"><h3 class="nv-sub">Movimientos</h3><div class="muted small">Cargando…</div></section>
      <section class="nv-nom" id="cand-cap"><h3 class="nv-sub">Capacitaciones</h3><div class="muted small">Cargando…</div></section>` : ''}` : ''}
    <div class="form-grid">
      ${field('Nombre y apellido', 'nombre', c.nombre, { required: true, span: 2 })}
      ${field('Etapa', 'stage', c.stage, { options: stageOpts, hint: c._silla ? 'Se refleja en su silla.' : '' })}
      ${pickField('Área', 'area', c.area, [state.candidates.map((x) => x.area), state.positions.map((x) => x.yacimiento)])}
      ${pickField('Servicio / Sector', 'servicio', c.servicio, state.candidates.map((x) => x.servicio))}
      ${pickField('Especialidad', 'subsector', c.subsector, [SUBSECTORES, state.candidates.map((x) => x.subsector)])}
      ${pickField('Posición', 'posicion', c.posicion, state.candidates.map((x) => x.posicion))}
      ${pickField('Procedencia', 'procedencia', c.procedencia, [state.candidates.map((x) => x.procedencia), state.positions.map((x) => x.procedencia)])}
      ${field('Familiar o conocido en EFiS', 'vinculo_interno', c.vinculo_interno, { span: 2 })}
      ${field('Autorización corporativa', 'autorizacion_corporativa', c.autorizacion_corporativa, { type: 'date' })}
      ${field('CV recibido', 'cv_recibido', c.cv_recibido, { type: 'date' })}
      ${field('En entrevista', 'en_entrevista', c.en_entrevista, { type: 'date' })}
      ${field('Validación RRLL', 'validacion_rrll', c.validacion_rrll, { type: 'date' })}
      ${field('Fecha de ingreso', 'fecha_ingreso', c.fecha_ingreso, { type: 'date' })}
      ${state.candidates.some((x) => 'fecha_baja' in x) ? field('Fecha de baja', 'fecha_baja', c.fecha_baja, { type: 'date', hint: 'Se completa sola al cancelar; corregila si la baja fue otro día.' }) : ''}
      <fieldset class="field--wide"><legend>Motivos de baja (si se cancela)</legend>
        <div class="checks">${MOTIVOS.map((m) => html`<label class="check"><input type="checkbox" name="motivo" value="${m}" ${raw(c.motivos_baja?.includes(m) ? 'checked' : '')}> ${m}</label>`)}</div>
      </fieldset>
      ${field('Comentarios', 'comentarios', c.comentarios, { type: 'textarea', span: 2 })}
    </div>
  </div>`;
}

export function paneEvaluacion(c, { soloVer = false } = {}) {
  return html`<div class="ficha-pane" data-pane="evaluacion" hidden>${(() => {
    const evs = c._evals || [];
    // Laborales: solo ve las evaluaciones cargadas (sin formulario propio ni remuneración).
    if (soloVer) return evaluacionPane(null, { otros: evs, titulo: 'Evaluaciones', soloVer: true });
    const uid = state.session?.user?.id;
    return evaluacionPane(evs.find((x) => x.evaluador === uid), { otros: evs.filter((x) => x.evaluador !== uid), titulo: evs.some((x) => x.evaluador !== uid) ? 'Mi evaluación' : '', remuneracion: true, candidato: c });
  })()}</div>`;
}

export function paneMedico(c) {
  return html`<div class="ficha-pane" data-pane="medico" hidden><div class="form-grid">${examenFields(c)}</div></div>`;
}

export function paneDatos(c) {
  return html`<div class="ficha-pane" data-pane="datos" hidden>
    ${c.id ? html`<div class="cv-box">
      <span class="muted">CV</span>
      ${c.cv_path ? html`<button type="button" class="btn btn--ghost" data-act="cv-open">Ver CV</button>
        <button type="button" class="btn btn--ghost" data-act="cv-del">Quitar</button>` : html`<span class="muted">No hay CV cargado.</span>`}
      <label class="btn">${c.cv_path ? 'Reemplazar' : 'Subir CV'}<input type="file" id="cv-file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" hidden></label>
      <small class="muted">PDF, Word o imagen · hasta 10 MB · solo visible para RRHH</small>
    </div>` : ''}
    <div class="form-grid">${preingresoFields(c)}</div>
  </div>`;
}

// Pestaña CV para Laborales: solo ver el adjunto (sin subir, reemplazar ni quitar).
export function cvPaneVer(c) {
  return html`<div class="ficha-pane" data-pane="cv" hidden>
    <div class="cv-box">
      <span class="muted">CV</span>
      ${c.cv_path
    ? html`<button type="button" class="btn btn--ghost" data-act="cv-open">Ver CV</button>`
    : html`<span class="muted">No hay CV cargado.</span>`}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Varias entrevistas de la misma persona (vinculadas por DNI)
// ---------------------------------------------------------------------------
function entrevistasBox(c) {
  const otras = otrasEntrevistas(c);
  return html`<div class="ent-fila">
    <span class="muted">Entrevistas</span>
    <span class="ent-lista">
      <span class="chip is-actual">${[c.area, c.servicio].filter(Boolean).join(' · ') || c.posicion || 'Esta entrevista'} · ${state.stageMap[c.stage]?.label || c.stage}</span>
      ${otras.map((x) => html`<button type="button" class="chip" data-otra-ent="${x.id}">${[x.area, x.servicio].filter(Boolean).join(' · ') || x.posicion || 'Entrevista'} · ${state.stageMap[x.stage]?.label || x.stage}</button>`)}
    </span>
    <button type="button" class="btn btn--sm" data-act="nueva-ent">＋ Nueva entrevista</button>
  </div>`;
}

// Línea de etapas de la ficha, con la fecha real de cada paso y los días entre uno y otro
// (una sola línea: reemplaza a la barra de etapas + línea de tiempo). Clic en una etapa la elige
// (se guarda con "Guardar"). El total cuenta el proceso desde la entrevista o la primera silla.
const ETAPAS_LINEA = () => state.stages.filter((x) => !['sin_candidato', 'cancelado'].includes(x.code));
const dm = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
function etapasLinea(c) {
  const lt = lineaDeTiempo(c, { hoy: todayISO(), stageMap: state.stageMap, inicio: inicioProceso(c, state.historial || []) });
  const porEtapa = new Map(PASOS.map(([campo, , etapa]) => [etapa, lt.pasos.find((p) => p.campo === campo)]));
  const fecha = (p) => (!p?.fecha ? '' : p.estado === 'programado' ? `Prog. ${dm(p.fecha)}` : dm(p.fecha));
  const cerrado = c.stage === 'cancelado' ? 'hasta la baja' : lt.cerrado ? 'hasta el ingreso' : 'a hoy';
  return html`<div class="etapas-tit"><span>Proceso</span>${lt.total != null ? html`<small><b>${lt.total} ${lt.total === 1 ? 'día' : 'días'}</b> de proceso ${cerrado}</small>` : ''}</div>
    <ol class="etapas" aria-label="Etapas">${ETAPAS_LINEA().map((x) => {
      const p = porEtapa.get(x.code);
      const d = p?.dias != null && p.campo !== 'en_entrevista' ? p.dias : null; // CV → entrevista no es proceso
      return html`<li>${d != null ? html`<em class="etapa-dias" title="Días desde el paso anterior">${d} d</em>` : ''}<button type="button" data-etapa="${x.code}" title="Pasar a ${x.label}">
      <i aria-hidden="true"></i><span>${x.label}</span>${fecha(p) ? html`<small>${fecha(p)}</small>` : ''}</button></li>`;
    })}
    <li class="etapa-cancel"><button type="button" data-etapa="cancelado"><i aria-hidden="true"></i><span>Cancelado</span>${c.fecha_baja ? html`<small>${dm(c.fecha_baja)}</small>` : ''}</button></li></ol>
`;
}
export function marcarEtapas(root, code) {
  const orden = ETAPAS_LINEA().map((x) => x.code);
  const idx = orden.indexOf(code);
  root.querySelectorAll('.etapas [data-etapa]').forEach((b) => {
    const i = orden.indexOf(b.dataset.etapa);
    const li = b.parentElement;
    li.classList.toggle('is-hecha', code !== 'cancelado' && i >= 0 && i < idx);
    li.classList.toggle('is-actual', b.dataset.etapa === code);
  });
  root.querySelector('.etapas')?.classList.toggle('is-cancelado', code === 'cancelado');
}