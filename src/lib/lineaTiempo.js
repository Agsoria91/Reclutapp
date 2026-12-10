// Línea de tiempo del candidato: fecha real de cada paso del proceso y días entre uno y otro.
// Cálculo puro (tiene pruebas). Estados: hecho (con fecha o deducido por la etapa), programado
// (fecha futura: turno o ingreso), pendiente; y la baja como cierre si el proceso se canceló.
// El total cuenta el proceso: desde la entrevista o la primera asignación a una silla (lo que pase
// primero; `inicio`), nunca desde el CV recibido, que es postulación o stock.

export const PASOS = [
  ['cv_recibido', 'CV recibido', 'cv_recibido'],
  ['en_entrevista', 'Entrevista', 'entrevista'],
  ['validacion_rrll', 'Validación RRLL', 'validacion_rrll'],
  ['epo', 'Examen médico', 'examen_medico'],
  ['aptitud_recibida', 'Aptitud', 'apto'],
  ['fecha_ingreso', 'Ingreso', 'ingresado'],
];
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function lineaDeTiempo(c, { hoy, stageMap = {}, inicio = c.en_entrevista || null }) {
  const cancelado = c.stage === 'cancelado';
  const ordenActual = stageMap[c.stage]?.orden ?? -1;
  let pasos = PASOS.map(([campo, label, etapa]) => {
    const fecha = c[campo] || null;
    const porEtapa = !cancelado && (stageMap[etapa]?.orden ?? 999) <= ordenActual;
    const estado = fecha ? (fecha > hoy ? 'programado' : 'hecho') : porEtapa ? 'hecho' : 'pendiente';
    return { campo, label, fecha, estado };
  });
  if (cancelado) {
    // se muestra hasta donde llegó y la baja como cierre
    const ult = pasos.reduce((i, p, j) => (p.fecha && (!c.fecha_baja || p.fecha <= c.fecha_baja) ? j : i), -1);
    pasos = pasos.slice(0, ult + 1).filter((p) => p.fecha);
    pasos.push({ campo: 'fecha_baja', label: 'Baja', fecha: c.fecha_baja || null, estado: 'baja' });
  }
  // días desde el paso anterior con fecha (solo si el orden es coherente)
  let prev = null;
  for (const p of pasos) {
    p.dias = p.fecha && prev && p.fecha >= prev ? dias(prev, p.fecha) : null;
    if (p.fecha) prev = p.fecha;
  }
  const fin = cancelado ? c.fecha_baja : c.stage === 'ingresado' ? c.fecha_ingreso : hoy;
  const total = inicio && fin && fin >= inicio ? dias(inicio, fin) : null;
  return { pasos, total, inicio: total != null ? inicio : null, cerrado: cancelado || c.stage === 'ingresado' };
}
