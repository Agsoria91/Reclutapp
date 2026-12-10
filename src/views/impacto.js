// Impacto: cuánto mejoró el reclutamiento desde la medición de partida (08/12/2026).
// La ven RRHH y Dirección. Solo números agregados: nada de datos personales.
import './impacto.css';
import { html, raw, esc } from '../lib/html.js';
import { state } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { todayISO } from '../lib/format.js';
import { positionKpis } from '../lib/kpis.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis } from '../components/moderno.js';
import { loadLocal, saveLocal } from '../components/ui.js';
import { PARTIDA, PERIODOS, HORAS_REPORTE_SEMANA, desdeDe, diasParaCubrir, porMes, confiabilidad, etapas, horasAhorradas, procesoCandidato } from '../lib/impacto.js';

const CLAVE = 'reclutapp.impacto.periodo';
let periodo = loadLocal(CLAVE, '90');
let uso = null; // { desde, datos }
let pidiendo = null;
let vista = null;

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const fmtPartida = PARTIDA.fecha.split('-').reverse().join('/');

function pedirUso(desde) {
  if (uso?.desde === desde || pidiendo === desde) return;
  pidiendo = desde;
  sb.rpc('impacto_resumen', { p_desde: desde }).then(({ data, error }) => {
    if (error) console.warn('impacto', error);
    uso = { desde, datos: data || {} };
    pidiendo = null;
    if (vista?.isConnected) render(vista);
  });
}

function grafico(meses) {
  const W = 660, H = 230, base = 196, alto = 170;
  const tope = Math.max(PARTIDA.dias, ...meses.map((m) => m.mediana || 0));
  const escala = Math.ceil(tope / 50) * 50;
  const y = (v) => base - (v / escala) * alto;
  const ancho = (W - 50) / meses.length;
  const lineas = [];
  for (let v = 0; v <= escala; v += 50) lineas.push(`<line class="im-grid" x1="40" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}"/><text class="im-eje" x="32" y="${y(v) + 4}" text-anchor="end">${v}</text>`);
  const barras = meses.map((m, i) => {
    const x = 46 + i * ancho + ancho * 0.2;
    const w = ancho * 0.6;
    const mes = MESES[Number(m.mes.slice(5)) - 1];
    const etiqueta = `<text class="im-eje" x="${x + w / 2}" y="${base + 18}" text-anchor="middle">${mes}</text>`;
    if (m.mediana == null) return `${etiqueta}<text class="im-eje" x="${x + w / 2}" y="${base - 6}" text-anchor="middle">—</text>`;
    const tit = `${mes}: ${m.mediana} días · ${m.n} ${m.n === 1 ? 'silla' : 'sillas'}`;
    return `<g><title>${esc(tit)}</title><rect class="im-barra ${m.medido ? 'is-medido' : ''}" x="${x}" y="${y(m.mediana)}" width="${w}" height="${base - y(m.mediana)}" rx="4"/>
      <text class="im-val" x="${x + w / 2}" y="${y(m.mediana) - 6}" text-anchor="middle">${m.mediana}</text></g>${etiqueta}`;
  }).join('');
  const linea = `<line class="im-partida" x1="40" x2="${W - 8}" y1="${y(PARTIDA.dias)}" y2="${y(PARTIDA.dias)}"/><text class="im-partida-t" x="${W - 10}" y="${y(PARTIDA.dias) - 6}" text-anchor="end">${PARTIDA.dias} d</text>`;
  return raw(`<svg class="im-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Días para cubrir por mes de ingreso">${lineas.join('')}${barras}${linea}</svg>`);
}

const mini = (n, txt) => html`<div class="im-mini"><b>${n ?? '—'}</b><span>${txt}</span></div>`;

