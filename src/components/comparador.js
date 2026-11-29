// Comparador de candidatos (solo RRHH): 2 a 4 candidatos lado a lado con sus evaluaciones,
// semáforo de cada entrevistador, categoría sugerida y remuneración pretendida contra la banda.
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { fmtDate, fmtMoney } from '../lib/format.js';
import { openDrawer, stagePill } from './ui.js';
import { CRITERIOS, puntajeGrupo, tieneEvaluacion, compararBanda } from '../lib/evaluacion.js';
import { barraPuntaje, decisionChip, revisionChip } from './evaluacion.js';

const prom = (evs, k) => { const v = evs.map((e) => e[k]).filter(Boolean); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
const masFrecuente = (xs) => { const m = new Map(); xs.filter(Boolean).forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null; };

export function datosComparacion(c, bandas = state.bandas || []) {
  const evs = (c._evals || []).filter(tieneEvaluacion);
  const rrhh = evs.filter((e) => e.rol === 'rrhh');
  const categoria = masFrecuente(rrhh.map((e) => e.categoria_sugerida)) || masFrecuente(evs.map((e) => e.categoria_sugerida));
  const remu = rrhh.map((e) => e.remuneracion_pretendida).filter(Boolean).at(-1) || null;
  return { c, evs, p: puntajeGrupo(evs), habilidades: CRITERIOS.map(([k, l]) => [l, prom(evs, k)]), categoria, remu, banda: compararBanda(remu, categoria, bandas),
    etiquetas: [...new Set(evs.flatMap((e) => e.etiquetas || []))] };
}

export const bandaTxt = (b) => (!b ? '' : `${b.banda.categoria}: ${b.banda.minimo != null ? fmtMoney(b.banda.minimo) : '—'} a ${b.banda.maximo != null ? fmtMoney(b.banda.maximo) : '—'}`);
export const bandaChip = (b) => (!b ? '' : html`<span class="cmp-banda cmp-banda--${b.estado}" title="${bandaTxt(b)}">${b.estado === 'arriba' ? 'Por encima de la banda' : b.estado === 'abajo' ? 'Por debajo de la banda' : 'Dentro de la banda'}</span>`);

export function abrirComparador(ids) {
  const cs = ids.map((id) => state.candidates.find((c) => c.id === id)).filter(Boolean).slice(0, 4);
  if (cs.length < 2) return;
  const ds = cs.map((c) => datosComparacion(c));
  const mejor = Math.max(...ds.map((d) => d.p?.pct ?? -1));
  const fila = (titulo, celda) => html`<tr><th scope="row">${titulo}</th>${ds.map((d) => html`<td>${celda(d)}</td>`)}</tr>`;
  openDrawer(html`<div class="table-wrap cmp-wrap"><table class="cmp">
    <thead><tr><th></th>${ds.map((d) => html`<th scope="col" class="${d.p && d.p.pct === mejor ? 'is-mejor' : ''}"><button type="button" class="link-btn" data-cmp-cand="${d.c.id}"><b>${d.c.nombre}</b></button>
      <small class="muted block">${[d.c.posicion, d.c.subsector || d.c.servicio, d.c.area].filter(Boolean).join(' · ')}</small></th>`)}</tr></thead>
    <tbody>
      ${fila('Etapa', (d) => stagePill(d.c.stage, { small: true }))}
      ${fila('Puntaje', (d) => barraPuntaje(d.p, { chica: true }))}
      ${CRITERIOS.map((_, i) => fila(ds[0].habilidades[i][0], (d) => (d.habilidades[i][1] == null ? html`<span class="muted">–</span>` : html`<b>${String(d.habilidades[i][1]).replace('.', ',')}</b> <small class="muted">/ 5</small>`)))}
      ${fila('Entrevistadores', (d) => (d.evs.length ? d.evs.map((e) => html`<span class="cmp-ev">${e.evaluador_nombre || '—'} <small class="muted">${e.rol === 'rrhh' ? 'RRHH' : ''} ${fmtDate(e.fecha)}</small>${decisionChip(e.decision)}${revisionChip(e.revision)}</span>`) : html`<span class="muted">Sin evaluaciones</span>`))}
      ${fila('Categoría sugerida', (d) => d.categoria || html`<span class="muted">—</span>`)}
      ${fila('Remuneración pretendida', (d) => (d.remu ? html`<b>${fmtMoney(d.remu)}</b>${bandaChip(d.banda)}${d.banda ? html`<small class="muted block">${bandaTxt(d.banda)}</small>` : ''}` : html`<span class="muted">—</span>`))}
      ${fila('Observaciones', (d) => d.etiquetas.map((t) => html`<span class="chip chip--sm">${t}</span>`))}
      ${fila('Comentarios', (d) => d.evs.filter((e) => e.comentario).map((e) => html`<p class="cmp-coment"><b>${e.evaluador_nombre || '—'}:</b> ${e.comentario}</p>`))}
      ${fila('Procedencia', (d) => d.c.procedencia || '—')}
      ${fila('Localidad', (d) => d.c.localidad || '—')}
    </tbody></table></div>`, { title: `Comparar ${cs.length} candidatos`, wide: true });
}

if (typeof document !== 'undefined' && !document._cmpBound) {
  document._cmpBound = true;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-cmp-cand]');
    if (b) (await import('../views/candidatos.js')).openCandidate(b.dataset.cmpCand, { pane: 'evaluacion' });
  });
}
