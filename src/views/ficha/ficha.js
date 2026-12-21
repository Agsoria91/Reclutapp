// Ficha del candidato (solo RRHH): arma el panel con sus pestañas y conecta las acciones.
// Piezas: cabecera.js (encabezado y próximo paso), panes.js (pestañas), guardar.js (grabar),
// reglas puras en src/lib/fichaReglas.js.
import { html } from '../../lib/html.js';
import { state, loadAll, set } from '../../lib/store.js';
import { sb } from '../../lib/supabase.js';
import { todayISO } from '../../lib/format.js';
import { SUBSECTORES } from '../../lib/evaluacion.js';
import { CAMPOS_PERSONA, cvCompartido, yaCargado } from '../../lib/entrevistasPersona.js';
import { bindEvaluacion } from '../../components/evaluacion.js';
import { openDrawer, closeDrawer, toast, formData, field, confirmDialog, toastDeshacer, pickField } from '../../components/ui.js';
import { openAvisoDrawer } from '../../components/avisos.js';
import { bindExamen } from '../../components/examen.js';
import { openAssignFromCandidate } from '../asignar.js';
import { cabeceraFicha, proximoPasoBar } from './cabecera.js';
import { PESTANAS, paneProceso, paneEvaluacion, paneMedico, paneDatos, cvPaneVer, marcarEtapas, nominaDe } from './panes.js';
import { bindGuardar } from './guardar.js';

