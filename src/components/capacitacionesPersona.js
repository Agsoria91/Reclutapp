// Capacitaciones de una persona (ficha de la Nómina, panel de la Evolución y ficha del candidato).
// RRHH busca por DNI y puede sumarla a un curso o corregir su asistencia, nota y resultado;
// el lector con permiso Dotación busca por la clave de la base (nunca recibe el DNI) y solo ve.
import './historialDotacion.css';
import { html, raw } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { nombreCurso, estadoVisible, ESTADO_TXT } from '../lib/capacitaciones.js';
import { fmtDate } from '../lib/format.js';
import { toast, confirmDialog } from './ui.js';

const TONO = { aprobado: 'dt-ok', desaprobado: 'dt-falta', 'en curso': 'dt-sobra' };
const pct = (v) => (v == null ? '' : `${String(v).replace('.', ',')} %`);
const nro = (v) => (v == null ? '' : String(v).replace('.', ','));
const ESTADOS = [['', 'Sin resultado (en curso si no terminó)'], ['asistio', 'Asistió'], ['aprobado', 'Aprobado'], ['desaprobado', 'Desaprobado'], ['ausente', 'Ausente'], ['baja', 'Baja del curso']];

async function leer(d, clave) {
  const { data, error } = await sb.from(clave ? 'capacitacion_cursantes_dotacion' : 'capacitacion_cursantes')
    .select('id, capacitacion_id, asistencia, nota, estado').eq(clave ? 'clave' : 'dni', d);
  if (error) throw error;
  return data || [];
}

export async function capacitacionesDe(dni, { clave } = {}) {
  const d = clave ? String(clave) : String(dni || '').replace(/\D/g, '');
  if (!d) return html`<p class="vacio">Sin DNI: no se pueden buscar sus capacitaciones.</p>`;
  const data = await leer(d, clave);
  if (!data.length) return html`<p class="vacio">Sin capacitaciones cargadas.</p>`;
  const { data: cursos, error } = await sb.from('capacitaciones').select('id, programa, nivel, edicion, fecha_inicio, fecha_fin')
    .in('id', [...new Set(data.map((c) => c.capacitacion_id))]);
  if (error) throw error;
  return listaHtml(data, cursos || [], false);
}

function listaHtml(data, cursos, editable) {
  const porId = new Map(cursos.map((c) => [c.id, c]));
  const filas = data.map((c) => ({ ...c, curso: porId.get(c.capacitacion_id) })).filter((c) => c.curso)
    .sort((a, b) => String(b.curso.fecha_inicio || '').localeCompare(String(a.curso.fecha_inicio || '')));
  if (!filas.length) return html`<p class="vacio">Sin capacitaciones cargadas.</p>`;
  return html`<ul class="cap-persona">${filas.map((c) => {
    const est = estadoVisible(c, c.curso);
    return html`<li><div><b>${nombreCurso(c.curso)}</b>
        <small class="muted">${[c.curso.fecha_inicio && fmtDate(c.curso.fecha_inicio), c.curso.fecha_fin && fmtDate(c.curso.fecha_fin)].filter(Boolean).join(' a ')}</small></div>
      <div class="cap-persona-res">${c.asistencia != null ? html`<span>Asistencia ${pct(c.asistencia)}</span>` : ''}${c.nota != null ? html`<span>Nota ${nro(c.nota)}</span>` : ''}
        <span class="dt-tag ${TONO[est] || ''}">${ESTADO_TXT[est] || est}</span>
        ${editable ? html`<button type="button" class="btn btn--ghost btn--sm" data-cp-editar="${c.id}">Editar</button>` : ''}</div></li>`;
  })}</ul>`;
}

