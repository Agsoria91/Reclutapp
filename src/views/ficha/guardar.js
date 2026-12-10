// Guardado de la ficha del candidato: etapa sugerida por las fechas, autorización corporativa,
// confirmaciones antes de grabar, Deshacer y lo que se ofrece después (aviso, siguiente, volver).
import { state, loadAll, stageOrder } from '../../lib/store.js';
import { sb } from '../../lib/supabase.js';
import { todayISO, fmtDate } from '../../lib/format.js';
import { armarEvaluacion } from '../../lib/evaluacion.js';
import { otrasEntrevistas, sigueEnOtroProceso, CAMPOS_PERSONA, yaCargado } from '../../lib/entrevistasPersona.js';
import {
  etapaPorFechas, fechasPosteriores, banderas, completarDesdeFicha, previstoParaConfirmar, cambiosDePersona,
  tieneVinculo, bloqueaPorAutorizacion, ETAPA_AUTORIZACION,
} from '../../lib/fichaReglas.js';
import { leerEvaluacion, guardarEvaluacion } from '../../components/evaluacion.js';
import { closeDrawer, toast, formData, confirmDialog, toastDeshacer } from '../../components/ui.js';
import { openAvisoDrawer, avisarCambioDeEtapa, tipoTurno } from '../../components/avisos.js';
import { celebrate } from '../posiciones.js';

const HITO_CAMPOS = ['en_entrevista', 'validacion_rrll', 'epo', 'aptitud_recibida', 'aptitud', 'fecha_ingreso', 'interconsulta', 'interconsulta_cierre'];

// Campo "Autorización corporativa": visible con vínculo cargado y obligatorio si la etapa lo pide.
// Quien ya estaba en Próximo ingreso o después no se frena (la base aplica la misma regla).
function bindAutorizacion(form, c) {
  const vinc = form.elements.vinculo_interno;
  const aut = form.elements.autorizacion_corporativa;
  if (!vinc || !aut) return () => {};
  const yaEstaba = !!c.id && c.stage !== 'cancelado' && stageOrder(c.stage) >= stageOrder(ETAPA_AUTORIZACION);
  const actualizar = () => {
    const v = { vinculo_interno: vinc.value, autorizacion_corporativa: aut.value, stage: form.elements.stage.value };
    aut.closest('label').style.display = !tieneVinculo(v) && !aut.value ? 'none' : '';
    aut.required = !yaEstaba && tieneVinculo(v) && stageOrder(v.stage) >= stageOrder(ETAPA_AUTORIZACION) && v.stage !== 'cancelado';
  };
  form.addEventListener('input', actualizar);
  form.addEventListener('change', actualizar);
  // la etapa también cambia sin evento (línea de etapas, sugerencia por fechas): revisar antes de validar
  form.querySelectorAll('[type=submit]').forEach((b) => b.addEventListener('click', actualizar));
  actualizar();
  return actualizar;
}

// Si se corrigen datos de la persona, ofrecer pasarlos a sus otras entrevistas.
async function sincronizarPersona(c, data) {
  const otras = otrasEntrevistas(c);
  if (!otras.length) return;
  const cambios = cambiosDePersona(c, data, CAMPOS_PERSONA);
  if (!Object.keys(cambios).length) return;
  if (!(await confirmDialog(`¿Actualizar también estos datos en sus otras ${otras.length === 1 ? 'entrevista' : `${otras.length} entrevistas`}?`, { ok: 'Actualizar' }))) return;
  const { error } = await sb.from('candidates').update(cambios).in('id', otras.map((x) => x.id));
  if (error) toast(error.message, 'error');
}

