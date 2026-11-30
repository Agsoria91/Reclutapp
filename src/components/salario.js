// Referencia salarial de un candidato (solo RRHH): bruto de la tabla del convenio para su
// puesto de convenio y diagrama, y cómo queda la remuneración pretendida (±10 %).
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { fmtMoney, todayISO } from '../lib/format.js';
import { referencia, compararSalario, diagramaDe, diagramaLabel, TOLERANCIA } from '../lib/salarial.js';

// "II|Oficial electricista" → { titulo, puesto }
export const leerPuesto = (v) => { const [t, ...p] = String(v || '').split('|'); return p.length ? { titulo: t, puesto: p.join('|') } : (v ? { titulo: null, puesto: v } : null); };

export function refCandidato(c, ev) {
  const s = c?._silla;
  const pc = leerPuesto(ev?.puesto_convenio) || (s?.puesto_convenio ? { titulo: null, puesto: s.puesto_convenio } : null);
  const diagrama = ev?.diagrama || diagramaDe(s?.diagrama, s?.turno);
  if (!diagrama || (!pc && !s?.categoria)) return null;
  return referencia({ puesto: pc?.puesto, titulo: pc?.titulo, categoria: s?.categoria, convenio: s?.convenio, diagrama },
    { tabla: state.tablaSalarial || [], puestos: state.puestosConvenio || [], hoy: todayISO() });
}

const ESTADO = { arriba: 'Por encima de la referencia', abajo: 'Por debajo de la referencia', dentro: 'Dentro de la referencia' };
export function salarioChip(remu, ref) {
  const e = compararSalario(remu, ref?.bruto);
  if (!e) return '';
  return html`<span class="cmp-banda cmp-banda--${e}" title="Referencia ${fmtMoney(ref.bruto)} ± ${TOLERANCIA * 100}%">${ESTADO[e]}</span>`;
}
export function refTexto(ref) {
  if (!ref) return 'Sin referencia: falta puesto de convenio o diagrama';
  const base = `Categoría ${ref.categoria} (Título ${ref.titulo}) · ${diagramaLabel(ref.diagrama)}`;
  return ref.bruto ? `${base}: ${fmtMoney(ref.bruto)}` : `${base}: sin valor en la tabla salarial`;
}
export const refHtml = (ref) => html`<small class="muted block">${refTexto(ref)}</small>`;
