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
  for (const c of res?.cecos || []) if (c.mes === mes) personas.set(c.ceco || '', (personas.get(c.ceco || '') || 0) + num(c.personas));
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

// ---------------------------------------------------------------- filtros y período
// Mismos filtros que la Nómina (yacimiento, sector, encuadre) más la gerencia de SAP.
export const DIMS_DOT = ['yacimiento', 'sector', 'encuadre', 'gerencia'];
export const valorDim = (r, d) => (r?.[d] && String(r[d]).trim()) || 'Sin dato';
export const hayFiltros = (f) => DIMS_DOT.some((d) => f?.[d]?.size);
export const pasaFiltros = (r, f, salvo = null) => DIMS_DOT.every((d) => d === salvo || !f?.[d]?.size || f[d].has(valorDim(r, d)));

// Resumen recortado a los filtros: lo pedido se cuenta por CECO (si el CECO tiene
// posiciones que pasan el filtro). Los movimientos del resumen son totales sin filtro.
export function filtrarRes(res, f) {
  if (!res || !hayFiltros(f)) return res;
  const cecos = (res.cecos || []).filter((c) => pasaFiltros(c, f));
  const ok = new Set(cecos.map((c) => c.ceco));
  return { ...res, cecos, pedido: (res.pedido || []).filter((p) => ok.has(p.ceco)), movimientos: [] };
}

// Opciones de un filtro con la cantidad de personas al corte (con los demás filtros).
export function opcionesDim(res, mes, f, dim) {
  const m = new Map();
  for (const c of res?.cecos || []) {
    if (c.mes !== mes || !pasaFiltros(c, f, dim)) continue;
    const v = valorDim(c, dim); m.set(v, (m.get(v) || 0) + num(c.personas));
  }
  for (const v of f?.[dim] || []) if (!m.has(v)) m.set(v, 0);
  return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'es'));
}

// Meses elegidos (o el último cargado si no hay elección), corte y mes de comparación.
export function periodo(cargados, elegidos) {
  const sel = [...(elegidos || [])].filter((m) => cargados.includes(m)).sort();
  const meses = sel.length ? sel : cargados.slice(-1);
  const corte = meses.at(-1) || null;
  const previo = meses.length ? mesAnterior(meses[0]) : null;
  return { meses, corte, base: cargados.includes(previo) ? previo : null, elegido: sel.length > 0 };
}

// Movimientos de los meses del período (cada uno contra su mes anterior), filtrados:
// cuenta si el origen o el destino pasa los filtros.
export function movimientosPeriodo(porMes, meses, req, f, calcular) {
  const out = [];
  for (const mes of meses) {
    const antes = porMes.get(mesAnterior(mes)); const ahora = porMes.get(mes);
    if (!antes || !ahora) continue;
    for (const m of calcular(antes, ahora, req)) {
      if (hayFiltros(f) && !(m.de && pasaFiltros(m.de, f)) && !(m.a && pasaFiltros(m.a, f))) continue;
      out.push({ ...m, mes });
    }
  }
  return out;
}

// Personas del período: quienes están al corte más quienes salieron en el período.
// Situación: ingreso (no estaba el mes previo al período), salida (no está al corte) o sigue.
export function personasPeriodo(porMes, per, f) {
  const una = (filas) => { const m = new Map(); for (const x of filas || []) if (x.ocupada && x.dni && !m.has(x.dni)) m.set(x.dni, x); return m; };
  const base = per.base ? una(porMes.get(per.base)) : null;
  const corte = una(porMes.get(per.corte));
  const todas = new Map();
  // quien estaba el mes previo al período y ya no está al corte también salió en el período
  if (base) for (const [dni, x] of base) todas.set(dni, { ...x, ultimoMes: per.base });
  for (const mes of per.meses) for (const [dni, x] of una(porMes.get(mes))) todas.set(dni, { ...x, ultimoMes: mes });
  const out = [];
  for (const [dni, x] of todas) {
    if (!pasaFiltros(x, f)) continue;
    const sigue = corte.has(dni);
    const situacion = !sigue ? 'salida' : base && !base.has(dni) ? 'ingreso' : 'sigue';
    out.push({ ...(sigue ? corte.get(dni) : x), ultimoMes: x.ultimoMes, situacion });
  }
  return out.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
}

// Movimientos cargados por RRHH (correcciones desde un mes; no las de SAP, que ya son rotaciones)
// dentro de los meses del período. La persona se busca en la nómina de ese mes (o el último anterior);
// "de" es su fila del mes anterior con el valor previo. Cuenta si el origen o el destino pasa los filtros.
export function movimientosManuales(ajustes, porMes, meses, f) {
  const dentro = new Set(meses); const out = [];
  const fila = (mes, dni) => (porMes.get(mes) || []).find((x) => x.dni === dni && x.ocupada);
  for (const a of ajustes || []) {
    const mes = String(a.desde || '').slice(0, 10);
    if (a.origen === 'sap' || !dentro.has(mes)) continue;
    const ahora = fila(mes, a.dni); const antes = fila(mesAnterior(mes), a.dni);
    const de = antes ? { ...antes } : ahora ? { ...ahora } : null;
    const destino = { ...(ahora || antes || {}), [a.campo]: a.valor };
    if (hayFiltros(f) && !(de && pasaFiltros(de, f)) && !pasaFiltros(destino, f)) continue;
    out.push({ tipo: 'manual', mes, dni: a.dni, nombre: ahora?.nombre || antes?.nombre || a.nombre || '', campo: a.campo,
      previo: antes?.[a.campo] ?? null, valor: a.valor, nota: a.nota || '', origen: a.origen, de, a: destino });
  }
  return out;
}
