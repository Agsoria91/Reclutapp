// Encabezado de la ficha del candidato: iniciales con el color del yacimiento, etapa, días en etapa,
// silla, vínculo interno y puntaje; barra "Próximo paso".
import { html } from '../../lib/html.js';
import { state } from '../../lib/store.js';
import { todayISO } from '../../lib/format.js';
import { diasEnEtapa } from '../../lib/kpis.js';
import { puntajeGrupo } from '../../lib/evaluacion.js';
import { colorYac } from '../../lib/coloresYac.js';
import { proximoPaso as pasoDe, tieneVinculo } from '../../lib/fichaReglas.js';
import { avisoEstado, avisoAcciones } from '../../components/avisos.js';

export const proximoPaso = (c, today = todayISO()) => pasoDe(c, today);

// Ids de la tabla desde la que se abrió la ficha (en el orden en que se ven), para pasar al anterior / siguiente.
export function listaDe(fila, attr = 'id') {
  const t = fila?.closest('table, .tbl-wrap, section');
  const ids = t ? [...t.querySelectorAll(`[data-${attr.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}]`)].map((r) => r.dataset[attr]) : [];
  return [...new Set(ids.filter(Boolean))];
}

export function iniciales(nombre) {
  const t = String(nombre || '').trim();
  if (!t) return '?';
  const [ap, no] = t.split(',').map((x) => x.trim());
  if (no) return (ap[0] + no[0]).toUpperCase();
  const ps = t.split(/\s+/);
  return (ps[0][0] + (ps.length > 1 ? ps[ps.length - 1][0] : '')).toUpperCase();
}

const dmy = (iso) => iso.split('-').reverse().slice(0, 2).join('/');

function chipVinculo(c) {
  if (!tieneVinculo(c)) return '';
  return c.autorizacion_corporativa
    ? html`<span class="fh-chip" title="${c.vinculo_interno} · autorizado el ${c.autorizacion_corporativa.split('-').reverse().join('/')}">Vínculo autorizado</span>`
    : html`<span class="fh-chip fh-chip--aviso" title="${c.vinculo_interno} · requiere autorización corporativa">Vínculo interno</span>`;
}

function chipAviso(c) {
  const a = avisoEstado(c);
  if (a.pend) return html`<span class="fh-chip fh-chip--aviso" title="${a.ultTxt}">Aviso pendiente</span>`;
  return a.ult ? html`<span class="fh-chip" title="${a.ultTxt}">Último aviso ${a.fecha}</span>` : '';
}

export function cabeceraFicha(c, nav) {
  const yac = c._silla?.yacimiento || c.area;
  const d = diasEnEtapa(c, todayISO());
  const pts = puntajeGrupo((state.evaluaciones || []).filter((e) => e.candidate_id === c.id));
  const sub = [c.posicion, c.servicio, c.area].filter(Boolean).join(' · ');
  const silla = c._silla ? (c._silla.pos_sap ? `Silla · POS ${c._silla.pos_sap}` : 'Con silla') : c.stage !== 'cancelado' ? 'Sin silla' : '';
  return html`<div class="fh">
    <span class="fh-ava" style="background:${colorYac(yac) || 'var(--ir-pri)'}" aria-hidden="true">${iniciales(c.nombre)}</span>
    <div class="fh-txt"><h2>${c.nombre}</h2>${sub ? html`<p class="drawer-sub">${sub}</p>` : ''}
      <div class="fh-chips"><span class="fh-chip fh-chip--etapa">${state.stageMap[c.stage]?.label || c.stage}</span>
        ${d?.agendado ? html`<span class="fh-chip">Turno ${dmy(d.agendado)}</span>` : d ? html`<span class="fh-chip fh-chip--${d.nivel}" title="Días en la etapa y plazo">${d.dias} ${d.dias === 1 ? 'día' : 'días'} · plazo ${d.plazo}</span>` : ''}
        ${silla ? html`<span class="fh-chip ${c._silla ? '' : 'fh-chip--vacia'}">${silla}</span>` : ''}
        ${chipVinculo(c)}${chipAviso(c)}</div></div>
    ${nav ? html`<div class="fh-nav" role="group" aria-label="Pasar de candidato"><button type="button" class="icon-btn" data-nav="-1" aria-label="Candidato anterior" title="Anterior (←)" ${nav.i === 0 ? 'disabled' : ''}>‹</button><span>${nav.i + 1} de ${nav.n}</span><button type="button" class="icon-btn" data-nav="1" aria-label="Candidato siguiente" title="Siguiente (→)" ${nav.i === nav.n - 1 ? 'disabled' : ''}>›</button></div>` : ''}
    ${pts ? html`<div class="fh-pts fh-pts--${pts.tono}" title="${pts.varias ? `Promedio de ${pts.calificados} evaluaciones` : 'Puntaje de la evaluación'}"><b>${pts.pct} %</b><small>${pts.nivel}</small></div>` : ''}
  </div>`;
}

const PASO_PANE = { entrevista: ['evaluacion', 'Evaluación'], examen_medico: ['medico', 'Examen médico'] };
// Línea bajo el encabezado: próximo paso (si hay) y avisos (WhatsApp, Mail, Propuesta)
export function proximoPasoBar(c, { soloVer = false } = {}) {
  const paso = proximoPaso(c);
  // Laborales (solo lectura): no se ofrecen avisos (WhatsApp/Mail/Propuesta) ni se salta a pestañas ocultas.
  if (soloVer && !paso) return '';
  const ir = !paso ? null : paso === 'Pedir autorización corporativa' ? ['proceso', 'Proceso y silla'] : PASO_PANE[c.stage];
  const irOk = ir && (!soloVer || ['proceso', 'evaluacion'].includes(ir[0]));
  return html`<div class="fh-prox ${paso ? '' : 'fh-prox--solo'}">${paso ? html`<span class="fh-prox-l">Próximo paso</span><span class="fh-prox-t">${paso}</span>${irOk ? html`<button type="button" class="btn btn--sm btn--primary" data-ir-pane="${ir[0]}">Ir a ${ir[1]}</button>` : ''}` : ''}
    ${soloVer ? '' : avisoAcciones(c)}</div>`;
}
