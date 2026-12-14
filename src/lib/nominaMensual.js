// Nóminas mensuales (archivo "ESTRUCTURA_PRINCIPAL (Base) MM-AAAA.xlsx", hoja BASE):
// una fila por posición, ocupada o vacante. Se guardan como fotos por mes para
// ver la evolución de la dotación y el historial de cada persona.
// La clave de la persona es el DNI (ID_META_4 = "DU" + DNI): el Nº de personal
// falta en los ingresos de 2026 y desde septiembre 2026 no viene en ninguna fila.
import { serialAISO } from './xlsxRead.js';

const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const soloDig = (v) => txt(v).replace(/\D/g, '');

// Un nombre de persona: al menos dos palabras con letras y no "Vacante".
export function esNombre(v) {
  const s = txt(v);
  if (!s || /vacant/i.test(s)) return false;
  return (s.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}/g) || []).length >= 2;
}

const aprobada = (ea) => ['SI', 'SÍ', 'APROBADA'].includes(txt(ea).toUpperCase());
const relevo = (v) => { const s = txt(v).toUpperCase(); return s.startsWith('SI') ? true : s.startsWith('NO') ? false : null; };

// Mes del archivo: el de la columna ANIO_NATURAL_MES (el más repetido) o, si
// falta, el "MM-AAAA" del nombre del archivo. Devuelve "AAAA-MM-01".
function mesDe(valores, nombreArchivo) {
  const cuenta = new Map();
  for (const v of valores) {
    let iso = null;
    if (typeof v === 'number') iso = serialAISO(v);
    else if (/^\d{4}-\d{2}/.test(txt(v))) iso = txt(v).slice(0, 10);
    if (iso) { const m = `${iso.slice(0, 7)}-01`; cuenta.set(m, (cuenta.get(m) || 0) + 1); }
  }
  const mejor = [...cuenta].sort((a, b) => b[1] - a[1])[0];
  if (mejor) return mejor[0];
  const m = /(\d{1,2})[-_ .](\d{4})/.exec(nombreArchivo || '');
  return m ? `${m[2]}-${m[1].padStart(2, '0')}-01` : null;
}

// hojas: salida de leerXlsx(). Devuelve { mes, filas, ocupadas, vacantes } o lanza un error claro.
export function leerNominaMensual(hojas, nombreArchivo = '') {
  const hoja = hojas.find((h) => /^base$/i.test(h.nombre.trim()))
    || hojas.find((h) => (h.filas[0] || []).some((c) => txt(c).toUpperCase() === 'ANIO_NATURAL_MES'));
  if (!hoja) throw new Error(`${nombreArchivo || 'El archivo'}: no tiene la hoja BASE de la nómina mensual.`);
  const cab = (hoja.filas[0] || []).map((c) => txt(c).toUpperCase());
  const col = (n) => cab.indexOf(n);
  const faltan = ['POSICION', 'OBJETO_DE_IMPUTACION', 'ID_META_4', 'DESCRIPCION_PERSONA'].filter((n) => col(n) < 0);
  if (faltan.length) throw new Error(`${nombreArchivo || 'El archivo'}: faltan columnas (${faltan.join(', ')}).`);
  const v = (f, n) => (col(n) < 0 ? null : f[col(n)]);
  const datos = hoja.filas.slice(1).filter((f) => f && f.some((c) => txt(c)));
  const mes = mesDe(datos.map((f) => v(f, 'ANIO_NATURAL_MES')), nombreArchivo);
  if (!mes) throw new Error(`${nombreArchivo || 'El archivo'}: no se pudo saber de qué mes es.`);
  const filas = datos.map((f) => {
    const dni = soloDig(v(f, 'ID_META_4'));
    const nombre = txt(v(f, 'DESCRIPCION_PERSONA'));
    const ocupada = !!dni && esNombre(nombre);
    const nro = soloDig(v(f, 'PERSONA'));
    return {
      mes,
      posicion: soloDig(v(f, 'POSICION')) || null,
      posicion_desc: txt(v(f, 'DESCRIPCION_POSICION')) || null,
      funcion: txt(v(f, 'DESCRIPCION_FUNCION')) || txt(v(f, 'DESCRIPCION_POSICION')) || null,
      ceco: txt(v(f, 'OBJETO_DE_IMPUTACION')).toUpperCase() || null,
      gerencia: txt(v(f, 'GERENCIA_JEFATURA')) || null,
      operacion: txt(v(f, 'OPERACION_DETALLE')) || null,
      agrupacion: txt(v(f, 'FLAG_LICENCIA')) || null,
      wc_bc: txt(v(f, 'WC_BC')).toUpperCase() || null,
      aprobada: aprobada(v(f, 'EA')),
      ea: txt(v(f, 'EA')) || null,
      relevo: relevo(v(f, 'RELEVO')),
      ocupada,
      dni: ocupada ? dni : null,
      nro_pers: ocupada && nro.length >= 4 ? nro : null,
      nombre: ocupada ? nombre : null,
    };
  });
  const ocupadas = filas.filter((f) => f.ocupada).length;
  return { mes, filas, ocupadas, vacantes: filas.length - ocupadas };
}

