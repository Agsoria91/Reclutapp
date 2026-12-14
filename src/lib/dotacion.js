// Evolución de la dotación: cálculos puros sobre el resumen de la base
// (dotacion_resumen: cecos por mes, pedido del consolidado y movimientos).

export const SIN_DIVISION = 'Sin división en consolidado';
export const COMPARTIDO = 'CECO compartido';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export const etiquetaMes = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]}-${mes.slice(2, 4)}`;
export const mesLargo = (mes) => `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
export const mesAnterior = (mes) => {
  const [a, m] = mes.split('-').map(Number);
  return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`;
};
const num = (v) => Number(v) || 0;

// Pedido por "mes|CECO" (para leer rotaciones como optimización o hueco).
export function mapaPedido(pedido = []) {
  const m = new Map();
  for (const p of pedido) m.set(`${p.mes}|${p.ceco}`, (m.get(`${p.mes}|${p.ceco}`) || 0) + num(p.cantidad));
  return m;
}

// Totales por mes de nómina cargado (los meses del consolidado sin nómina no se muestran).
export function totalesMeses(res) {
  const porMes = new Map();
  for (const c of res?.cecos || []) {
    const t = porMes.get(c.mes) || { mes: c.mes, posiciones: 0, aprobadas: 0, personas: 0, pedido: null };
    t.posiciones += num(c.posiciones); t.aprobadas += num(c.aprobadas); t.personas += num(c.personas);
    porMes.set(c.mes, t);
  }
  for (const p of res?.pedido || []) {
    const t = porMes.get(p.mes);
    if (t) t.pedido = (t.pedido || 0) + num(p.cantidad);
  }
  const mov = new Map((res?.movimientos || []).map((m) => [m.mes, m]));
  return [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes)).map((t) => {
    const m = mov.get(t.mes) || {};
    return { ...t, vacantes: Math.max(0, t.posiciones - t.personas), ingresos: m.ingresos ?? null, bajas: m.bajas ?? null, rotaciones: m.rotaciones ?? null };
  });
}

// Pedido contra personas de un mes, por división del consolidado. Un CECO que el
// consolidado reparte en varias divisiones no se puede partir (cada persona tiene
// un solo CECO): va a la fila "CECO compartido". Los CECO que el consolidado no
// tiene van a "Sin división en consolidado".
export function porDivision(res, mes) {
  const divs = new Map(); // ceco -> Set(divisiones)  (de cualquier mes del consolidado)
  for (const p of res?.pedido || []) {
    if (!divs.has(p.ceco)) divs.set(p.ceco, new Set());
    if (p.division) divs.get(p.ceco).add(p.division);
  }
  const hayPedido = (res?.pedido || []).some((p) => p.mes === mes);
  const pedidoMes = new Map();
  for (const p of res?.pedido || []) if (p.mes === mes) pedidoMes.set(p.ceco, (pedidoMes.get(p.ceco) || 0) + num(p.cantidad));
  const personas = new Map();
  for (const c of res?.cecos || []) if (c.mes === mes) personas.set(c.ceco || '', num(c.personas));
  const filas = new Map();
  for (const ceco of new Set([...pedidoMes.keys(), ...personas.keys()])) {
    const ds = divs.get(ceco);
    const division = !ds || !ds.size ? SIN_DIVISION : ds.size > 1 ? COMPARTIDO : [...ds][0];
    const f = filas.get(division) || { division, pedido: hayPedido ? 0 : null, personas: 0, cecos: [] };
    const ped = hayPedido ? (pedidoMes.get(ceco) || 0) : null;
    const per = personas.get(ceco) || 0;
    if (!ped && !per) continue;
    if (hayPedido) f.pedido += ped;
    f.personas += per;
    f.cecos.push({ ceco: ceco || 'Sin CECO', pedido: ped, personas: per, divisiones: ds ? [...ds] : [] });
    filas.set(division, f);
  }
  const orden = (f) => (f.division === COMPARTIDO ? 1 : f.division === SIN_DIVISION ? 2 : 0);
  return [...filas.values()].map((f) => ({ ...f, cecos: f.cecos.sort((a, b) => a.ceco.localeCompare(b.ceco)) }))
    .sort((a, b) => orden(a) - orden(b) || (b.pedido ?? b.personas) - (a.pedido ?? a.personas) || a.division.localeCompare(b.division));
}

const dig = (v) => String(v || '').replace(/\D/g, '');

// Nómina de la app contra la última nómina mensual (por DNI): CECO que falta
// (se puede completar), CECO distinto (para revisar) y POS distinta.
export function revisarContraNomina(filasMes, nomina) {
  const sap = new Map();
  for (const f of filasMes) if (f.ocupada && f.dni && !sap.has(f.dni)) sap.set(f.dni, f);
  const faltaCeco = []; const cecoDistinto = []; let enApp = 0;
  for (const n of nomina) {
    if (n.estado === 'baja') continue;
    const f = sap.get(dig(n.dni));
    if (!f) continue;
    enApp++;
    if (!f.ceco) continue;
    if (!n.ceco) faltaCeco.push({ id: n.id, nombre: n.nombre, ceco: f.ceco });
    else if (n.ceco.trim().toUpperCase() !== f.ceco) cecoDistinto.push({ id: n.id, nombre: n.nombre, app: n.ceco, sap: f.ceco, operacion: f.operacion });
  }
  return { enSap: sap.size, enApp, faltaCeco, cecoDistinto };
}
