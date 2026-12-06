// Orden de tablas al tocar el título de una columna: convierte el texto de una celda en un valor comparable.
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };

// → { t: 0, v: número } | { t: 1, v: texto } | null (vacío: siempre al final)
export function valorOrden(texto, { anio = new Date().getFullYear() } = {}) {
  const s = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === '—' || s === '-' || s === '–') return null;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m && (Number(m[2]) > 12 || /^\s*[a-záéíóúñ]/i.test(s.slice(m[0].length)))) m = null; // "3/6 cubiertas" o "14/15" no son fechas
  if (m) { const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : anio; return { t: 0, v: y * 10000 + Number(m[2]) * 100 + Number(m[1]) }; }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return { t: 0, v: Number(m[1] + m[2] + m[3]) };
  m = s.toLowerCase().match(/^([a-zé]{3})[a-zé]*\.?\s+(\d{2}|\d{4})$/);
  if (m && MESES[m[1]]) return { t: 0, v: (m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2])) * 100 + MESES[m[1]] };
  const n = s.replace(/^\$\s*/, '').replace(/\s*(%|h|hs|d|días|día|m|M)$/, '').replace(/\s/g, '');
  if (/^[-−]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(n) || /^[-−]?\d+(,\d+)?$/.test(n)) {
    return { t: 0, v: Number(n.replace('−', '-').replace(/\./g, '').replace(',', '.')) };
  }
  if (/^[-−]?\d+\.\d+$/.test(n)) return { t: 0, v: Number(n.replace('−', '-')) };
  return { t: 1, v: s.toLocaleLowerCase('es') };
}

const coll = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
// dir: 1 ascendente, -1 descendente. Los vacíos van siempre al final; números antes que textos.
export function comparar(a, b, dir = 1) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (a.t !== b.t) return (a.t - b.t) * dir;
  return (a.t === 0 ? a.v - b.v : coll.compare(a.v, b.v)) * dir;
}
