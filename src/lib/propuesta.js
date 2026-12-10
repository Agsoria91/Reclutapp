// Propuesta laboral (carta oferta): datos del candidato y su silla que van al PDF.
// Cálculos puros, sin dependencias del navegador (tienen pruebas).
import { tituloDe } from './salarial.js';

export const CONVENIOS = { PP: 'CCT 644/12 - Petroleros Privados de Río Negro, Neuquén y La Pampa' };
export const MODALIDADES = ['Plazo Fijo (3 meses)', 'Plazo Fijo (6 meses)', 'Tiempo indeterminado'];

const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
// Las fichas vienen "Apellido Nombre": con dos palabras se toma el nombre; con más, el nombre completo
export function saludoDe(nombre) {
  const t = String(nombre || '').trim();
  if (t.includes(',')) return t.split(',').slice(1).join(' ').trim().split(/\s+/).filter(Boolean).map(cap).join(' ');
  const p = t.split(/\s+/).filter(Boolean);
  return p.length === 2 ? cap(p[1]) : p.map(cap).join(' ');
}
export const fmtDni = (v) => String(v || '').replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const numero = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/[^\d.,]/g, '');
  // "641.105,15" (formato local) o "641105.15"
  const n = /,\d{1,2}$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
export const fmtPesos = (n) => `$ ${Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const textoBasico = (n) => (numero(n) ? `${fmtPesos(numero(n))} + Adicionales de Convenio` : '');

// Título del convenio (II letras / III romanos): primero el convenio de la silla, después el puesto de convenio
// con esa categoría; la categoría sola solo si no hay otra pista ("I" puede ser letra del II o romano del III).
export function tituloPropuesta(p = {}, puestos = []) {
  const cat = String(p?.categoria || '').trim().toUpperCase();
  if (/^III\b|servicios especiales/i.test(p?.convenio || '')) return 'III';
  if (/^II\b|mantenimiento y producci/i.test(p?.convenio || '')) return 'II';
  const pc = String(p?.puesto_convenio || '').trim().toLowerCase();
  const m = puestos.filter((x) => String(x.puesto || '').trim().toLowerCase() === pc && String(x.categoria || '').toUpperCase() === cat);
  if (m.length === 1) return m[0].titulo;
  return tituloDe(cat) || '';
}

export function datosPropuesta(c = {}, p = {}, { yacimientos = [], puestos = [] } = {}) {
  const yac = yacimientos.find((y) => y.codigo === p?.yacimiento);
  return {
    saludo: saludoDe(c.nombre || p?.candidato_nombre),
    nombre: String(c.nombre || p?.candidato_nombre || '').toUpperCase(),
    dni: fmtDni(c.dni),
    convenio: CONVENIOS[p?.encuadre || 'PP'] || p?.convenio || '',
    funcion: p?.puesto_convenio || p?.puesto || c.posicion || '',
    categoria: p?.categoria || '',
    titulo: tituloPropuesta(p, puestos),
    basico: numero(p?.basico),
    modalidad: MODALIDADES[0],
    lugar: yac ? `${yac.nombre} (${yac.codigo})` : (p?.yacimiento || c.area || ''),
    fecha_ingreso: p?.fecha_ingreso || c.fecha_ingreso || '',
  };
}
// Gimnasio en campamento: solo Fortín de Piedra y Los Toldos II Este
export const tieneGimnasio = (lugar) => /\b(FDP|LT2E)\b|fort[ií]n de piedra|los toldos ii este/i.test(String(lugar || ''));
// Lo que falta para generar la carta
export const faltantesPropuesta = (d) => [['nombre', 'Apellido y nombre'], ['dni', 'DNI'], ['convenio', 'Convenio'], ['categoria', 'Categoría'], ['basico', 'Sueldo básico'], ['modalidad', 'Modalidad de contrato']]
  .filter(([k]) => !d[k]).map(([, l]) => l);
export const nombreArchivo = (nombre) => `Propuesta_EFiS_${String(nombre || 'candidato').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}.pdf`;
