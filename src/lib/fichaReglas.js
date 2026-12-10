// Reglas de la ficha del candidato (cálculo puro, con pruebas en tests/fichaReglas.test.js).
// `orden` es una función etapa → número de orden (stageOrder del store), para no depender del estado.

// Fecha que corresponde a cada etapa: al volver atrás se ofrece borrar las posteriores.
export const FECHAS_ETAPA = [
  ['en_entrevista', 'entrevista', 'la fecha de entrevista'],
  ['validacion_rrll', 'validacion_rrll', 'la validación RRLL'],
  ['epo', 'examen_medico', 'el envío a examen'],
  ['aptitud_recibida', 'apto', 'la aptitud'],
  ['fecha_ingreso', 'proximo_ingreso', 'la fecha de ingreso'],
];

const fmtDia = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);

// ---------------------------------------------------------------------------
// Familiar o conocido en EFiS: requiere autorización corporativa para pasar a examen médico.
export const tieneVinculo = (c) => !!String(c?.vinculo_interno || '').trim();
export const faltaAutorizacion = (c) => tieneVinculo(c) && !c.autorizacion_corporativa;
export const ETAPA_AUTORIZACION = 'examen_medico';
export function bloqueaPorAutorizacion(data, orden) {
  return faltaAutorizacion(data) && data.stage !== 'cancelado' && orden(data.stage) >= orden(ETAPA_AUTORIZACION);
}
export const MSJ_AUTORIZACION = 'Tiene un familiar o conocido en EFiS: cargá la fecha de autorización corporativa para pasar a examen médico.';

// ---------------------------------------------------------------------------
// Lo que hay que hacer con cada candidato según su etapa y sus fechas.
export function proximoPaso(c, today) {
  const sinSilla = !c._silla && ['apto', 'proximo_ingreso'].includes(c.stage);
  if (faltaAutorizacion(c) && ['entrevista_aprobada', 'validacion_rrll', 'propuesta'].includes(c.stage)) return 'Pedir autorización corporativa';
  switch (c.stage) {
    case 'cv_recibido': return 'Coordinar entrevista';
    case 'entrevista': return c.en_entrevista && c.en_entrevista > today ? `Entrevista ${fmtDia(c.en_entrevista)}` : 'Definir resultado de la entrevista';
    case 'entrevista_aprobada': return 'Validación RRLL';
    case 'validacion_rrll': return 'Enviar propuesta';
    case 'propuesta': return 'Enviar a examen médico';
    case 'examen_medico':
      if (c.interconsulta && !c.interconsulta_cierre) return 'Cerrar interconsulta';
      if (c.epo && c.epo > today) return `Examen ${fmtDia(c.epo)}`;
      return c.epo ? 'Esperar aptitud médica' : 'Enviar a examen médico';
    case 'apto': return sinSilla ? 'Asignar silla' : 'Definir fecha de ingreso';
    case 'proximo_ingreso': return sinSilla ? 'Asignar silla' : c.fecha_ingreso ? `Ingresa ${fmtDia(c.fecha_ingreso)}` : 'Definir fecha de ingreso';
    default: return '';
  }
}

// ---------------------------------------------------------------------------
// Etapa que corresponde por las fechas cargadas (lo mismo que aplica la base al guardar).
// v: nombre de campo → valor del formulario. Devuelve { etapa, motivo } o null si no cambia.
export function etapaPorFechas(v, etapaActual, hoy, orden) {
  if (etapaActual === 'cancelado') return null;
  const interAbierta = !!(v.interconsulta && !v.interconsulta_cierre);
  const aptoMedico = !!(v.aptitud_recibida && /^\s*apto/i.test(v.aptitud || '') && !interAbierta);
  const noApto = /^\s*no apto/i.test(v.aptitud || '') || interAbierta;
  if (noApto && etapaActual === 'apto') return { etapa: 'examen_medico', motivo: interAbierta ? 'interconsulta' : 'no_apto' };
  const sug = v.fecha_ingreso ? (v.fecha_ingreso <= hoy ? 'ingresado' : 'proximo_ingreso')
    : aptoMedico ? 'apto'
    : v.epo ? 'examen_medico'
    : v.validacion_rrll ? 'validacion_rrll'
    : v.en_entrevista ? 'entrevista' : null;
  return sug && orden(sug) > orden(etapaActual) ? { etapa: sug, motivo: 'fecha' } : null;
}

// Fechas de etapas posteriores a la nueva (para ofrecer borrarlas al volver atrás).
export function fechasPosteriores(data, etapaNueva, orden) {
  return FECHAS_ETAPA.filter(([campo, etapa]) => orden(etapa) > orden(etapaNueva) && data[campo]);
}

// Marcas que acompañan a la etapa.
export function banderas(stage, orden) {
  const cancelado = stage === 'cancelado';
  return {
    cancelado,
    entrevista_ok: orden(stage) >= orden('entrevista_aprobada') && !cancelado,
    listo_ingreso: ['proximo_ingreso', 'ingresado'].includes(stage),
  };
}

// Alta con un DNI que ya existe: completa los datos personales vacíos con los de su otra ficha.
export function completarDesdeFicha(data, ref, campos) {
  const out = { ...data };
  campos.forEach((k) => { if ((out[k] == null || out[k] === '') && ref[k]) out[k] = ref[k]; });
  if (ref.cv_path && !out.cv_path) out.cv_path = ref.cv_path;
  return out;
}

// Llega a Próximo ingreso y la silla tiene una fecha prevista vigente sin confirmar: devuelve esa fecha.
export function previstoParaConfirmar(c, data, hoy) {
  const prev = c._silla?.ingreso_previsto;
  if (!c.id || data.stage !== 'proximo_ingreso' || c.stage === 'proximo_ingreso') return null;
  if (!prev || prev < hoy || c._silla.fecha_ingreso || data.fecha_ingreso) return null;
  return prev;
}

// Datos de la persona que cambiaron (para ofrecer pasarlos a sus otras entrevistas).
export function cambiosDePersona(c, data, campos) {
  return Object.fromEntries(campos.filter((k) => k in data && String(data[k] ?? '') !== String(c[k] ?? '')).map((k) => [k, data[k]]));
}
