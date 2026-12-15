// Lectura de la planilla "Seguimiento de participantes" (hojas Participantes y
// Seguimiento_cursos): personas con su especialidad y nivel objetivo, y el estado de cada
// curso de la matriz por persona. Las capacitaciones se cruzan con la matriz por nombre.
import { serialAISO } from './xlsxRead.js';
import { dniDe } from './capacitaciones.js';
import { ESPECIALIDADES, ESTADOS_SEG } from './capacitacionesPlan.js';

const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
export const claveCurso = (v) => txt(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s*([:/&-])\s*/g, '$1');
const fecha = (v) => (typeof v === 'number' && v > 20000 ? serialAISO(v) : /^\d{4}-\d{2}-\d{2}/.test(txt(v)) ? txt(v).slice(0, 10) : null);
const ESP = new Map(ESPECIALIDADES.map((e) => [claveCurso(e.clave), e.clave]).concat([['electrico', 'Eléctrico'], ['instrumentacion', 'Instrumentos'], ['mecanico', 'Mecánico'], ['recorredor', 'Recorredor de Producción']]));
const especialidad = (v) => ESP.get(claveCurso(v)) || null;
const PART = { activo: 'activo', pausa: 'pausa', baja: 'baja', finalizado: 'finalizado' };

function tabla(filas, requeridas) {
  const i = filas.findIndex((r) => requeridas.every((k) => r.some((c) => claveCurso(c) === k)));
  if (i < 0) return null;
  const cab = filas[i].map(claveCurso);
  const col = (k) => cab.indexOf(k);
  return { col, filas: filas.slice(i + 1) };
}

export function leerSeguimiento(hojas, matriz) {
  const h = Object.fromEntries(hojas.map((x) => [claveCurso(x.nombre), x.filas]));
  const pt = h.participantes && tabla(h.participantes, ['dni', 'especialidad']);
  const sg = h.seguimiento_cursos && tabla(h.seguimiento_cursos, ['dni', 'capacitacion']);
  if (!pt && !sg) throw new Error('La planilla no tiene las hojas Participantes ni Seguimiento_cursos.');
  const participantes = new Map();
  if (pt) for (const r of pt.filas) {
    const dni = dniDe(r[pt.col('dni')]); const esp = especialidad(r[pt.col('especialidad')]);
    if (!dni || !esp) continue;
    const n = Number(r[pt.col('nivel objetivo')]);
    participantes.set(dni, { dni, nombre: txt(r[pt.col('apellido y nombre')]) || null, especialidad: esp,
      nivel_objetivo: n >= 1 && n <= 3 ? n : 1, estado: PART[claveCurso(r[pt.col('estado participante')])] || 'activo',
      observaciones: txt(r[pt.col('observaciones')]) || null });
  }
  const porNombre = new Map();
  for (const m of matriz) { const k = claveCurso(m.capacitacion); if (!porNombre.has(k)) porNombre.set(k, []); porNombre.get(k).push(m); }
  const seguimiento = new Map(); const sinMatriz = new Set();
  if (sg) for (const r of sg.filas) {
    const dni = dniDe(r[sg.col('dni')]); const cap = txt(r[sg.col('capacitacion')]);
    if (!dni || !cap) continue;
    const esp = especialidad(r[sg.col('especialidad')]);
    const ms = porNombre.get(claveCurso(cap)) || [];
    const m = ms.find((x) => x.especialidad === esp) || ms[0];
    if (!m) { sinMatriz.add(cap); continue; }
    const estado = claveCurso(r[sg.col('estado')]);
    if (!ESTADOS_SEG.includes(estado)) continue;
    if (!participantes.has(dni) && esp) participantes.set(dni, { dni, nombre: txt(r[sg.col('participante')]) || null, especialidad: esp, nivel_objetivo: 1, estado: 'activo', observaciones: null });
    seguimiento.set(`${dni}|${m.id}`, { dni, matriz_id: m.id, estado, fecha: fecha(r[sg.col('fecha realizacion')]),
      vencimiento: fecha(r[sg.col('vencimiento')]), proveedor: txt(r[sg.col('proveedor/evidencia')]) || null, observaciones: txt(r[sg.col('observaciones')]) || null });
  }
  return { participantes: [...participantes.values()], seguimiento: [...seguimiento.values()], sinMatriz: [...sinMatriz] };
}
