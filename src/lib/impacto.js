// Pantalla Impacto: cálculos puros (tienen pruebas en tests/impacto.test.js).
// Compara con la situación de partida medida el 08/12/2026 (ver CLAUDE.md).

export const PARTIDA = { fecha: '2026-12-08', dias: 77, vencidas: 8 };
// Horas por semana que llevaba armar reportes a mano antes de la app (dato del usuario, 10/12/2026).
export const HORAS_REPORTE_SEMANA = 4;

export const PERIODOS = [
  ['30', 'Últimos 30 días'],
  ['90', 'Últimos 90 días'],
  ['365', 'Último año'],
  ['partida', 'Desde la medición (08/12/2026)'],
];

const DIA = 864e5;
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DIA);
const restar = (iso, n) => new Date(Date.parse(iso) - n * DIA).toISOString().slice(0, 10);

export function desdeDe(periodo, hoy) {
  if (periodo === 'partida') return PARTIDA.fecha;
  return restar(hoy, Number(periodo) || 90);
}

export function mediana(nums) {
  const v = nums.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

// Días desde el inicio de la búsqueda hasta el ingreso, de las sillas cubiertas con ambas fechas.
export function tiemposCobertura(positions, desde, hasta) {
  return positions
    .filter((p) => p.stage === 'ingresado' && p.fecha_inicio && p.fecha_ingreso && p.fecha_ingreso >= desde && p.fecha_ingreso <= hasta)
    .map((p) => dias(p.fecha_inicio, p.fecha_ingreso))
    .filter((d) => d >= 0);
}

export function diasParaCubrir(positions, desde, hasta) {
  const t = tiemposCobertura(positions, desde, hasta);
  return { mediana: mediana(t), n: t.length };
}

// Mediana por mes de ingreso de los últimos `meses` meses (incluye el actual).
export function porMes(positions, hoy, meses = 6) {
  const [y, m] = hoy.slice(0, 7).split('-').map(Number);
  const claves = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    claves.push(d.toISOString().slice(0, 7));
  }
  return claves.map((mes) => {
    const t = tiemposCobertura(positions, `${mes}-01`, `${mes}-31`);
    return { mes, mediana: mediana(t), n: t.length, medido: mes >= PARTIDA.fecha.slice(0, 7) };
  });
}

// Qué parte de las sillas tiene fecha de inicio (sin ella no se puede medir el tiempo de cobertura).
export function confiabilidad(positions) {
  const total = positions.length;
  const con = positions.filter((p) => p.fecha_inicio).length;
  return { con, total, pct: total ? Math.round((con / total) * 100) : 0 };
}

// El proceso del candidato empieza en la entrevista o cuando se lo sienta en una silla (lo que pase primero);
// CV recibido es stock, no proceso (criterio del usuario, 10/12/2026). Del historial de sillas solo cuentan
// las asignaciones hechas en la app (las de carga inicial llevan la fecha de la carga, no la real).
export function inicioProceso(c, historial = []) {
  const f = [c.en_entrevista, ...historial.filter((h) => h.candidate_id === c.id && (h.origen || 'app') === 'app').map((h) => String(h.desde).slice(0, 10))]
    .filter(Boolean).sort();
  return f[0] || null;
}

// Mediana de días del proceso del candidato (inicio → ingreso) de los que ingresaron en el período.
export function procesoCandidato(candidatos, historial, desde, hasta) {
  const v = candidatos.filter((c) => c.stage === 'ingresado' && c.fecha_ingreso && c.fecha_ingreso >= desde && c.fecha_ingreso <= hasta)
    .map((c) => { const i = inicioProceso(c, historial); return i && c.fecha_ingreso >= i ? dias(i, c.fecha_ingreso) : null; })
    .filter((d) => d != null);
  return { mediana: mediana(v), n: v.length };
}

// Tramos del proceso, con el plazo esperado (suma de PLAZOS_ETAPA de las etapas que cubre).
export const TRAMOS = [
  ['Entrevista → examen médico', 'en_entrevista', 'epo', 17],
  ['Examen médico → apto', 'epo', 'aptitud_recibida', 10],
  ['Apto → ingreso', 'aptitud_recibida', 'fecha_ingreso', 10],
];

// Días promedio de cada tramo, para los candidatos que ingresaron en el período.
export function etapas(candidatos, desde, hasta) {
  const ing = candidatos.filter((c) => c.stage === 'ingresado' && c.fecha_ingreso && c.fecha_ingreso >= desde && c.fecha_ingreso <= hasta);
  return TRAMOS.map(([label, de, a, plazo]) => {
    const v = ing.filter((c) => c[de] && c[a] && c[a] >= c[de]).map((c) => dias(c[de], c[a]));
    return { label, plazo, n: v.length, dias: v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null };
  });
}

// Horas de reporte ahorradas: semanas completas desde la medición × horas por semana.
export function horasAhorradas(hoy, desde = PARTIDA.fecha) {
  const inicio = desde > PARTIDA.fecha ? desde : PARTIDA.fecha;
  const semanas = Math.max(0, Math.floor(dias(inicio, hoy) / 7));
  return { semanas, horas: semanas * HORAS_REPORTE_SEMANA };
}
