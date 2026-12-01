// Avisos de la campanita del supervisor (rol entrevistador). Cálculos puros a partir de
// sus entrevistas, sus sillas y los cumpleaños de su personal (solo día y mes).
import { esperaVencida, ESPERA_DIAS, tieneEvaluacion } from './evaluacion.js';

export const ABIERTAS = new Set(['cv_recibido', 'entrevista']);
const bisiesto = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const sumar = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// fecha del cumpleaños (MM-DD) en un año dado; el 29/02 se toma el 28/02 en años no bisiestos
export const fechaCumple = (md, y) => `${y}-${md === '02-29' && !bisiesto(y) ? '02-28' : md}`;
export const cumplenEl = (cumples, iso) => (cumples || []).filter((c) => c.cumple && fechaCumple(c.cumple, Number(iso.slice(0, 4))) === iso)
  .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));

export function avisosSupervisor({ mis = [], sillas = [], cumples = [], hoy, vistos = {} }) {
  const manana = sumar(hoy, 1);
  const semana = sumar(hoy, 7);
  const yaNuevas = vistos.nuevas || new Set();
  const yaRevisadas = vistos.revisadas || new Set();
  const pend = mis.filter((c) => !tieneEvaluacion(c.evaluacion) && ABIERTAS.has(c.stage));
  const nuevas = pend.filter((c) => !yaNuevas.has(c.id));
  const revisadas = mis.filter((c) => ['confirmada', 'desestimada'].includes(c.evaluacion?.revision)).map((c) => `${c.id}:${c.evaluacion.revision}`).filter((k) => !yaRevisadas.has(k));
  const espera = mis.filter((c) => c.evaluacion?.decision === 'espera' && ABIERTAS.has(c.stage) && esperaVencida(c.evaluacion, hoy));
  const entHoy = mis.filter((c) => c.en_entrevista === hoy && ABIERTAS.has(c.stage)).length;
  const entManana = mis.filter((c) => c.en_entrevista === manana && ABIERTAS.has(c.stage)).length;
  const ingresos = sillas.filter((s) => s.stage === 'proximo_ingreso' && s.fecha_ingreso && s.fecha_ingreso >= hoy && s.fecha_ingreso <= semana).length;
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const items = [
    ['sup-nuevas', nuevas.length, (n) => pl(n, 'entrevista nueva asignada', 'entrevistas nuevas asignadas'), 'aviso'],
    ['sup-hoy', entHoy, (n) => `${pl(n, 'entrevista', 'entrevistas')} hoy`, 'alerta'],
    ['sup-manana', entManana, (n) => `${pl(n, 'entrevista', 'entrevistas')} mañana`, 'neutro'],
    ['sup-espera', espera.length, (n) => `${pl(n, 'candidato', 'candidatos')} en espera hace más de ${ESPERA_DIAS} días`, 'alerta'],
    ['sup-revisadas', revisadas.length, (n) => `RRHH revisó ${pl(n, 'recomendación tuya', 'recomendaciones tuyas')}`, 'neutro'],
    ['sup-ingresos', ingresos, (n) => `${pl(n, 'ingreso', 'ingresos')} esta semana en tus sillas`, 'neutro'],
  ].filter(([, n]) => n > 0);
  return { items, cumpleHoy: cumplenEl(cumples, hoy), cumpleManana: cumplenEl(cumples, manana), claves: { nuevas: nuevas.map((c) => c.id), revisadas } };
}