// RRHH: lista editable con "Agregar a un curso".
async function montarEditable(box, d, nombre) {
  let form = null; // { id? , capacitacion_id, asistencia, nota, estado }
  const [data, { data: cursos, error }] = await Promise.all([leer(d), sb.from('capacitaciones').select('id, programa, nivel, edicion, fecha_inicio, fecha_fin').order('fecha_inicio', { ascending: false })]);
  if (error) throw error;
  const todos = cursos || [];
  const pintar = () => {
    const tiene = new Set(data.map((c) => c.capacitacion_id));
    const libres = todos.filter((c) => !tiene.has(c.id) || c.id === form?.capacitacion_id);
    box.innerHTML = String(html`${data.length ? listaHtml(data, todos, true) : html`<p class="muted small">Sin capacitaciones cargadas.</p>`}
      ${form ? html`<form class="mv-form cp-form">
          ${form.id ? html`<label class="mv-nota">Curso<input value="${nombreCurso(todos.find((c) => c.id === form.capacitacion_id) || {})}" disabled></label>`
            : html`<label class="mv-nota">Curso<select name="curso" required>${libres.map((c) => html`<option value="${c.id}">${nombreCurso(c)}</option>`)}</select></label>`}
          <label>Asistencia (%)<input name="asistencia" type="number" step="any" value="${form.asistencia ?? ''}"></label>
          <label>Nota (0 a 100)<input name="nota" type="number" step="any" value="${form.nota ?? ''}"></label>
          <label class="mv-nota">Resultado<select name="estado">${ESTADOS.map(([v, l]) => html`<option value="${v}" ${raw((form.estado || '') === v ? 'selected' : '')}>${l}</option>`)}</select></label>
          <div class="mv-botones">${form.id ? html`<button type="button" class="btn btn--danger-ghost btn--sm" data-cp="quitar">Quitar del curso</button><span class="spacer"></span>` : ''}
            <button type="button" class="btn btn--ghost btn--sm" data-cp="cancelar">Cancelar</button>
            <button type="submit" class="btn btn--primary btn--sm">${form.id ? 'Guardar' : 'Agregar'}</button></div>
        </form>`
        : todos.length > data.length ? html`<button type="button" class="btn btn--ghost btn--sm" data-cp="nuevo">Agregar a un curso</button>`
          : todos.length ? '' : html`<p class="muted small">Todavía no hay cursos: se crean en Dotación › Capacitaciones.</p>`}`);
    const f = box.querySelector('.cp-form');
    f?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const num = (k) => { const t = String(f[k].value ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };
      const dato = { asistencia: num('asistencia'), nota: num('nota'), estado: f.estado.value || null };
      const r = form.id ? await sb.from('capacitacion_cursantes').update(dato).eq('id', form.id)
        : await sb.from('capacitacion_cursantes').insert({ ...dato, capacitacion_id: f.curso.value, dni: d, nombre });
      if (r.error) { toast(r.error, 'error'); return; }
      toast(form.id ? 'Guardado.' : 'Agregado al curso.', 'ok');
      montarEditable(box, d, nombre);
    });
  };
  box.onclick = async (ev) => {
    const t = ev.target.closest('[data-cp],[data-cp-editar]'); if (!t) return;
    if (t.dataset.cp === 'nuevo') { form = {}; pintar(); return; }
    if (t.dataset.cp === 'cancelar') { form = null; pintar(); return; }
    if (t.dataset.cpEditar) { form = { ...data.find((c) => String(c.id) === t.dataset.cpEditar) }; pintar(); return; }
    if (t.dataset.cp === 'quitar') {
      if (!(await confirmDialog('¿Quitar a esta persona del curso?', { ok: 'Quitar', danger: true }))) return;
      const { error: e } = await sb.from('capacitacion_cursantes').delete().eq('id', form.id);
      if (e) { toast(e, 'error'); return; }
      toast('Quitado del curso.', 'ok'); montarEditable(box, d, nombre);
    }
  };
  pintar();
}

// Completa una caja con las capacitaciones. Con { editable: { nombre } } (solo RRHH) se pueden editar.
export async function llenarCapacitaciones(box, dni, opts = {}) {
  if (!box) return;
  try {
    const d = String(dni || '').replace(/\D/g, '');
    if (opts.editable && d) {
      const cont = document.createElement('div');
      box.replaceWith(cont);
      await montarEditable(cont, d, opts.editable.nombre || '');
      return;
    }
    box.outerHTML = String(await capacitacionesDe(dni, opts));
  } catch (err) { box.textContent = err.message; }
}
