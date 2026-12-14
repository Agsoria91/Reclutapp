// Historial de una persona en la estructura (nóminas mensuales de SAP), mes a mes:
// ingreso, rotaciones de CECO, cambios de función, salidas y regresos. Solo RRHH.
import './historialDotacion.css';
import { html } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { historialPersona } from '../lib/nominaMensual.js';
import { etiquetaMes } from '../lib/dotacion.js';

let mesesCache = null;
async function mesesCargados() {
  if (mesesCache) return mesesCache;
  const { data, error } = await sb.rpc('dotacion_resumen');
  if (error) throw error;
  const meses = [...new Set((data?.cecos || []).map((c) => c.mes))].sort();
  if (meses.length) mesesCache = meses;
  return meses;
}
export const olvidarMeses = () => { mesesCache = null; };

const dig = (v) => String(v || '').replace(/\D/g, '');
const lugar = (f) => [f.operacion, f.ceco ? `CECO ${f.ceco}` : '', f.funcion, f.posicion ? `POS ${f.posicion}` : ''].filter(Boolean).join(' · ');

const TXT = { inicio: 'Primer mes con datos', ingreso: 'Ingresó', regreso: 'Volvió a la nómina', rotacion: 'Rotó de CECO', funcion: 'Cambio de función', salida: 'Dejó de figurar' };

export function historialHtml(hitos, ultimoMes) {
  if (!hitos.length) return html`<p class="vacio">No figura en las nóminas mensuales cargadas.</p>`;
  const ultimo = hitos.at(-1);
  const sigue = ultimo.tipo !== 'salida' && ultimoMes;
  return html`<ol class="dt-tl">${hitos.map((h) => html`<li class="dt-tl-${h.tipo}">
      <span class="dt-tl-mes">${etiquetaMes(h.mes)}</span> <b>${h.tipo === 'rotacion' && h.de.operacion !== h.a.operacion && h.a.operacion ? `Rotó a ${h.a.operacion}` : TXT[h.tipo]}</b>
      <div class="dt-tl-det">${h.tipo === 'rotacion' ? `${h.de.ceco} → ${h.a.ceco}${h.a.funcion && h.a.funcion !== h.de.funcion ? ` · ${h.a.funcion}` : ''}`
        : h.tipo === 'funcion' ? `${h.de.funcion} → ${h.a.funcion}`
          : h.tipo === 'salida' ? `Último mes: ${etiquetaMes(h.de.mes)} · ${lugar(h.de)}` : lugar(h.a)}</div></li>`)}
    ${sigue ? html`<li class="dt-tl-hoy"><span class="dt-tl-mes">${etiquetaMes(ultimoMes)}</span> <b>Sigue en la nómina</b></li>` : ''}</ol>`;
}

// Arma el historial de un DNI (devuelve HTML).
export async function historialDe(dni) {
  const d = dig(dni);
  if (!d) return html`<p class="vacio">Sin DNI: no se puede buscar en las nóminas mensuales.</p>`;
  const [meses, { data, error }] = await Promise.all([mesesCargados(),
    sb.from('nomina_mensual').select('mes, ceco, funcion, operacion, posicion, agrupacion').eq('dni', d).order('mes').order('id')]);
  if (error) throw error;
  if (!meses.length) return html`<p class="vacio">Todavía no hay nóminas mensuales cargadas.</p>`;
  const filas = data || [];
  const hitos = historialPersona(filas, meses);
  const ultimo = meses.at(-1);
  return historialHtml(hitos, filas.some((f) => f.mes === ultimo) ? ultimo : null);
}
