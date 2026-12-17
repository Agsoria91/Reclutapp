// Plan de capacitación LT2E: matriz de competencias por especialidad y nivel, estado de cada
// curso, avance por persona (apto para el adicional) y sillas con titular capacitado.
// Cálculos puros (sin base ni pantalla) para poder probarlos.
import { estadoVisible } from './capacitaciones.js';

export const ESPECIALIDADES = [
  { clave: 'Eléctrico', nombre: 'Mantenimiento eléctrico', corto: 'Eléctrico' },
  { clave: 'Mecánico', nombre: 'Mantenimiento mecánico', corto: 'Mecánico' },
  { clave: 'Instrumentos', nombre: 'Instrumentación', corto: 'Instrumentación' },
  { clave: 'Plantas', nombre: 'Plantas', corto: 'Plantas' },
  { clave: 'Recorredor de Producción', nombre: 'Recorredor de Producción', corto: 'Recorredor' },
];
export const nombreEsp = (k) => ESPECIALIDADES.find((e) => e.clave === k)?.nombre || k || 'Sin especialidad';
export const YAC_PLAN = 'LT2E';
export const TIPOS = [['competencias', 'Adicional competencias LT2E'], ['otros', 'Capacitaciones']];

export const ESTADOS_SEG = ['pendiente', 'inscripto', 'en curso', 'cumplida', 'vencida', 'no aplica'];
export const SEG_TXT = { pendiente: 'Pendiente', inscripto: 'Inscripto', 'en curso': 'En curso', cumplida: 'Cumplida', vencida: 'Vencida', 'no aplica': 'No aplica' };

const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Especialidad de una silla según su puesto y sector (criterio acordado el 15/12/2026).
export function especialidadDeSilla(p) {
  const t = sinTildes(p?.puesto); const s = sinTildes(p?.sector);
  if (/well services/.test(t) && /mtto|manten/.test(t)) return null;
  if (/electric/.test(t)) return 'Eléctrico';
  if (/instrument/.test(t)) return 'Instrumentos';
  if (/mecanic/.test(t)) return 'Mecánico';
  if (/^plantas?$/.test(s) || /^pt[acg]\b/.test(t)) return 'Plantas';
  if (/oper campo|well services|recorredor/.test(t) || /^produccion$/.test(s)) return 'Recorredor de Producción';
  return null;
}

// Estado del curso por sus fechas: dictado, en curso, programado o sin fechas.
export function estadoCurso(c, hoy) {
  if (!c?.fecha_inicio && !c?.fecha_fin) return 'sin fechas';
  if (c.fecha_fin && c.fecha_fin < hoy) return 'dictado';
  if (c.fecha_inicio && c.fecha_inicio > hoy) return 'programado';
  return 'en curso';
}
const dias = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
// Avance por tiempo transcurrido entre inicio y fin (0 a 100).
export function avanceCurso(c, hoy) {
  if (!c?.fecha_inicio || !c?.fecha_fin) return estadoCurso(c, hoy) === 'dictado' ? 100 : 0;
  if (hoy < c.fecha_inicio) return 0;
  if (hoy > c.fecha_fin) return 100;
  const total = dias(c.fecha_inicio, c.fecha_fin) + 1;
  return Math.round(((dias(c.fecha_inicio, hoy) + 1) / total) * 100);
}
// Avance del plan: días dictados sobre días totales de los cursos de competencias con fechas.
export function avancePlan(cursos, hoy) {
  const cs = cursos.filter((c) => c.tipo === 'competencias' && c.fecha_inicio && c.fecha_fin);
  let tot = 0; let hechos = 0;
  for (const c of cs) { const d = dias(c.fecha_inicio, c.fecha_fin) + 1; tot += d; hechos += (d * avanceCurso(c, hoy)) / 100; }
  return { pct: tot ? Math.round((hechos / tot) * 100) : 0, terminados: cs.filter((c) => estadoCurso(c, hoy) === 'dictado').length, total: cs.length };
}

// Horas hombre: horas del curso × cursantes (sin bajas ni ausentes), por tipo.
export function horasHombre(cursos, cursantes) {
  const n = new Map();
  for (const x of cursantes) if (!['baja', 'ausente'].includes(x.estado)) n.set(x.capacitacion_id, (n.get(x.capacitacion_id) || 0) + 1);
  const r = { total: 0, competencias: 0, otros: 0, sinHoras: 0 };
  for (const c of cursos) {
    const k = n.get(c.id) || 0;
    if (!k) continue;
    if (c.horas == null) { r.sinHoras++; continue; }
    const h = Number(c.horas) * k; r.total += h; r[c.tipo === 'competencias' ? 'competencias' : 'otros'] += h;
  }
  return r;
}

