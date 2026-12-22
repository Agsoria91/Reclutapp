// Menú de secciones: grupos de la barra lateral y, en celular, la pantalla Inicio (grilla de íconos).
export const GRUPOS = [
  ['Cobertura', ['posiciones', 'mapa', 'candidatos', 'validar', 'impacto']],
  ['Proceso', ['misentrevistas', 'missillas', 'miagenda', 'agenda', 'entrevistas', 'examenes', 'ingresos']],
  ['Dotación', ['dotacion', 'nomina', 'capacitaciones', 'legajos', 'dashboardpj']],
  ['Novedades', ['parte', 'sillas', 'novedades']],
  ['Administración', ['importar', 'revisar', 'usuarios']],
];

// Color de cada grupo (íconos de Inicio en celular y de la barra lateral)
export const COLOR_GRUPO = { Cobertura: 'cob', Proceso: 'pro', Dotación: 'dot', Novedades: 'nov', Administración: 'adm' };
export const colorDe = (k) => COLOR_GRUPO[(GRUPOS.find(([, ks]) => ks.includes(k)) || [])[0]] || '';

// Secciones que puede abrir la persona (las pone main.js al dibujar): [clave, nombre]
let secciones = [];
export const ponerSecciones = (xs) => { secciones = xs; };
export const seccionesMenu = () => secciones;

// Pendientes de la campanita → pantalla donde se resuelven (numerito rojo del ícono)
const PANTALLA = {
  entrevistas: 'entrevistas', espera: 'entrevistas', referidos: 'entrevistas',
  avisar: 'candidatos', demorados: 'candidatos',
  interconsulta: 'examenes', ingresos: 'ingresos',
  plazos: 'nomina', sap: 'nomina',
  vencen: 'posiciones', sintitular: 'posiciones', ot: 'posiciones',
  movimientos: 'novedades',
  validar: 'validar', validados: 'candidatos',
  'sup-nuevas': 'misentrevistas', 'sup-espera': 'misentrevistas', 'sup-revisadas': 'misentrevistas',
  'sup-hoy': 'miagenda', 'sup-manana': 'miagenda', 'sup-cumple': 'miagenda', 'sup-ingresos': 'missillas',
};
// pendientes: [[clave, cantidad], ...] → { pantalla: total }
export function numeritos(pendientes = []) {
  const r = {};
  for (const [k, n] of pendientes) { const p = PANTALLA[k]; if (p && n > 0) r[p] = (r[p] || 0) + n; }
  return r;
}

// Grupos con las secciones permitidas, en el orden de la barra lateral (los vacíos no van)
export function gruposInicio(permitidas = []) {
  const m = new Map(permitidas);
  return GRUPOS.map(([g, ks]) => [g, ks.filter((k) => m.has(k)).map((k) => [k, m.get(k)])]).filter(([, xs]) => xs.length);
}