// ctx: { root, form, c, lista, volver, paneActual, abrir } — `abrir` es openCandidate (evita importarlo en círculo).
export function bindGuardar({ root, form, c, lista, volver, paneActual, abrir }) {
  const revisarAutorizacion = bindAutorizacion(form, c);

  // Fechas que mandan la etapa: se muestra al instante lo que la base va a aplicar.
  const hint = document.createElement('p');
  hint.className = 'note small field--wide';
  hint.hidden = true;
  form.querySelector('[name=stage]').closest('label').after(hint);
  form.addEventListener('change', (e) => {
    if (!HITO_CAMPOS.includes(e.target.name)) return;
    const sel = form.elements.stage;
    const v = Object.fromEntries(HITO_CAMPOS.map((n) => [n, form.elements[n]?.value || '']));
    const r = etapaPorFechas(v, sel.value, todayISO(), stageOrder);
    if (!r) return;
    sel.value = r.etapa;
    hint.textContent = r.motivo === 'interconsulta' ? 'Con la interconsulta abierta queda en "Examen Médico".'
      : r.motivo === 'no_apto' ? 'Con aptitud "No apto" queda en "Examen Médico" (no se cancela).'
      : `La etapa pasa a "${state.stageMap[r.etapa].label}" por la fecha cargada.${c._silla ? ' Se refleja en su silla.' : ''}`;
    hint.hidden = false;
    revisarAutorizacion();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let data = formData(form);
    data.motivos_baja = [...form.querySelectorAll('input[name="motivo"]:checked')].map((i) => i.value);
    delete data.motivo;
    Object.keys(data).filter((k) => k.startsWith('ev_')).forEach((k) => delete data[k]);
    const evPrevia = (c._evals || []).find((x) => x.evaluador === state.session?.user?.id) || null;
    const evFila = armarEvaluacion(leerEvaluacion(form), evPrevia, { hoy: todayISO() });
    Object.assign(data, banderas(data.stage, stageOrder));
    // respaldo de la validación del campo (p. ej. si el navegador no la aplicó)
    const yaEstaba = c.id && c.stage !== 'cancelado' && stageOrder(c.stage) >= stageOrder(ETAPA_AUTORIZACION);
    if (!yaEstaba && bloqueaPorAutorizacion(data, stageOrder)) {
      revisarAutorizacion();
      form.elements.autorizacion_corporativa?.reportValidity();
      return toast('Tiene un familiar o conocido en EFiS: cargá la fecha de autorización corporativa para pasar a próximo ingreso.', 'error');
    }
    // volver a una etapa anterior: ofrecer borrar las fechas de las etapas posteriores
    if (c.id && data.stage !== 'cancelado' && stageOrder(data.stage) < stageOrder(c.stage)) {
      const posteriores = fechasPosteriores(data, data.stage, stageOrder);
      if (posteriores.length && await confirmDialog(`Vuelve a "${state.stageMap[data.stage]?.label}". ¿Borro también ${posteriores.map(([, , l]) => l).join(', ')}?`, { ok: 'Borrar fechas', cancel: 'Dejarlas' })) {
        posteriores.forEach(([campo]) => { data[campo] = null; });
        if (posteriores.some(([campo]) => campo === 'aptitud_recibida')) data.aptitud = null;
      }
    }
    if (data.stage === 'cancelado' && c.stage !== 'cancelado' && sigueEnOtroProceso(c)) {
      const sigue = otrasEntrevistas(c).filter((x) => x.stage !== 'cancelado');
      toast(`Se cancela solo esta entrevista. Sigue en proceso para ${sigue.map((x) => x.servicio || x.area || x.posicion || 'otra entrevista').join(', ')}.`);
    }
    if (data.stage === 'cancelado' && c._silla &&
        !(await confirmDialog(`Al cancelar a ${c.nombre}, la silla "${c._silla.puesto}" queda libre. ¿Seguimos?`, { ok: 'Cancelar candidato', danger: true }))) return;
    // alta con un DNI que ya existe: misma persona, otra entrevista
    if (!c.id) {
      const { fichas } = yaCargado(data.dni);
      if (fichas.length) {
        const mismo = fichas.find((x) => x.stage !== 'cancelado' && state.stageMap[x.stage]?.es_activa && x.area === data.area && (x.servicio || '') === (data.servicio || ''));
        if (mismo && !(await confirmDialog(`${mismo.nombre} ya está en proceso para ${[mismo.area, mismo.servicio].filter(Boolean).join(' · ')}. ¿Guardar otra entrevista igual?`, { ok: 'Guardar igual', cancel: 'Volver' }))) return;
        data = completarDesdeFicha(data, fichas[0], CAMPOS_PERSONA);
      }
    }
    // llega a Próximo ingreso y la silla tiene fecha prevista: ofrecer confirmarla
    const prev = previstoParaConfirmar(c, data, todayISO());
    if (prev && await confirmDialog(`La silla tiene ingreso previsto el ${fmtDate(prev)}. ¿Lo confirmo como fecha de ingreso?`, { ok: 'Confirmar fecha', cancel: 'Todavía no' })) data.fecha_ingreso = prev;
    const prevSilla = c._silla?.ingreso_previsto;
    const fechaDesdePrevisto = c.id && prevSilla && data.fecha_ingreso === prevSilla && !c.fecha_ingreso ? c._silla.id : null;
    // para "Deshacer": valores anteriores y silla que se libera al cancelar
    const previo = c.id ? Object.fromEntries(Object.keys(data).map((k) => [k, c[k] ?? null])) : null;
    const sillaLiberada = c.id && data.stage === 'cancelado' && c.stage !== 'cancelado' && c._silla ? c._silla.id : null;
    const btn = e.submitter; btn.disabled = true;
    const { data: nuevo, error } = c.id ? await sb.from('candidates').update(data).eq('id', c.id) : await sb.from('candidates').insert(data).select('id').single();
    btn.disabled = false;
    if (error) return toast(error.message, 'error');
    if (c.id) await sincronizarPersona(c, data);
    try { await guardarEvaluacion(sb, c.id || nuevo?.id, evFila, evPrevia); } catch (err) { toast('No se pudo guardar la evaluación: ' + (err.message || err), 'error'); }
    const ingreso = data.stage === 'ingresado' && c.stage !== 'ingresado';
    if (c.id && !ingreso) {
      const cambio = data.stage !== c.stage ? `${c.nombre}: ${state.stageMap[data.stage]?.label || data.stage}` : 'Candidato guardado';
      toastDeshacer(cambio, async () => {
        const { error: e1 } = await sb.from('candidates').update(previo).eq('id', c.id);
        if (e1) throw e1;
        if (fechaDesdePrevisto) { const { error: e3 } = await sb.from('positions').update({ fecha_ingreso: null }).eq('id', fechaDesdePrevisto); if (e3) throw e3; }
        if (sillaLiberada) { const { error: e2 } = await sb.rpc('assign_candidate', { p_candidate: c.id, p_position: sillaLiberada, p_force: false }); if (e2) throw e2; }
        await loadAll({ silent: true });
      });
    } else toast(ingreso && c._silla ? '¡Ingreso confirmado! Se creó el legajo.' : 'Candidato guardado', 'ok');
    const siguiente = e.submitter?.dataset.siguiente;
    const paneSig = paneActual();
    closeDrawer();
    await loadAll({ silent: true });
    if (ingreso) celebrate();
    // turno nuevo o cambiado en una clínica con mensaje propio (p. ej. Synergys): ofrecer avisarle;
    // si cambió de etapa, ofrecer el aviso de la etapa
    const turnoNuevo = c.id && data.epo && (data.epo !== c.epo || (data.clinica || '') !== (c.clinica || '') || (data.turno_hora || '') !== (c.turno_hora || ''));
    const cAct = state.candidates.find((x) => x.id === c.id);
    if (turnoNuevo && cAct && tipoTurno(cAct)) openAvisoDrawer(c.id, { tipo: tipoTurno(cAct), motivo: `Turno cargado para el ${String(data.epo).split('-').reverse().join('/')}${data.turno_hora ? ` a las ${data.turno_hora} h` : ''}. ¿Le avisás?` });
    else if (c.id && data.stage !== c.stage) avisarCambioDeEtapa(c.id, c.stage);
    else if (siguiente && state.candidates.some((x) => x.id === siguiente)) abrir(siguiente, { lista, pane: paneSig, volver });
    else if (volver) volver();
  });
}
