// Control de recibos: lee el texto de un recibo de sueldo en PDF (formato EFiS / SAP) y compara las cantidades
// de los conceptos que salen del parte diario con las novedades del período. Solo cantidades: no se juzgan importes.
// El PDF se lee en el navegador y no se guarda.
import { CALCULADOS } from './envioLiquidaciones.js';

// "1.234,56" → 1234.56 · "0,52-" → -0.52
export function numAR(s) {
  const t = String(s ?? '').trim();
  if (!/^-?[\d.]+(,\d+)?-?$/.test(t)) return null;
  const neg = t.startsWith('-') || t.endsWith('-');
  const v = Number(t.replace(/-/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) ? (neg ? -v : v) : null;
}

// Agrupa los fragmentos de texto de una página en renglones (de arriba hacia abajo). items: [{ x, y, s }]
export function renglones(items, tol = 2.5) {
  const it = items.filter((i) => String(i.s).trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const out = [];
  for (const i of it) {
    const r = out[out.length - 1];
    if (r && Math.abs(r.y - i.y) <= tol) r.items.push(i); else out.push({ y: i.y, items: [i] });
  }
  for (const r of out) r.items.sort((a, b) => a.x - b.x);
  return out;
}

const tiene = (r, txt) => r.items.some((i) => String(i.s).trim().toUpperCase() === txt);
const cerca = (row, x) => row.items.reduce((m, i) => (!m || Math.abs(i.x - x) < Math.abs(m.x - x) ? i : m), null)?.s?.trim() || '';
const xDe = (r, txt) => r.items.find((i) => String(i.s).trim().toUpperCase() === txt)?.x;

// Encabezado y conceptos de una página
export function leerPagina(rows) {
  const cab = {};
  const iMes = rows.findIndex((r) => tiene(r, 'MES') && tiene(r, 'AÑO'));
  if (iMes >= 0) {
    const v = rows.slice(iMes + 1, iMes + 5).find((r) => r.items.some((i) => /^\d{6,10}$/.test(String(i.s).trim())));
    if (v) {
      cab.mes = Number(cerca(v, xDe(rows[iMes], 'MES'))) || null;
      cab.anio = Number(cerca(v, xDe(rows[iMes], 'AÑO'))) || null;
      const xl = rows[iMes].items.find((i) => /LEGAJO/i.test(i.s))?.x;
      if (xl != null) cab.legajo = cerca(v, xl);
      const xn = rows[iMes].items.find((i) => /APELLIDO/i.test(i.s))?.x;
      if (xn != null) cab.nombre = cerca(v, xn);
    }
  }
  const iCuil = rows.findIndex((r) => r.items.some((i) => /C\.?U\.?I\.?L/i.test(i.s)));
  if (iCuil >= 0) {
    const v = rows.slice(iCuil + 1, iCuil + 4).find((r) => r.items.some((i) => /^\d{2}-\d{7,8}-\d$/.test(String(i.s).trim())));
    if (v) {
      cab.cuil = v.items.find((i) => /^\d{2}-\d{7,8}-\d$/.test(String(i.s).trim())).s.trim();
      cab.ingreso = v.items.find((i) => /^\d{2}\.\d{2}\.\d{4}$/.test(String(i.s).trim()))?.s.trim() || '';
      cab.categoria = v.items.find((i) => /CAT/i.test(i.s))?.s.trim() || '';
      const xc = rows[iCuil].items.find((i) => /CENTRO/i.test(i.s))?.x;
      if (xc != null) cab.ceco = cerca(v, xc);
    }
  }
  const conceptos = [];
  let col = null;
  for (const r of rows) {
    if (tiene(r, 'CANTIDAD') && tiene(r, 'HABERES')) { col = { cant: xDe(r, 'CANTIDAD'), hab: xDe(r, 'HABERES'), desc: xDe(r, 'DESCUENTOS') ?? Infinity }; continue; }
    if (!col) continue;
    const t0 = String(r.items[0].s).trim();
    if (/^(Contin|Ref\.|SON:|COMPOSICI)/i.test(t0)) { col = null; continue; }
    const m = /^([/0-9A-Z]{3,4})\s+(.*)$/.exec(t0);
    if (!m || r.items[0].x > col.cant - 40) continue;
    const c = { codigo: m[1], concepto: m[2].trim(), cantidad: null, haberes: null, descuentos: null };
    for (const i of r.items.slice(1)) {
      const v = numAR(i.s);
      if (v == null) { if (i.x < col.cant - 20) c.concepto += ` ${String(i.s).trim()}`; continue; }
      if (i.x < col.hab - 10) c.cantidad = v; else if (i.x < col.desc - 10) c.haberes = v; else c.descuentos = v;
    }
    conceptos.push(c);
  }
  return { cab, conceptos };
}

// Varias páginas (uno o varios recibos en el mismo PDF): las páginas de la misma persona y mes se juntan.
export function leerRecibos(paginas) {
  const out = [];
  for (const rows of paginas) {
    const { cab, conceptos } = leerPagina(rows);
    if (!cab.cuil && !cab.legajo) continue;
    const prev = out[out.length - 1];
    if (prev && prev.cuil === cab.cuil && prev.mes === cab.mes && prev.anio === cab.anio) prev.conceptos.push(...conceptos);
    else out.push({ ...cab, conceptos });
  }
  for (const r of out) {
    r.dni = r.cuil ? String(Number(r.cuil.split('-')[1])) : '';
    r.periodo = r.mes && r.anio ? `${r.anio}-${String(r.mes).padStart(2, '0')}-01` : '';
  }
  return out;
}

// ---------- comparación ----------
// Códigos que en el recibo aparecen con otro número que en el envío a Liquidaciones
export const ALIAS = { 3099: '1612', 3186: '1682', '309B': '309A', 1615: '3244', '0324': '1070', '0307': '1059', 3154: '3254' };
const HORAS = new Set(['1703', '1704', '1716', '1717', '1713', '1714', '1715', '1719', '1729', '1682', '3255', '1735', '1734']);
export const COMPOSICION = { 1612: 'Viandas + vianda paro planta.', 3244: 'Campamento + desarraigo al 20 %.', '309A': 'Vianda extra + vianda acuerdo PP.' };
const CALC = new Map(CALCULADOS.map(([, cod, nombre, f]) => [cod, { nombre, f }]));
export const codigoParte = (cod) => { const c = String(cod).toUpperCase(); return ALIAS[c] || (CALC.has(c) || c === '3254' ? c : null); };
const r2 = (v) => Math.round(v * 100) / 100;
export const fmtN = (v) => (v == null ? '—' : r2(v).toLocaleString('es-AR', { maximumFractionDigits: 2 }));
const dm = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
const esAus = (d) => (Number(d.aus_ca) || 0) + (Number(d.aus_sa) || 0) > 0 || String(d.codigo || '').toUpperCase() === 'AU';

// recibo: { conceptos }, dias: días del parte de la persona en el período, opts.encuadre (PJ y FC no controlan presentismo)
export function compararRecibo(recibo, dias = [], { encuadre = 'PP' } = {}) {
  const enRecibo = new Map(); // código del parte → { cantidad, conCantidad, codigos }
  const fijos = [];
  for (const c of recibo.conceptos || []) {
    const cod = codigoParte(c.codigo);
    if (!cod) { fijos.push(c); continue; }
    if (cod === '3254') continue; // presentismo: se controla aparte, contra las ausencias
    const e = enRecibo.get(cod) || { cantidad: 0, sinCant: false, codigos: [] };
    if (c.cantidad == null) e.sinCant = true; else e.cantidad += c.cantidad; // una reversión de otro mes viene con cantidad negativa
    e.codigos.push(c.codigo);
    enRecibo.set(cod, e);
  }
  const filas = [];
  for (const [cod, { nombre, f }] of CALC) {
    const diasCon = dias.map((d) => ({ fecha: d.fecha, v: r2(f(d)) })).filter((x) => x.v);
    const nov = r2(diasCon.reduce((a, x) => a + x.v, 0));
    const e = enRecibo.get(cod);
    if (!e && !nov) continue;
    const u = HORAS.has(cod) ? ' h' : '';
    const rec = e ? r2(e.cantidad) : 0;
    const dif = r2(rec - nov);
    const nd = diasCon.length; const dTxt = `${nd} ${nd === 1 ? 'día' : 'días'}`;
    let estado; let lectura;
    if (e?.sinCant) { estado = 'revisar'; lectura = 'El recibo lo paga sin cantidad: no se puede comparar con el parte.'; }
    else if (!dif) { estado = 'ok'; lectura = COMPOSICION[cod] || ''; }
    else if (!e) { estado = 'falta'; lectura = `El parte informa ${fmtN(nov)}${u} (${dTxt}) y el recibo no lo paga. Reclamar a Liquidaciones.`; }
    else if (dif > 0) {
      estado = 'mas';
      lectura = nov ? `El parte suma ${fmtN(nov)}${u} en ${dTxt}. ${HORAS.has(cod) ? 'Las' : 'Los'} ${fmtN(dif)}${u} de más no salen del parte: puede ser un ajuste posterior al envío (guardias, ajuste de relevos) o un retroactivo. Pedir el detalle a Liquidaciones.`
        : 'El parte no informa este concepto en el período. Puede ser un ajuste posterior al envío o un retroactivo de otro mes: pedir el detalle a Liquidaciones.';
    } else { estado = 'menos'; lectura = `El recibo paga ${fmtN(-dif)}${u} menos de lo que informa el parte (${fmtN(nov)}${u} en ${dTxt}). Reclamar la diferencia a Liquidaciones.`; }
    filas.push({ cod, codRecibo: e?.codigos.join(' · ') || cod, nombre, recibo: e ? (e.sinCant ? null : rec) : null, novedades: nov, dif: e?.sinCant ? null : dif, estado, lectura, u, dias: diasCon });
  }
  // Presentismo: se pierde con ausencias
  const pres = (recibo.conceptos || []).some((c) => codigoParte(c.codigo) === '3254' && (c.haberes || 0) > 0);
  const aus = dias.filter(esAus);
  const controlaPres = !/^(PJ|FC|fuera|jer)/i.test(String(encuadre || ''));
  if (controlaPres && (pres || dias.length)) {
    const fechas = aus.map((d) => dm(d.fecha)).join(', ');
    let estado = 'ok'; let lectura = 'Sin ausencias en el período.';
    if (pres && aus.length) { estado = 'mas'; lectura = `Cobra presentismo con ${aus.length} ${aus.length === 1 ? 'ausencia' : 'ausencias'} en el período (${fechas}). Consultar a Liquidaciones.`; }
    else if (!pres && aus.length) lectura = `No cobra presentismo: ${aus.length} ${aus.length === 1 ? 'ausencia' : 'ausencias'} en el período (${fechas}).`;
    else if (!pres) { estado = 'revisar'; lectura = 'No cobra presentismo y el parte no tiene ausencias. Consultar a Liquidaciones.'; }
    filas.push({ cod: '3254', codRecibo: '3254', nombre: 'Presentismo', recibo: pres ? 'Cobra' : 'No cobra', novedades: `${aus.length} ${aus.length === 1 ? 'ausencia' : 'ausencias'}`, dif: null, estado, lectura, u: '', dias: aus.map((d) => ({ fecha: d.fecha, v: null })), presentismo: true });
  }
  const orden = { mas: 0, falta: 0, menos: 0, revisar: 1, ok: 2 };
  filas.sort((a, b) => orden[a.estado] - orden[b.estado]);
  const difs = filas.filter((x) => ['mas', 'falta', 'menos'].includes(x.estado));
  const rev = filas.filter((x) => x.estado === 'revisar');
  const veredicto = difs.length ? 'dif' : rev.length ? 'revisar' : 'ok';
  return { filas, fijos, veredicto, difs: difs.length, revisar: rev.length, ok: filas.filter((x) => x.estado === 'ok').length, resumen: resumen(filas, difs, rev) };
}

function frase(x) {
  if (x.presentismo) return x.estado === 'mas' ? `cobra presentismo con ${x.novedades}` : 'no paga presentismo aunque el parte no tiene ausencias';
  const n = x.nombre.charAt(0).toLowerCase() + x.nombre.slice(1);
  if (x.estado === 'falta') return `no trae ${n} (${fmtN(x.novedades)}${x.u})`;
  if (x.estado === 'mas') return `paga ${fmtN(x.dif)}${x.u} más de ${n}`;
  if (x.estado === 'menos') return `paga ${fmtN(-x.dif)}${x.u} menos de ${n}`;
  return `${n} sin cantidad`;
}
function resumen(filas, difs, rev) {
  const n = filas.length;
  if (!difs.length && !rev.length) return { titulo: 'Bien liquidado', texto: n ? `${n === 1 ? 'La cantidad que sale' : `Las ${n} cantidades que salen`} del parte ${n === 1 ? 'coincide' : 'coinciden'} con el recibo.` : 'El parte no tiene conceptos variables en el período.', corto: n ? `Coinciden los ${n} conceptos del parte` : 'Sin conceptos variables' };
  const lista = [...difs, ...rev].map(frase);
  const txt = lista.join(', ').replace(/, ([^,]*)$/, ' y $1');
  const okN = filas.length - difs.length - rev.length;
  return {
    titulo: difs.length ? `Hay diferencias en ${difs.length} de ${n} conceptos del parte` : `Para revisar: ${rev.length} de ${n} conceptos`,
    texto: `El recibo ${txt}.${okN ? ` ${okN === 1 ? 'La otra cantidad coincide' : `Las otras ${okN} cantidades coinciden`}.` : ''}`,
    corto: lista.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(' · '),
  };
}

// Busca a la persona del recibo en el período: por DNI (del CUIL) y, si no, por Nº de personal
export function personaDeRecibo(recibo, personal = []) {
  const dni = String(recibo.dni || '');
  const leg = String(recibo.legajo || '').replace(/^0+/, '');
  return personal.find((p) => dni && String(p.dni || '').replace(/^0+/, '') === dni)
    || personal.find((p) => leg && String(p.nro_pers || '').replace(/^0+/, '') === leg) || null;
}
