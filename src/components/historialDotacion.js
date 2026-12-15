// Historial de una persona en la estructura (nóminas mensuales de SAP), mes a mes:
// ingreso, rotaciones de CECO, cambios de función, salidas y regresos. Solo RRHH.
import './historialDotacion.css';
import { html } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { historialPersona } from '../lib/nominaMensual.js';
import { etiquetaMes } from '../lib/dotacion.js';

let mesesCache = null;
export async function mesesCargados() {
  if (mesesCache) return mesesCache;
  const { data, error } = await sb.rpc('dotacion_resumen');
  if (error) throw error;
  const meses = [...new Set((data?.cecos || []).map((c) => c.mes))].sort();
  if (meses.length) mesesCache = meses;
  return meses;
}
export const olvidarMeses = () => { mesesCache = null; };

const dig = (v) => String(v || '').replace(/\D/g, '');
const lugar = (f) => [f.yacimiento, f.ceco ? `CECO ${f.ceco}` : '', f.funcion, f.posicion ? `POS ${f.posicion}` : ''].filter(Boolean).join(' · ');

const CAMPO = { yacimiento: 'yacimiento', sector: 'sector', encuadre: 'encuadre' };
const ORIG = { manual: 'movimiento cargado a mano', nomina: 'cambio en la Nómina' };
const TXT = { inicio: 'Primer mes con datos', ingreso: 'Ingresó', regreso: 'Volvió a la nómina', rotacion: 'Rotó de CECO', funcion: 'Cambio de función', salida: 'Dejó de figurar' };

// La rotación se lee por yacimiento: de dónde a dónde; si no cambia, es un cambio de CECO dentro del mismo.
export const rotacionTxt = (h) => (h.de?.yacimiento && h.a?.yacimiento && h.de.yacimiento !== h.a.yacimiento
  ? `Rotó de ${h.de.yacimiento} a ${h.a.yacimiento}` : `Cambio de CECO${h.a?.yacimiento ? ` (${h.a.yacimiento})` : ''}`);

export function historialHtml(hitos, ultimoMes) {
  if (!hitos.length) return html`<p class="vacio">No figura en las nóminas mensuales cargadas.</p>`;
  const ultimo = hitos.filter((h) => h.tipo !== 'ajuste').at(-1);
  const sigue = ultimo?.tipo !== 'salida' && ultimoMes;
  return html`<ol class="dt-tl">${hitos.map((h) => (h.tipo === 'ajuste' ? html`<li class="dt-tl-ajuste">
      <span class="dt-tl-mes">${etiquetaMes(h.mes)}</span> <b>Cambio de ${CAMPO[h.campo]}: ${h.valor}</b>
      <div class="dt-tl-det">${[ORIG[h.origen], h.nota].filter(Boolean).join(' · ')}</div></li>` : html`<li class="dt-tl-${h.tipo}">
      <span class="dt-tl-mes">${etiquetaMes(h.mes)}</span> <b>${h.tipo === 'rotacion' ? rotacionTxt(h) : TXT[h.tipo]}</b>
      <div class="dt-tl-det">${h.tipo === 'rotacion' ? `CECO ${h.de.ceco} → ${h.a.ceco}${h.a.funcion && h.a.funcion !== h.de.funcion ? ` · ${h.a.funcion}` : ''}`
        : h.tipo === 'funcion' ? `${h.de.funcion} → ${h.a.funcion}`
          : h.tipo === 'salida' ? `Último mes: ${etiquetaMes(h.de.mes)} · ${lugar(h.de)}` : lugar(h.a)}</div></li>`))}
    ${sigue ? html`<li class="dt-tl-hoy"><span class="dt-tl-mes">${etiquetaMes(ultimoMes)}</span> <b>Sigue en la nómina</b></li>` : ''}</ol>`;
}

// Arma el historial de una persona (devuelve HTML). RRHH busca por DNI; el lector
// con permiso Dotación, por la clave que le da la base (nunca recibe el DNI).
export async function historialDe(dni, { clave } = {}) {
  const d = clave ? String(clave) : dig(dni);
  if (!d) return html`<p class="vacio">Sin DNI: no se puede buscar en las nóminas mensuales.</p>`;
  const [meses, { data, error }, aj] = await Promise.all([mesesCargados(),
    sb.from(clave ? 'nomina_mensual_dotacion' : 'nomina_mensual').select('mes, ceco, funcion, yacimiento, sector, posicion, agrupacion').eq(clave ? 'clave' : 'dni', d).order('mes').order('id'),
    sb.from(clave ? 'dotacion_ajustes_dotacion' : 'dotacion_ajustes').select('campo, desde, valor, nota, origen').eq(clave ? 'clave' : 'dni', d)]);
  if (error) throw error;
  if (!meses.length) return html`<p class="vacio">Todavía no hay nóminas mensuales cargadas.</p>`;
  const filas = data || [];
  // movimientos cargados a mano o desde la Nómina (los de CECO ya salen como rotación)
  const manuales = (aj.data || []).filter((a) => a.origen !== 'sap').map((a) => ({ tipo: 'ajuste', mes: String(a.desde).slice(0, 10), ...a }));
  const hitos = [...historialPersona(filas, meses), ...manuales].sort((a, b) => a.mes.localeCompare(b.mes) || (a.tipo === 'ajuste') - (b.tipo === 'ajuste'));
  const ultimo = meses.at(-1);
  return historialHtml(hitos, filas.some((f) => f.mes === ultimo) ? ultimo : null);
}