// Personas de un mes: una por DNI (si ocupa dos posiciones, queda la primera).
export function personasDelMes(filas) {
  const m = new Map();
  for (const f of filas) if (f.ocupada && f.dni && !m.has(f.dni)) m.set(f.dni, f);
  return m;
}

const mesAnterior = (mes) => {
  const [a, m] = mes.split('-').map(Number);
  return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`;
};

// Dotación pedida de un CECO en un mes (req: Map "AAAA-MM-01|CECO" -> cantidad).
const pedido = (req, mes, ceco) => (req ? req.get(`${mes}|${ceco}`) : undefined);

// Lectura de una rotación o baja para Dirección: si el CECO de origen bajó su
// dotación pedida ese mismo mes, el movimiento optimiza (no deja silla libre);
// si siguió igual, queda un hueco a cubrir. Sin consolidado para ese mes: null.
export function lectura(req, mes, cecoOrigen) {
  const ahora = pedido(req, mes, cecoOrigen);
  const antes = pedido(req, mesAnterior(mes), cecoOrigen);
  if (ahora === undefined || antes === undefined) return null;
  return ahora < antes ? 'optimizacion' : 'hueco';
}

// Movimientos entre dos fotos seguidas (filas del mes anterior y del mes).
// Rotación = cambió el CECO; cambio de función = mismo CECO, otra función.
// La POS sola no cuenta: en marzo 2025 SAP renumeró casi todas.
export function movimientos(filasAntes, filasMes, req = null) {
  const a = personasDelMes(filasAntes); const b = personasDelMes(filasMes);
  const mes = filasMes[0]?.mes;
  const out = [];
  const dato = (f) => ({ ceco: f.ceco, operacion: f.operacion, funcion: f.funcion, posicion: f.posicion, yacimiento: f.yacimiento, sector: f.sector, encuadre: f.encuadre, gerencia: f.gerencia });
  for (const [dni, f] of b) {
    const p = a.get(dni);
    if (!p) out.push({ tipo: 'ingreso', dni, nombre: f.nombre, a: dato(f) });
    else if (p.ceco !== f.ceco) out.push({ tipo: 'rotacion', dni, nombre: f.nombre, de: dato(p), a: dato(f), lectura: lectura(req, mes, p.ceco) });
    else if (p.funcion && f.funcion && p.funcion !== f.funcion) out.push({ tipo: 'funcion', dni, nombre: f.nombre, de: dato(p), a: dato(f) });
  }
  for (const [dni, p] of a) if (!b.has(dni)) out.push({ tipo: 'baja', dni, nombre: p.nombre, de: dato(p), lectura: lectura(req, mes, p.ceco) });
  return out;
}

// Historial de una persona a partir de sus filas en todos los meses (una por mes).
// Devuelve los hitos: ingreso, rotaciones, cambios de función, salidas y regresos.
export function historialPersona(filasPersona, meses) {
  const porMes = new Map();
  for (const f of filasPersona) if (!porMes.has(f.mes)) porMes.set(f.mes, f);
  const orden = [...meses].sort();
  const hitos = []; let prev = null; let estuvo = false;
  for (const mes of orden) {
    const f = porMes.get(mes);
    if (f && !prev) hitos.push({ mes, tipo: estuvo ? 'regreso' : (mes === orden[0] ? 'inicio' : 'ingreso'), a: f });
    else if (f && prev && prev.ceco !== f.ceco) hitos.push({ mes, tipo: 'rotacion', de: prev, a: f });
    else if (f && prev && prev.funcion && f.funcion && prev.funcion !== f.funcion) hitos.push({ mes, tipo: 'funcion', de: prev, a: f });
    else if (!f && prev) hitos.push({ mes, tipo: 'salida', de: prev });
    if (f) estuvo = true;
    prev = f || null;
  }
  return hitos;
}

// Resumen por mes para el tablero: posiciones, aprobadas, personas, vacantes,
// pedido (si hay consolidado) y cantidad de ingresos, bajas y rotaciones.
export function resumenMeses(porMes, req = null) {
  const meses = [...porMes.keys()].sort();
  return meses.map((mes, i) => {
    const filas = porMes.get(mes);
    const personas = personasDelMes(filas).size;
    let pedidoMes = null;
    if (req) for (const [k, n] of req) if (k.startsWith(`${mes}|`)) pedidoMes = (pedidoMes || 0) + n;
    const prev = i && meses[i - 1] === mesAnterior(mes) ? porMes.get(meses[i - 1]) : null;
    const mv = prev ? movimientos(prev, filas) : [];
    const n = (t) => mv.filter((m) => m.tipo === t).length;
    return { mes, posiciones: filas.length, aprobadas: filas.filter((f) => f.aprobada).length, personas,
      vacantes: filas.length - filas.filter((f) => f.ocupada).length, pedido: pedidoMes,
      ingresos: prev ? n('ingreso') : null, bajas: prev ? n('baja') : null, rotaciones: prev ? n('rotacion') : null };
  });
}