export function render(el) {
  vista = el;
  if (!state.canRead) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Iniciá sesión con un usuario habilitado.' })); return; }
  if (state.loading && !state.positions.length) { el.innerHTML = String(mascot('loading')); return; }
  const hoy = todayISO();
  const desde = desdeDe(periodo, hoy);
  pedirUso(desde);
  const u = uso?.desde === desde ? uso.datos : null;

  const cob = diasParaCubrir(state.positions, desde, hoy);
  const venc = positionKpis(state.positions, hoy).vencidas;
  const conf = confiabilidad(state.positions);
  const tramos = etapas(state.candidates, desde, hoy);
  const proc = procesoCandidato(state.candidates, state.historial, desde, hoy);
  const horas = horasAhorradas(hoy, desde);
  const consultas = u ? Object.values(u.consultas || {}).reduce((s, n) => s + n, 0) : null;
  const dif = cob.mediana != null ? cob.mediana - PARTIDA.dias : 0;

  el.innerHTML = String(html`
    ${mHead({
      titulo: 'Impacto de la app',
      sub: `Comparado con la situación de partida del ${fmtPartida}`,
      acciones: html`<label class="fselect"><span class="sr-only">Período</span><select id="im-periodo">${PERIODOS.map(([k, t]) => html`<option value="${k}" ${raw(k === periodo ? 'selected' : '')}>${t}</option>`)}</select></label>`,
    })}
    ${mKpis([
      { id: 'im-dias', icono: 'reloj', label: 'Días para cubrir una silla', valor: cob.mediana ?? '—', sufijo: cob.mediana != null ? ' días' : '',
        delta: dif ? { n: dif, inv: true, sufijo: ' días', txt: `vs. partida (${PARTIDA.dias})` } : null,
        sub: cob.n ? `Mediana de ${cob.n} ${cob.n === 1 ? 'silla cubierta' : 'sillas cubiertas'}` : 'Sin sillas cubiertas con fechas en el período' },
      { id: 'im-venc', icono: 'campana', label: 'Sillas vencidas', valor: venc, tono: venc ? 'aviso' : '',
        delta: venc - PARTIDA.vencidas ? { n: venc - PARTIDA.vencidas, inv: true, txt: `vs. partida (${PARTIDA.vencidas})` } : null,
        sub: 'Fecha objetivo pasada sin cubrir' },
      { id: 'im-cons', icono: 'usuarios', label: 'Consultas resueltas en la app', valor: consultas ?? '…',
        sub: u ? `${u.personas || 0} ${u.personas === 1 ? 'persona' : 'personas'} fuera de RRHH` : 'Cargando…' },
      { id: 'im-conf', icono: 'cobertura', label: 'Confiabilidad de la medición', valor: conf.pct, sufijo: ' %', barra: conf.pct, tono: conf.pct < 90 ? 'aviso' : '',
        sub: `${conf.con} de ${conf.total} sillas con fecha de inicio` },
    ])}
    <div class="im-fila">
      <section class="card"><h2 class="card-title">Días para cubrir, por mes de ingreso</h2>
        <p class="im-sub">Mediana desde el inicio de la búsqueda hasta el ingreso · línea: partida ${PARTIDA.dias} días</p>
        ${grafico(porMes(state.positions, hoy, 6))}
        <div class="im-ley"><span><i class="im-c1"></i>Antes de la medición</span><span><i class="im-c2"></i>Desde la medición</span><span><i class="im-c3"></i>Partida</span></div>
      </section>
      <section class="card"><h2 class="card-title">Dónde se tarda más</h2>
        <p class="im-sub">Desde la entrevista o la asignación a la silla hasta el ingreso · ingresos del período</p>
        <div class="im-proceso"><b>${proc.mediana ?? '—'}${proc.mediana != null ? ' días' : ''}</b><span>Proceso del candidato · mediana de ${proc.n} ${proc.n === 1 ? 'ingreso' : 'ingresos'}</span></div>
        <table class="tabla im-tabla" data-no-ordenar><thead><tr><th class="im-izq">Tramo</th><th class="num">Días</th><th class="num">Plazo</th></tr></thead>
        <tbody>${tramos.map((t) => html`<tr class="${t.plazo && t.dias > t.plazo ? 'im-pasado' : ''}"><td>${t.label} <small class="muted">${t.n ? `(${t.n})` : ''}</small></td><td class="num">${t.dias ?? '—'}</td><td class="num muted">${t.plazo ?? '—'}</td></tr>`)}</tbody></table>
      </section>
    </div>
    <div class="im-fila im-fila--par">
      <section class="card"><h2 class="card-title">Consultas fuera de RRHH</h2>
        <p class="im-sub">Veces que Dirección, jefaturas, supervisores y facilitadores buscaron la información en la app</p>
        <div class="im-minis">${mini(u ? u.consultas?.lectura || 0 : '…', 'Dirección y jefaturas')}${mini(u ? u.consultas?.supervisor || 0 : '…', 'Supervisores')}${mini(u ? u.consultas?.facilitador || 0 : '…', 'Facilitadores')}</div>
      </section>
      <section class="card"><h2 class="card-title">Postulaciones web y horas ahorradas</h2>
        <p class="im-sub">Formulario público y reportes que ya no se arman a mano</p>
        <div class="im-minis">${mini(u ? u.postulaciones || 0 : '…', 'Postulaciones recibidas')}${mini(u ? u.a_candidato || 0 : '…', 'Pasaron a candidato')}${mini(`${horas.horas} h`, html`Horas de reporte ahorradas <span class="im-tag" title="${horas.semanas} semanas × ${HORAS_REPORTE_SEMANA} h">${HORAS_REPORTE_SEMANA} h/sem</span>`)}</div>
      </section>
    </div>`);

  el.querySelector('#im-periodo')?.addEventListener('change', (e) => { periodo = e.target.value; saveLocal(CLAVE, periodo); render(el); });
}
