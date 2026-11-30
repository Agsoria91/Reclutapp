// Tabla salarial del convenio 644/12: bruto mensual por vigencia (paritaria), título, categoría y diagrama.
// Título II = letras (Mantenimiento y Producción); Título III = números romanos (Servicios Especiales).
export const DIAGRAMAS = [
  ['5x2', '5x2 · Lun a Vie 8 h (garantizado)'],
  ['1x1_24', '1x1 · 7x7 24 h c/ pernocte s/ guardia'],
  ['1x1_12', '1x1 · 7x7 12 h c/ pernocte c/ guardia'],
  ['2x1_12', '2x1 · 10x5 12 h s/ pernocte c/ guardia'],
  ['2x1_24', '2x1 · 10x5 24 h c/ pernocte 10% s/ guardia'],
];
export const diagramaLabel = (k) => DIAGRAMAS.find(([x]) => x === k)?.[1] || '';
export const TOLERANCIA = 0.10;

const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
const n = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Diagrama y turno de la silla → columna de la tabla (1x1 = 7x7; 2x1 = 10x5; 5x2 = Lun a Vie 8 h)
export function diagramaDe(diagrama, turno) {
  const d = n(diagrama).replace(/\s/g, ''); const t = n(turno);
  const h24 = /24/.test(t);
  if (!d) return null;
  if (/^(lav|5x2|lunavie|lunesaviernes)/.test(d)) return '5x2';
  if (/^(1x1|7x7|14x14)/.test(d)) return h24 ? '1x1_24' : '1x1_12';
  if (/^(2x1|10x5|14x7)/.test(d)) return h24 ? '2x1_24' : '2x1_12';
  return null;
}

// Título de una categoría suelta (sin puesto de convenio): letras → II, romanos de 2+ caracteres → III.
// "I" es ambigua (letra I del Título II o romano I del Título III): sin más datos se toma la letra.
export function tituloDe(categoria, convenio) {
  const c = String(categoria || '').trim().toUpperCase();
  if (/^III\b|servicios especiales/i.test(String(convenio || ''))) return 'III';
  if (/^II\b|mantenimiento y producci/i.test(String(convenio || ''))) return 'II';
  if (c.length > 1 && ROMANOS.includes(c)) return 'III';
  return /^[A-Z]$/.test(c) ? 'II' : null;
}

// Orden natural de las categorías: letras A, B, C… y romanos I, II, III…
export function ordenCategoria(a, b) {
  const ra = ROMANOS.indexOf(a); const rb = ROMANOS.indexOf(b);
  return ra >= 0 && rb >= 0 ? ra - rb : String(a).localeCompare(String(b));
}

// Vigencia que corresponde a una fecha: la última que empezó antes o ese día (o la más vieja si todas son futuras)
export function vigenciaDe(tabla, hoy) {
  const vs = [...new Set(tabla.map((r) => r.vigencia))].sort();
  return vs.filter((v) => v <= hoy).at(-1) || vs[0] || null;
}

// Referencia salarial para un puesto/categoría y diagrama
export function referencia({ puesto, titulo, categoria, convenio, diagrama }, { tabla = [], puestos = [], hoy }) {
  let tit = titulo; let cat = categoria;
  if (puesto) {
    const p = puestos.filter((x) => n(x.puesto) === n(puesto));
    const elegido = p.find((x) => x.titulo === tit) || (p.length === 1 ? p[0] : p.find((x) => x.titulo === tituloDe(cat, convenio)));
    if (elegido) { tit = elegido.titulo; cat = elegido.categoria; }
  }
  if (!cat) return null;
  tit = tit || tituloDe(cat, convenio);
  const vig = vigenciaDe(tabla, hoy);
  const fila = tabla.find((r) => r.vigencia === vig && r.titulo === tit && r.categoria === cat && r.diagrama === diagrama);
  return { titulo: tit, categoria: cat, diagrama, vigencia: vig, bruto: fila?.bruto ? Number(fila.bruto) : null };
}

// Pretensión contra el bruto de referencia (±10 % se considera dentro)
export function compararSalario(remu, bruto, tol = TOLERANCIA) {
  if (!remu || !bruto) return null;
  if (remu > bruto * (1 + tol)) return 'arriba';
  if (remu < bruto * (1 - tol)) return 'abajo';
  return 'dentro';
}
