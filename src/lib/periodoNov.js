// Período de novedades: lleva el nombre del mes en que se liquida y toma las novedades variables
// del mes calendario anterior completo ("mes vencido", regla vigente desde marzo 2025:
// Marzo 2025 = novedades del 01/02 al 28/02/2025). Se guarda como el día 1 del mes de liquidación.
// La 1.ª quincena va del 1 al 15 y la 2.ª del 16 a fin de mes.
export const CORTE = 15;
const SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const finDe = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const mesSiguiente = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : iso(y, m + 1, 1); };
export const mesAnterior = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12-01` : iso(y, m - 1, 1); };

// '2025-03-01' → { desde: '2025-02-01', hasta: '2025-02-28' }
export function rangoPeriodo(periodo) {
  const [y, m] = periodo.split('-').map(Number);
  const [ya, ma] = m === 1 ? [y - 1, 12] : [y, m - 1];
  return { desde: iso(ya, ma, 1), hasta: iso(ya, ma, finDe(ya, ma)) };
}

// Período al que pertenece una fecha: el del mes siguiente (las novedades de febrero se liquidan en marzo)
export const periodoDe = (fecha) => mesSiguiente(`${fecha.slice(0, 7)}-01`);

export const enPeriodo = (fecha, periodo) => { const r = rangoPeriodo(periodo); return fecha >= r.desde && fecha <= r.hasta; };

// 1.ª quincena: 1 al 15 · 2.ª: 16 a fin de mes
export const quincenaDe = (fecha) => (Number(fecha.slice(8, 10)) > CORTE ? 2 : 1);

// Días del período en orden: [{ fecha, d, sem, mes, quincena, primeroDelMes }]
export function diasDelPeriodo(periodo) {
  const { desde, hasta } = rangoPeriodo(periodo);
  const out = [];
  const f = new Date(desde + 'T12:00:00Z');
  while (f.toISOString().slice(0, 10) <= hasta) {
    const s = f.toISOString().slice(0, 10);
    const d = f.getUTCDate();
    out.push({ fecha: s, d, sem: SEM[f.getUTCDay()], mes: Number(s.slice(5, 7)), quincena: quincenaDe(s), primeroDelMes: d === 1 });
    f.setUTCDate(d + 1);
  }
  return out;
}

const dm = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const dmy = (s) => `${dm(s)}/${s.slice(0, 4)}`;
// "01/02/2025 al 28/02/2025"
export const textoRango = (periodo) => { const r = rangoPeriodo(periodo); return `${dmy(r.desde)} al ${dmy(r.hasta)}`; };
// "01/02 al 28/02"
export const textoRangoCorto = (periodo) => { const r = rangoPeriodo(periodo); return `${dm(r.desde)} al ${dm(r.hasta)}`; };
// "1 al 15/02" (1.ª) o "16 al 28/02" (2.ª)
export function textoQuincena(periodo, q) {
  const { desde, hasta } = rangoPeriodo(periodo);
  return q === 1 ? `1 al ${CORTE}/${desde.slice(5, 7)}` : `${CORTE + 1} al ${hasta.slice(8, 10)}/${hasta.slice(5, 7)}`;
}
export const nombreMesDe = (periodo) => MESES[Number(periodo.slice(5, 7)) - 1];
// Mes de las novedades de un período ('2025-03-01' → '2025-02-01')
export const mesNovedades = (periodo) => mesAnterior(periodo);