const RANGO = { cumplida: 5, 'en curso': 4, inscripto: 3, vencida: 2, pendiente: 1, 'no aplica': 0 };
// Estado de una persona en un curso de la matriz: lo cargado en el seguimiento y lo que surge
// de los cursos dictados en la app (aprobado = cumplida); gana el más avanzado.
function estadoItem(seg, desdeCursos, hoy) {
  let e = seg?.estado || null;
  if (e === 'cumplida' && seg.vencimiento && seg.vencimiento < hoy) e = 'vencida';
  if (desdeCursos && (!e || RANGO[desdeCursos] > RANGO[e])) e = desdeCursos;
  return e || 'pendiente';
}

// Avance por persona contra la matriz (acumulativo: nivel objetivo 2 exige niveles 1 y 2).
// participantes: [{ dni, nombre, especialidad, nivel_objetivo, estado }] (dni = DNI o clave).
// Quien cursó un curso de competencias y no figura como participante se suma con nivel objetivo 1.
export function avancePersonas({ matriz, participantes, seguimiento, cursos, cursantes, hoy }) {
  const porCurso = new Map(cursos.map((c) => [c.id, c]));
  const seg = new Map(seguimiento.map((g) => [`${g.dni}|${g.matriz_id}`, g]));
  const desde = new Map(); // dni|matriz → estado según cursos de la app
  const personas = new Map(participantes.map((p) => [p.dni, { ...p, nivel_objetivo: p.nivel_objetivo || 1 }]));
  for (const x of cursantes) {
    const c = porCurso.get(x.capacitacion_id);
    if (!c || c.tipo !== 'competencias') continue;
    if (!personas.has(x.dni) && c.especialidad) personas.set(x.dni, { dni: x.dni, nombre: x.nombre, especialidad: c.especialidad, nivel_objetivo: 1, estado: 'activo', auto: true });
    if (!c.matriz_id) continue;
    const v = estadoVisible(x, c, hoy);
    const e = v === 'aprobado' ? 'cumplida' : v === 'en curso' ? 'en curso' : ['baja', 'ausente', 'desaprobado'].includes(v) ? null : 'inscripto';
    const k = `${x.dni}|${c.matriz_id}`;
    if (e && (!desde.has(k) || RANGO[e] > RANGO[desde.get(k)])) desde.set(k, e);
  }
  return [...personas.values()].map((p) => {
    const req = matriz.filter((m) => m.especialidad === p.especialidad && m.nivel <= p.nivel_objetivo)
      .sort((a, b) => a.nivel - b.nivel || a.orden - b.orden);
    const items = req.map((m) => ({ m, estado: estadoItem(seg.get(`${p.dni}|${m.id}`), desde.get(`${p.dni}|${m.id}`), hoy), seg: seg.get(`${p.dni}|${m.id}`) || null }));
    const cuentan = items.filter((i) => i.estado !== 'no aplica');
    const cumplidos = cuentan.filter((i) => i.estado === 'cumplida').length;
    const vencidos = cuentan.filter((i) => i.estado === 'vencida').length;
    const apto = cuentan.length > 0 && cumplidos === cuentan.length;
    const algunoCumplido = items.some((i) => i.estado === 'cumplida');
    const todos = matriz.filter((m) => m.especialidad === p.especialidad)
      .map((m) => ({ m, estado: estadoItem(seg.get(`${p.dni}|${m.id}`), desde.get(`${p.dni}|${m.id}`), hoy) }));
    const nivelAuto = nivelCompleto(todos);
    const manual = p.nivel_acreditado == null || p.nivel_acreditado === '' ? null : Number(p.nivel_acreditado);
    return { ...p, items, requeridos: cuentan.length, cumplidos, vencidos, apto, algunoCumplido, nivelAuto, nivel: manual ?? nivelAuto,
      resultado: apto ? 'apto' : vencidos ? 'vencida' : cumplidos ? 'falta' : 'pendiente' };
  }).sort((a, b) => ESPECIALIDADES.findIndex((e) => e.clave === a.especialidad) - ESPECIALIDADES.findIndex((e) => e.clave === b.especialidad)
    || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
}
// Nivel acreditado para el adicional LT2E: el más alto con todos sus cursos cumplidos y los de los niveles anteriores
// ("no aplica" no cuenta; uno vencido corta). items: [{ m: { nivel }, estado }].
export function nivelCompleto(items) {
  let n = 0;
  for (const k of [1, 2, 3]) {
    const del = items.filter((i) => i.m.nivel === k && i.estado !== 'no aplica');
    if (!del.length || del.some((i) => i.estado !== 'cumplida')) break;
    n = k;
  }
  return n;
}
export const NIVEL_ADICIONAL = { 0: 'Sin adicional', 1: 'Básico · 15 %', 2: 'Intermedio · 35 %', 3: 'Avanzado · 60 %' };
export const RESULTADO_TXT = { apto: 'Apto', falta: 'En avance', vencida: 'Vencida', pendiente: 'Pendiente' };

// Sillas del plan por especialidad: requeridas (todas las del yacimiento, sin canceladas) y
// cubiertas (el titular tiene al menos un curso cumplido de esa especialidad).
// titularDe(silla) → clave de la persona (DNI o clave) o null.
export function sillasPorEspecialidad(positions, personas, titularDe, yac = YAC_PLAN) {
  const cap = new Map();
  for (const p of personas) for (const i of p.items) if (i.estado === 'cumplida') {
    if (!cap.has(p.dni)) cap.set(p.dni, new Set()); cap.get(p.dni).add(p.especialidad);
  }
  const r = new Map(ESPECIALIDADES.map((e) => [e.clave, { requeridas: 0, cubiertas: 0, ocupadas: 0 }]));
  for (const s of positions) {
    if (s.yacimiento !== yac || s.stage === 'cancelado') continue;
    const e = especialidadDeSilla(s); if (!e) continue;
    const g = r.get(e); g.requeridas++;
    const t = titularDe(s); if (!t) continue;
    g.ocupadas++;
    if (cap.get(t)?.has(e)) g.cubiertas++;
  }
  return r;
}

// Estado de un curso de la matriz según las ediciones cargadas (la más avanzada).
export function estadoMatriz(m, cursos, hoy) {
  const eds = cursos.filter((c) => c.matriz_id === m.id);
  if (!eds.length) return { estado: 'sin programar', eds };
  const orden = ['en curso', 'dictado', 'programado', 'sin fechas'];
  const estados = eds.map((c) => estadoCurso(c, hoy));
  return { estado: orden.find((o) => estados.includes(o)), eds };
}

/**
 * Días hábiles de un curso (lunes a viernes, sin feriados) entre su inicio y su fin,
 * recortados a [desde, hasta]. El inicio y el fin se muestran siempre, aunque caigan
 * en fin de semana o feriado. Devuelve { fecha, n, total, marca } (marca: inicio / fin / '').
 */
export function diasCurso(c, desde, hasta, esFeriado = () => false) {
  const ini = c?.fecha_inicio, fin = c?.fecha_fin || c?.fecha_inicio;
  if (!ini || fin < ini) return [];
  const dias = [];
  for (let d = new Date(ini + 'T00:00:00Z'); ; d.setUTCDate(d.getUTCDate() + 1)) {
    const f = d.toISOString().slice(0, 10);
    if (f > fin) break;
    const dow = d.getUTCDay();
    if (f === ini || f === fin || (dow !== 0 && dow !== 6 && !esFeriado(f))) dias.push(f);
  }
  const total = dias.length;
  return dias.map((f, i) => ({ fecha: f, n: i + 1, total, marca: f === ini ? 'inicio' : f === fin ? 'fin' : '' }))
    .filter((x) => x.fecha >= desde && x.fecha <= hasta);
}

/**
 * Curso de competencias de otra especialidad que la del programa de la persona.
 * No es un error: solo se marca para verlo. Sin programa asignado o en cursos "Otros" no aplica.
 */
export function fueraDePrograma(curso, participante) {
  return !!(curso?.tipo === 'competencias' && curso.especialidad && participante?.especialidad
    && participante.especialidad !== curso.especialidad);
}
/** Valor del filtro "Programa de la persona". */
export function situacionPrograma(curso, participante) {
  if (curso?.tipo !== 'competencias') return 'Curso fuera del plan';
  if (!participante?.especialidad) return 'Sin programa asignado';
  return fueraDePrograma(curso, participante) ? 'Fuera de su programa' : 'Dentro de su programa';
}
