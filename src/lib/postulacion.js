// Postulación web: opciones del formulario, validación y coincidencia con la búsqueda.
// Funciones puras (con pruebas en tests/postulacion.test.js).

export const AREAS = ['Mantenimiento', 'Operaciones y producción', 'Plantas', 'Almacén y logística', 'Servicios generales', 'Administración'];
export const ESPECIALIDADES = ['Mecánico', 'Eléctrico', 'Instrumentación', 'Generación'];

export const RESIDENCIA = [
  ['nyc', 'Nací y me crié en Neuquén'],
  ['mas2', 'Más de 2 años'],
  ['1a2', 'Entre 1 y 2 años'],
  ['menos1', 'Menos de 1 año'],
  ['no_vive', 'No vivo en Neuquén'],
];
// Las 24 jurisdicciones; Neuquén primero porque es la mayoría de los postulantes
export const PROVINCIAS = ['Neuquén', 'Río Negro', 'Buenos Aires', 'Ciudad de Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba',
  'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Salta', 'San Juan', 'San Luis',
  'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'];
export const esNeuquen = (prov) => prov === 'Neuquén';
// En el formulario la pregunta de antigüedad solo aparece para quien vive en Neuquén
export const RESIDENCIA_NQN = RESIDENCIA.filter(([k]) => k !== 'no_vive');
// Lo que se muestra a RRHH: provincia y, si es Neuquén, hace cuánto
export function residenciaTexto(p) {
  if (p?.provincia && !esNeuquen(p.provincia)) return p.provincia;
  if (p?.residencia === 'no_vive') return 'No vive en Neuquén';
  const t = residenciaLabel(p?.residencia);
  return p?.residencia === 'nyc' ? 'Neuquén · nacido y criado' : t ? `Neuquén · ${t.toLowerCase()}` : '';
}

// Familiar o conocido trabajando en EFiS: si avanza, requiere autorización corporativa
export const VINCULOS = ['Familiar directo', 'Pareja o cónyuge', 'Otro familiar', 'Amigo o conocido'];
export const vinculoTexto = (p) => (p?.vinculo_interno ? [p.vinculo_nombre, p.vinculo_relacion].filter(Boolean).join(' · ') : '');

// Busca en la nómina activa a la persona que nombró el postulante (todas las palabras del nombre, sin tildes)
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function enNomina(nombre, nomina = []) {
  const pal = sinTildes(nombre).split(/[^a-zñ]+/).filter((w) => w.length >= 3);
  if (pal.length < 2) return [];
  return nomina.filter((n) => n.estado !== 'baja' && pal.every((w) => sinTildes(n.nombre).split(/[^a-zñ]+/).includes(w)));
}

export const ESTUDIOS = [
  ['sec_incompleto', 'Secundario incompleto'],
  ['sec_completo', 'Secundario completo'],
  ['ter_curso', 'Terciario en curso'],
  ['ter_completo', 'Terciario completo'],
  ['uni_curso', 'Universitario en curso'],
  ['uni_completo', 'Universitario completo'],
];
export const EXPERIENCIA = [['sin', 'Sin experiencia'], ['lt2', 'Menos de 2 años'], ['2a5', '2 a 5 años'], ['gt5', 'Más de 5 años']];
export const LICENCIA = [['no', 'No tengo'], ['particular', 'Particular'], ['profesional', 'Profesional']];
export const DIAGRAMAS_WEB = [['7x7', '7x7'], ['10x5', '10x5'], ['5x2', 'Lun a Vie']];

const etiqueta = (lista, k) => lista.find(([x]) => x === k)?.[1] || '';
export const residenciaLabel = (k) => etiqueta(RESIDENCIA, k);
export const estudiosLabel = (k) => etiqueta(ESTUDIOS, k);
export const experienciaLabel = (k) => etiqueta(EXPERIENCIA, k);
export const licenciaLabel = (k) => etiqueta(LICENCIA, k);
export const diagramaWebLabel = (k) => etiqueta(DIAGRAMAS_WEB, k) || k || '';

// Diagrama de la silla (7x7, 2x1, LaV…) → opción del formulario
export function diagramaWeb(d) {
  const s = String(d || '').toLowerCase().replace(/\s/g, '');
  if (!s) return '';
  if (/^(lav|5x2|lun)/.test(s)) return '5x2';
  if (/^(1x1|7x7)/.test(s)) return '7x7';
  if (/^(2x1|10x5)/.test(s)) return '10x5';
  return '';
}

export const estudiosDescarta = (e) => e === 'sec_incompleto';
export const dniLimpio = (s) => String(s || '').replace(/\D/g, '');

const ORDEN_EXP = { sin: 0, lt2: 1, '2a5': 2, gt5: 3 };
const ORDEN_LIC = { no: 0, particular: 1, profesional: 2 };

// Requisitos de una búsqueda en una línea legible
export function requisitosTexto(b) {
  const r = [];
  if (b?.exp_min && b.exp_min !== 'sin') r.push(`Experiencia: ${experienciaLabel(b.exp_min).toLowerCase()}`);
  if (b?.licencia && b.licencia !== 'no') r.push(`Licencia ${b.licencia}`);
  return r;
}