// `volver`: si se abrió desde otra pantalla (p. ej. la silla), a dónde volver al terminar.
export function openCandidate(id, { volver, pane, lista } = {}) {
  const c = id ? state.candidates.find((x) => x.id === id) : { stage: 'cv_recibido', cv_recibido: todayISO(), motivos_baja: [] };
  if (!c) return;
  const stageOpts = state.stages.filter((s) => s.code !== 'sin_candidato').map((s) => [s.code, s.label]);
  const iNav = id && lista?.length > 1 ? lista.indexOf(id) : -1;
  const nav = iNav >= 0 ? { i: iNav, n: lista.length } : null;
  const siguienteId = nav && iNav < lista.length - 1 ? lista[iNav + 1] : null;
  // Laborales: ficha de solo lectura con nombre, proceso/avances y entrevistas (sin examen médico,
  // datos personales, CV ni acciones de edición).
  const soloVer = !!state.isLaborales;
  // Laborales ve Proceso, Evaluación y, si el candidato tiene CV cargado, una pestaña CV (solo ver).
  const pestanas = soloVer
    ? [...PESTANAS.filter(([k]) => k === 'proceso' || k === 'evaluacion'), ...(c.id && c.cv_path ? [['cv', 'CV']] : [])]
    : PESTANAS;

  const root = openDrawer(html`
    ${volver ? html`<button type="button" class="btn btn--ghost btn--sm volver-silla" data-act="volver">← Volver a la silla</button>` : ''}
    ${c.id ? proximoPasoBar(c, { soloVer }) : ''}
    <nav class="ficha-tabs" role="tablist" aria-label="Secciones de la ficha">
      ${pestanas.map(([k, t], i) => html`<button type="button" role="tab" class="ficha-tab ${i === 0 ? 'is-on' : ''}" data-pane-tab="${k}" aria-selected="${i === 0}">${t}</button>`)}
    </nav>
    ${c.id ? '' : html`<div class="dup-aviso" hidden></div>`}
    <form id="cand-form" class="ficha-form">
      ${paneProceso(c, stageOpts)}
      ${paneEvaluacion(c, { soloVer })}
      ${soloVer ? (c.id && c.cv_path ? cvPaneVer(c) : '') : html`${paneMedico(c)}${paneDatos(c)}`}
      <div class="form-actions ficha-acciones">
        ${c.id && !soloVer ? html`<button type="button" class="btn btn--danger-ghost" data-act="delete">Eliminar</button>` : ''}
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        ${siguienteId && !soloVer ? html`<button type="submit" class="btn btn--ghost" data-siguiente="${siguienteId}">Guardar y siguiente</button>` : ''}
        ${soloVer ? '' : html`<button type="submit" class="btn btn--primary">Guardar</button>`}
      </div>
    </form>
  `, { title: c.id ? c.nombre : 'Nuevo candidato', cabecera: c.id ? cabeceraFicha(c, nav) : null, wide: true, modificado: c.id && !soloVer ? c : null });

  const enNomina = nominaDe(c);
  if (enNomina) {
    const pintarEst = () => import('../../components/historialDotacion.js').then(async ({ historialDe }) => {
      const box = root.querySelector('#cand-est > :not(h3)'); if (!box) return;
      try { box.outerHTML = String(await historialDe(enNomina.dni)); } catch (err) { box.textContent = err.message; }
    });
    pintarEst();
    import('../../components/movimientosPersona.js').then(({ montarMovimientos }) => montarMovimientos(root.querySelector('#cand-mov div'), enNomina.dni, { alCambiar: pintarEst }));
    import('../../components/capacitacionesPersona.js').then(({ llenarCapacitaciones }) => llenarCapacitaciones(root.querySelector('#cand-cap div'), enNomina.dni, { editable: { nombre: enNomina.nombre } }));
  }
  const form = root.querySelector('#cand-form');
  const verPane = (k) => {
    root.querySelectorAll('.ficha-pane').forEach((p) => { p.hidden = p.dataset.pane !== k; });
    root.querySelectorAll('[data-pane-tab]').forEach((b) => { const on = b.dataset.paneTab === k; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
  };
  root.querySelector('.ficha-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-pane-tab]'); if (b) verPane(b.dataset.paneTab); });
  // anterior / siguiente: botones del encabezado y flechas del teclado (fuera de los campos)
  const paneActual = () => root.querySelector('.ficha-tab.is-on')?.dataset.paneTab;
  const irA = async (paso) => {
    const otro = nav && lista[iNav + paso];
    if (!otro || !state.candidates.some((x) => x.id === otro)) return;
    if (root.dataset.sucio && !(await confirmDialog('Hay cambios sin guardar. ¿Pasar a otro candidato igual?', { ok: 'Descartar cambios', cancel: 'Seguir editando', danger: true }))) return;
    closeDrawer(); openCandidate(otro, { lista, pane: paneActual(), volver });
  };
  if (nav) {
    root.querySelector('.fh-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (b) irA(Number(b.dataset.nav)); });
    root.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
      if (e.target.closest('input, select, textarea, [contenteditable="true"], [role="tablist"]')) return;
      e.preventDefault(); irA(e.key === 'ArrowRight' ? 1 : -1);
    });
  }
  root.querySelector('[data-ir-pane]')?.addEventListener('click', (e) => { verPane(e.currentTarget.dataset.irPane); root.querySelector('.ficha-tabs').scrollIntoView({ block: 'nearest' }); });
  if (!soloVer) bindEvaluacion(root, form);
  if (pane) verPane(pane);
  // un dato inválido en otra pestaña: mostrar esa pestaña para poder corregirlo
  form.addEventListener('invalid', (e) => { const p = e.target.closest('.ficha-pane'); if (p?.hidden) verPane(p.dataset.pane); }, true);
  root.querySelector('.etapas')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-etapa]'); if (!b) return;
    form.elements.stage.value = b.dataset.etapa;
    marcarEtapas(root, b.dataset.etapa);
  });
  form.elements.stage.addEventListener('change', () => marcarEtapas(root, form.elements.stage.value));
  if (!soloVer) {
    bindGuardar({ root, form, c, lista, volver, paneActual, abrir: openCandidate });
    bindExamen(root);
  }
  // candidato nuevo: avisar al instante si el DNI ya está cargado
  const dupBox = root.querySelector('.dup-aviso');
  if (dupBox) {
    const etq = (x) => [[x.area, x.servicio].filter(Boolean).join(' · ') || x.posicion, state.stageMap[x.stage]?.label].filter(Boolean).join(' · ');
    form.elements.dni?.addEventListener('input', () => {
      const { fichas, nomina } = yaCargado(form.elements.dni.value);
      dupBox.hidden = !fichas.length && !nomina.length;
      dupBox.innerHTML = String(html`
        ${fichas.length ? html`<p><b>Esta persona ya está cargada:</b> ${fichas[0].nombre}. Se va a guardar como una entrevista más y se completan sus datos personales.</p>
          <div class="dup-lista">${fichas.map((x) => html`<button type="button" class="chip" data-dup="${x.id}">${etq(x)}</button>`)}</div>` : ''}
        ${nomina.length ? html`<p><b>Figura en la nómina activa</b>${nomina[0].yacimiento ? ` (${nomina[0].yacimiento}${nomina[0].sector ? ' · ' + nomina[0].sector : ''})` : ''}.</p>` : ''}`);
    });
    dupBox.addEventListener('click', (e) => { const b = e.target.closest('[data-dup]'); if (b) { closeDrawer(); openCandidate(b.dataset.dup); } });
  }
  form.addEventListener('change', () => marcarEtapas(root, form.elements.stage.value));
  marcarEtapas(root, c.stage);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aviso-open]'); if (b) openAvisoDrawer(b.dataset.avisoOpen);
    if (volver && e.target.closest('[data-act="volver"]')) { closeDrawer(); volver(); }
  });
  root.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'seat') { closeDrawer(); openAssignFromCandidate(c); }
    if (act === 'terna') { closeDrawer(); openAssignFromCandidate(c, { mode: 'terna' }); }
    if (act === 'nueva-ent') { closeDrawer(); nuevaEntrevista(c); }
    const otra = e.target.closest('[data-otra-ent]');
    if (otra) { closeDrawer(); openCandidate(otra.dataset.otraEnt); }
    if (act === 'cv-open') {
      const { data, error } = await sb.storage.from('cvs').createSignedUrl(c.cv_path, 120);
      if (error) return toast(error.message, 'error');
      window.open(data.signedUrl, '_blank', 'noopener');
    }
    if (act === 'cv-del') {
      if (!(await confirmDialog('¿Quitar el CV de este candidato?', { ok: 'Quitar', danger: true }))) return;
      if (!cvCompartido(c.cv_path, c.id)) await sb.storage.from('cvs').remove([c.cv_path]);
      const { error } = await sb.from('candidates').update({ cv_path: null }).eq('id', c.id);
      if (error) return toast(error.message, 'error');
      toast('CV quitado', 'ok'); closeDrawer(); loadAll({ silent: true });
    }
    if (act === 'delete') {
      // se borra recién si no se toca "Deshacer"
      closeDrawer();
      set({ candidates: state.candidates.filter((x) => x.id !== c.id) });
      toastDeshacer(`${c.nombre} eliminado`, () => loadAll({ silent: true }), {
        alVencer: async () => {
          if (c.cv_path && !cvCompartido(c.cv_path, c.id)) await sb.storage.from('cvs').remove([c.cv_path]);
          const { error } = await sb.from('candidates').delete().eq('id', c.id);
          if (error) { toast(error.message, 'error'); }
          loadAll({ silent: true });
        },
      });
    }
  });

  root.querySelector('#cv-file')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast('El archivo supera 10 MB', 'error');
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${c.id}/${Date.now()}.${ext}`;
    toast('Subiendo CV…');
    const up = await sb.storage.from('cvs').upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) return toast(up.error.message, 'error');
    const { error } = await sb.from('candidates').update({ cv_path: path }).eq('id', c.id);
    if (error) return toast(error.message, 'error');
    if (c.cv_path && !cvCompartido(c.cv_path, c.id)) await sb.storage.from('cvs').remove([c.cv_path]);
    toast('CV guardado', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    openCandidate(c.id);
  });
}

export function nuevaEntrevista(c, pre = {}) {
  if (!String(c.dni || '').replace(/\D/g, '')) {
    toast('Cargá el DNI en la ficha para vincular las entrevistas de la persona.', 'error');
    openCandidate(c.id);
    return;
  }
  const root = openDrawer(html`<form id="ent-form" class="form-grid">
      ${pickField('Área', 'area', pre.area || '', [state.candidates.map((x) => x.area), state.positions.map((x) => x.yacimiento)])}
      ${pickField('Servicio / Sector', 'servicio', pre.servicio || '', state.candidates.map((x) => x.servicio))}
      ${pickField('Especialidad', 'subsector', pre.subsector || '', [SUBSECTORES, state.candidates.map((x) => x.subsector)])}
      ${pickField('Posición', 'posicion', c.posicion, state.candidates.map((x) => x.posicion))}
      ${field('En entrevista', 'en_entrevista', pre.en_entrevista === undefined ? todayISO() : pre.en_entrevista, { type: 'date' })}
      ${field('Comentarios', 'comentarios', pre.comentarios || '', { type: 'textarea', span: 2 })}
      <div class="form-actions field--wide">
        <span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-act="volver-ent">Cancelar</button>
        <button type="submit" class="btn btn--primary">Crear entrevista</button>
      </div>
    </form>`, { title: `Nueva entrevista · ${c.nombre}` });
  root.querySelector('[data-act="volver-ent"]').addEventListener('click', () => { closeDrawer(); openCandidate(c.id); });
  root.querySelector('#ent-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    if (!f.area && !f.servicio) return toast('Indicá el área o el sector de la entrevista', 'error');
    const data = Object.fromEntries(CAMPOS_PERSONA.map((k) => [k, c[k] ?? null]));
    Object.assign(data, f, {
      stage: f.en_entrevista ? 'entrevista' : 'cv_recibido',
      cv_recibido: c.cv_recibido || todayISO(), cv_path: c.cv_path || null, motivos_baja: [],
      cancelado: false, entrevista_ok: false, listo_ingreso: false,
    });
    const btn = e.submitter; btn.disabled = true;
    const { data: nuevo, error } = await sb.from('candidates').insert(data).select('id').single();
    btn.disabled = false;
    if (error) return toast(error.message, 'error');
    if (pre.onCreado) { try { await pre.onCreado(nuevo.id); } catch (err) { toast(err.message || String(err), 'error'); } }
    toast('Entrevista creada', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    openCandidate(nuevo.id);
  });
}

