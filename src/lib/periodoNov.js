// Período de novedades: va del 16 del mes anterior al 15 del mes que le da nombre
// (Enero 2025 = 16/12/2024 al 15/01/2025). Se guarda como el día 1 del mes de cierre ('2025-01-01').
// La 1.ª quincena va del 16 a fin de mes y la 2.ª del 1 al 15.
export const CORTE = 15;
const SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const finDe = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const mesSiguiente = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : iso(y, m + 1, 1); };
export const mesAnterior = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12-01` : iso(y, m - 1, 1); };

// '2025-01-01' → { desde: '2024-12-16', hasta: '2025-01-15' }
export function rangoPeriodo(periodo) {
  const [y, m] = periodo.split('-').map(Number);
  const [ya, ma] = m === 1 ? [y - 1, 12] : [y, m - 1];
  return { desde: iso(ya, ma, CORTE + 1), hasta: iso(y, m, CORTE) };
}

// Período al que pertenece una fecha: del 16 en adelante ya es el período del mes siguiente
export function periodoDe(fecha) {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number);
  const p = iso(y, m, 1);
  return d > CORTE ? mesSiguiente(p) : p;
}

export const enPeriodo = (fecha, periodo) => { const r = rangoPeriodo(periodo); return fecha >= r.desde && fecha <= r.hasta; };

// 1.ª quincena: 16 a fin de mes · 2.ª: 1 al 15
export const quincenaDe = (fecha) => (Number(fecha.slice(8, 10)) > CORTE ? 1 : 2);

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
// "16/12/2024 al 15/01/2025"
export const textoRango = (periodo) => { const r = rangoPeriodo(periodo); return `${dmy(r.desde)} al ${dmy(r.hasta)}`; };
// "16/12 al 15/01"
export const textoRangoCorto = (periodo) => { const r = rangoPeriodo(periodo); return `${dm(r.desde)} al ${dm(r.hasta)}`; };
// "16 al 31/12" (1.ª) o "1 al 15/01" (2.ª)
export function textoQuincena(periodo, q) {
  const { desde, hasta } = rangoPeriodo(periodo);
  const [y, m] = desde.split('-').map(Number);
  return q === 1 ? `${CORTE + 1} al ${finDe(y, m)}/${desde.slice(5, 7)}` : `1 al ${CORTE}/${hasta.slice(5, 7)}`;
}
export const nombreMesDe = (periodo) => MESES[Number(periodo.slice(5, 7)) - 1];
