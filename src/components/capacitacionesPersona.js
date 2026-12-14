// Capacitaciones de una persona (ficha de la Nómina y del candidato). RRHH busca por DNI;
// el lector con permiso Dotación, por la clave de la base (nunca recibe el DNI).
import './historialDotacion.css';
import { html } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { nombreCurso, estadoVisible, ESTADO_TXT } from '../lib/capacitaciones.js';
import { fmtDate } from '../lib/format.js';

const TONO = { aprobado: 'dt-ok', desaprobado: 'dt-falta', 'en curso': 'dt-sobra' };
const pct = (v) => (v == null ? '' : `${String(v).replace('.', ',')} %`);
const nro = (v) => (v == null ? '' : String(v).replace('.', ','));

export async function capacitacionesDe(dni, { clave } = {}) {
  const d = clave ? String(clave) : String(dni || '').replace(/\D/g, '');
  if (!d) return html`<p class="vacio">Sin DNI: no se pueden buscar sus capacitaciones.</p>`;
  const { data, error } = await sb.from(clave ? 'capacitacion_cursantes_dotacion' : 'capacitacion_cursantes')
    .select('capacitacion_id, asistencia, nota, estado').eq(clave ? 'clave' : 'dni', d);
  if (error) throw error;
  if (!data?.length) return html`<p class="vacio">Sin capacitaciones cargadas.</p>`;
  const { data: cursos, error: e2 } = await sb.from('capacitaciones').select('id, programa, nivel, edicion, fecha_inicio, fecha_fin')
    .in('id', [...new Set(data.map((c) => c.capacitacion_id))]);
  if (e2) throw e2;
  const porId = new Map((cursos || []).map((c) => [c.id, c]));
  const filas = data.map((c) => ({ ...c, curso: porId.get(c.capacitacion_id) })).filter((c) => c.curso)
    .sort((a, b) => String(b.curso.fecha_inicio || '').localeCompare(String(a.curso.fecha_inicio || '')));
  return html`<ul class="cap-persona">${filas.map((c) => {
    const est = estadoVisible(c, c.curso);
    return html`<li><div><b>${nombreCurso(c.curso)}</b>
        <small class="muted">${[c.curso.fecha_inicio && fmtDate(c.curso.fecha_inicio), c.curso.fecha_fin && fmtDate(c.curso.fecha_fin)].filter(Boolean).join(' a ')}</small></div>
      <div class="cap-persona-res">${c.asistencia != null ? html`<span>Asistencia ${pct(c.asistencia)}</span>` : ''}${c.nota != null ? html`<span>Nota ${nro(c.nota)}</span>` : ''}
        <span class="dt-tag ${TONO[est] || ''}">${ESTADO_TXT[est] || est}</span></div></li>`;
  })}</ul>`;
}

// Completa una caja (cuyo primer <div> dice "Cargando…") con las capacitaciones.
export async function llenarCapacitaciones(box, dni, opts) {
  if (!box) return;
  try { box.outerHTML = String(await capacitacionesDe(dni, opts)); } catch (err) { box.textContent = err.message; }
}
