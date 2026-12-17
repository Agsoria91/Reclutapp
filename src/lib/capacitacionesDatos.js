// Datos de capacitaciones compartidos (pantalla, Agenda y modo reunión), con una sola lectura.
// RRHH lee las tablas; el lector con permiso Dotación, las vistas con clave en lugar del DNI.
import { state } from './store.js';
import { sb } from './supabase.js';
import { avancePlan, horasHombre, avancePersonas, sillasPorEspecialidad } from './capacitacionesPlan.js';

let datos = null; let promesa = null;
const oyentes = new Set();

export const capDatos = () => datos;
export function alCambiar(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
export const puedeVerCapacitaciones = () => state.isStaff || state.isDotacion;

export function cargarCapacitaciones(forzar = false) {
  if (!puedeVerCapacitaciones()) return Promise.resolve(null);
  if (datos && !forzar) return Promise.resolve(datos);
  if (promesa && !forzar) return promesa;
  const staff = state.isStaff;
  const sel = (t, cols) => sb.from(staff ? t : `${t}_dotacion`).select(`${cols}, ${staff ? 'dni' : 'clave'}`).limit(10000);
  const conDni = (r) => (r.data || []).map((x) => (staff ? x : { ...x, dni: x.clave }));
  promesa = Promise.all([
    sb.from('capacitaciones').select('*').order('fecha_inicio', { ascending: false }),
    sel('capacitacion_cursantes', 'id, capacitacion_id, nombre, asistencia, nota, estado').order('id'),
    sb.from('capacitacion_matriz').select('*').order('orden'),
    sel('capacitacion_participantes', 'id, nombre, especialidad, nivel_objetivo, estado, nivel_acreditado'),
    sel('capacitacion_seguimiento', 'id, matriz_id, estado, fecha, vencimiento, proveedor'),
  ]).then(([a, b, m, p, g]) => {
    const error = a.error || b.error || m.error || p.error || g.error || null;
    datos = { error, cursos: a.data || [], cursantes: conDni(b), matriz: m.data || [], participantes: conDni(p), seguimiento: conDni(g) };
    return datos;
  }).finally(() => { promesa = null; oyentes.forEach((fn) => { try { fn(datos); } catch { /* pantalla cerrada */ } }); });
  return promesa;
}

const dig = (v) => String(v || '').replace(/\D/g, '');
// Persona titular de una silla: la de la Nómina sentada en esa silla o el candidato (RRHH).
function titularDe() {
  const porSilla = new Map();
  for (const n of state.nomina || []) if (n.position_id && n.estado === 'activo') porSilla.set(n.position_id, state.isStaff ? dig(n.dni) : n.clave);
  const cand = new Map((state.candidates || []).map((c) => [c.id, dig(c.dni)]));
  return (s) => porSilla.get(s.id) || (state.isStaff && s.candidate_id ? cand.get(s.candidate_id) : null) || null;
}
// Resumen del plan: personas con su avance, avance por fechas, horas hombre y sillas capacitadas.
export function calcularPlan(d = datos) {
  const hoy = new Date().toISOString().slice(0, 10);
  const personas = avancePersonas({ ...d, hoy });
  const activos = personas.filter((p) => !['baja', 'finalizado'].includes(p.estado));
  return { hoy, personas, activos, plan: avancePlan(d.cursos, hoy), horas: horasHombre(d.cursos, d.cursantes),
    sillas: sillasPorEspecialidad(state.positions || [], personas, titularDe()) };
}