// Validación del formulario. Devuelve { campo: motivo } (vacío si está todo bien).
export function validarPostulacion(d, paso = 0) {
  const e = {};
  if (paso === 0 || paso === 1) {
    if (!d.busqueda_id && !d.area_interes) e.busqueda = 'Elegí una búsqueda o un área de interés';
    if (!d.estudios) e.estudios = 'Indicá tu nivel de estudios';
    else if (estudiosDescarta(d.estudios)) e.estudios = 'ESTUDIOS';
    if (!d.provincia) e.provincia = 'Elegí la provincia donde vivís';
    else if (esNeuquen(d.provincia) && !RESIDENCIA_NQN.some(([k]) => k === d.residencia)) e.residencia = 'Indicá hace cuánto vivís en Neuquén';
  }
  if (paso === 0 || paso === 2) {
    if (String(d.nombre || '').trim().length < 5) e.nombre = 'Completá tu nombre y apellido';
    const dni = dniLimpio(d.dni);
    if (dni.length < 7 || dni.length > 8) e.dni = 'El DNI tiene 7 u 8 números';
    if (dniLimpio(d.telefono).length < 8) e.telefono = 'Completá un celular válido';
    if (d.mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.mail)) e.mail = 'Revisá el mail';
    if (String(d.localidad || '').trim().length < 2) e.localidad = 'Completá tu localidad';
    if (!d.experiencia) e.experiencia = 'Indicá tu experiencia';
    if (!d.licencia) e.licencia = 'Indicá si tenés licencia';
    if (d.vinculo !== 'si' && d.vinculo !== 'no') e.vinculo = 'Indicá si tenés un familiar o conocido en EFiS';
    else if (d.vinculo === 'si') {
      if (String(d.vinculo_nombre || '').trim().length < 3) e.vinculo_nombre = 'Completá el nombre y apellido';
      if (!d.vinculo_relacion) e.vinculo_relacion = 'Indicá la relación';
    }
    if (!d.acepta) e.acepta = 'Necesitamos tu autorización para guardar tus datos';
  }
  return e;
}

// Coincidencia con la búsqueda: alta / media / baja, con los motivos.
// Requisitos de la búsqueda (experiencia mínima, licencia, diagrama) + residencia en Neuquén.
export function coincidencia(p, b) {
  const faltas = [];
  const puntos = [];
  if (b) {
    if ((ORDEN_EXP[p.experiencia] ?? 0) < (ORDEN_EXP[b.exp_min] ?? 0)) faltas.push('Experiencia menor a la pedida');
    else if (b.exp_min && b.exp_min !== 'sin') puntos.push('Cumple la experiencia');
    if ((ORDEN_LIC[p.licencia] ?? 0) < (ORDEN_LIC[b.licencia] ?? 0)) faltas.push(`Sin licencia ${b.licencia}`);
    const dg = diagramaWeb(b.diagrama);
    if (dg && (p.diagramas || []).length && !p.diagramas.includes(dg)) faltas.push(`No marcó el diagrama ${diagramaWebLabel(dg)}`);
  }
  if (p.residencia === 'no_vive' || p.residencia === 'menos1') faltas.push(p.residencia === 'no_vive' ? 'No vive en Neuquén' : 'Menos de 1 año en Neuquén');
  else if (p.residencia === 'nyc' || p.residencia === 'mas2') puntos.push('Residente en Neuquén');
  const nivel = faltas.length === 0 ? 'alta' : faltas.length === 1 ? 'media' : 'baja';
  return { nivel, faltas, puntos };
}
export const NIVEL_TXT = { alta: 'Alta', media: 'Media', baja: 'Baja' };
export const ORDEN_NIVEL = { alta: 0, media: 1, baja: 2 };

// "Postula a todo": 3 o más postulaciones del mismo DNI en los últimos 30 días
export function postulaATodo(lista, dni, hoyISO) {
  const desde = new Date(new Date(hoyISO + 'T00:00:00Z').getTime() - 30 * 864e5).toISOString().slice(0, 10);
  return lista.filter((x) => x.dni === dni && String(x.creada || '').slice(0, 10) >= desde).length >= 3;
}

// Plazos de limpieza: CV de descartadas a los 90 días; banco vence a los 12 meses.
export function aLimpiar(lista, hoyISO) {
  const hoy = new Date(hoyISO + 'T00:00:00Z').getTime();
  const dias = (iso) => (hoy - new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getTime()) / 864e5;
  return {
    cvDescartadas: lista.filter((x) => x.estado === 'descartada' && x.cv_path && dias(x.revisada || x.actualizada) >= 90),
    bancoVencido: lista.filter((x) => x.estado === 'banco' && dias(x.actualizada) >= 365),
  };
}

export const ESPACIO_TOTAL = 1024 ** 3; // 1 GB del plan gratuito
export const ESPACIO_AVISO = 0.7;
