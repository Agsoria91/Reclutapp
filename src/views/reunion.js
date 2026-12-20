// Modo reunión: presentación de diapositivas (16:9) con datos en vivo y
// colores EFiS. Para proyectar en reuniones de dirección. Sin datos sensibles
// (no muestra DNI, teléfonos, mails ni básicos); la diapositiva de exámenes
// médicos se ve solo con usuario RRHH.
import './reunion.css';
import { html, raw } from '../lib/html.js';
import { state } from '../lib/store.js';
import { fmtMonth, fmtDate, todayISO, pct } from '../lib/format.js';
import { positionKpis, pendingByTarget, isCovered, interviewStats, monthKey, avancePeriodo } from '../lib/kpis.js';
import { mascot } from '../components/mascot.js';
import { logoAnimadoSVG, contar, sinMovimiento } from '../components/logoAnimado.js';
import '../styles/intro.css';
import { estadoMedico, esApto, clinicaCanon } from '../components/examen.js';
import { capDatos, cargarCapacitaciones, alCambiar, calcularPlan, puedeVerCapacitaciones } from '../lib/capacitacionesDatos.js';
import { ESPECIALIDADES, YAC_PLAN, avanceCurso, estadoCurso } from '../lib/capacitacionesPlan.js';

let idx = 0;
let portadaVista = false; // la apertura animada corre una vez cada vez que se llega a la portada
let ultimoEl = null;
let keysBound = false;

const canonTxt = (v) => { const t = String(v ?? '').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : 'Sin dato'; };
const fmtN = (n) => Number(n || 0).toLocaleString('es-AR');

function datos(area) {
  const today = todayISO();
  const pos = state.positions.filter((p) => !area || p.yacimiento === area);
  const cands = state.candidates.filter((c) => !area || c.area === area);
  return { today, pos, cands, k: positionKpis(pos, today), pend: pendingByTarget(pos, today) };
}

// ---------------------------------------------------------------------------
// Diapositivas
// ---------------------------------------------------------------------------
const SECCIONES = [
  { id: 'posiciones', label: 'Mapa de posiciones', slide: slidePosiciones },
  { id: 'cobertura', label: 'Cobertura por mes', slide: slideCobertura },
  { id: 'periodo', label: 'Avance del período', slide: slidePeriodo },
  { id: 'reclutamiento', label: 'Reclutamiento', slide: slideReclutamiento },
  { id: 'ingresos', label: 'Ingresos', slide: slideIngresos },
  { id: 'examenes', label: 'Exámenes médicos', slide: slideExamenes, staff: true },
  { id: 'capacitacion', label: `Capacitación ${YAC_PLAN}`, slide: slideCapacitacion, ver: puedeVerCapacitaciones },
];
const visible = (s) => (!s.staff || state.isStaff) && (!s.ver || s.ver());

function header(activo) {
  const secs = SECCIONES.filter(visible);
  return html`<header class="dk-head">
    <span class="dk-head-title">Reclutamiento EFiS</span>
    <img src="./brand/efis-isologo-negativo.svg" alt="EFiS" class="dk-head-logo">
  </header>
  <nav class="dk-tabs">${secs.map((s) => html`<button type="button" class="dk-tab ${s.id === activo ? 'is-on' : ''}" data-dk-go="${s.id}">${s.label}</button>`)}</nav>`;
}

function slidePortada({ area, k }) {
  return html`<section class="dk-slide dk-cover dk-apertura">
    <div class="dk-ap-glow"></div>
    <div class="dk-ap-logo">${raw(logoAnimadoSVG())}</div>
    <div class="dk-cover-main dk-ap-cont">
      <h1>Plan de cobertura<br>de posiciones</h1>
      <span class="dk-cover-tag">${area ? `Área ${area}` : 'Todas las áreas'} · Recursos Humanos</span>
    </div>
    <div class="dk-ap-nums">
      <div><strong data-cuenta="${k.total}">${fmtN(k.total)}</strong><span>Sillas</span></div>
      <div><strong data-cuenta="${k.cubiertas}">${fmtN(k.cubiertas)}</strong><span>Cubiertas</span></div>
      <div><strong data-cuenta="${pct(k.cubiertas, k.total)}" data-sufijo="%">${pct(k.cubiertas, k.total)}%</strong><span>De avance</span></div>
    </div>
    <div class="dk-cover-foot dk-ap-cont"><span>${fmtMonth(todayISO())}</span><span>EFiS · Petroleros Privados</span></div>
    <svg class="dk-cover-trace" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100 C 80 96, 120 90, 170 84 S 260 70, 310 62 S 400 44, 450 36 S 540 18, 600 10"/></svg>
  </section>`;
}

function slidePosiciones({ pos, k }) {
  const areas = new Map();
  for (const p of pos) {
    const a = areas.get(p.yacimiento) || { total: 0, cub: 0, proc: 0 };
    a.total++; if (isCovered(p)) a.cub++; else if (p.candidato_nombre) a.proc++;
    areas.set(p.yacimiento, a);
  }
  const filas = [...areas.entries()].sort((a, b) => b[1].total - a[1].total);
  const internos = pos.filter((p) => isCovered(p) && p.tipo_cobertura === 'Movimiento interno').length;
  return html`<section class="dk-slide">${header('posiciones')}
    <div class="dk-body dk-grid-2">
      <div class="dk-col">
        <div class="dk-big dk-big--dark"><b>${fmtN(k.total)}</b><span>Sillas totales</span></div>
        <div class="dk-kpis">
          ${dkKpi(k.cubiertas, 'Cubiertas', `${pct(k.cubiertas, k.total)}% · ${internos} por mov. interno`, 'green')}
          ${dkKpi(k.pendientes, 'Faltan cubrir', '', 'lime')}
          ${dkKpi(k.enProceso, 'En proceso', 'con candidato')}
          ${dkKpi(k.sinCandidato, 'Sin candidato', '')}
          ${dkKpi(k.vencidas, 'Vencidas', 'mes objetivo pasado', k.vencidas ? 'red' : '')}
        </div>
      </div>
      <div class="dk-card">
        <h3>Avance por área</h3>
        <ul class="dk-bars">${filas.map(([a, v]) => html`<li>
          <span class="dk-bars-lbl">${a}</span>
          <span class="dk-bars-track"><span class="dk-bars-fill" style="width:${pct(v.cub, v.total)}%"></span><span class="dk-bars-proc" style="width:${pct(v.proc, v.total)}%"></span></span>
          <span class="dk-bars-val"><b>${v.cub}</b>/${v.total}</span></li>`)}</ul>
        <p class="dk-legend"><i class="dk-l-cub"></i>cubiertas <i class="dk-l-proc"></i>en proceso</p>
      </div>
    </div></section>`;
}

function slideCobertura({ pend, k }) {
  const max = Math.max(1, ...pend.map((g) => g.total));
  return html`<section class="dk-slide">${header('cobertura')}
    <div class="dk-body">
      <div class="dk-card dk-card--full">
        <h3>Sillas a cubrir por mes objetivo <small>${fmtN(k.pendientes)} pendientes</small></h3>
        <div class="dk-cols">${pend.map((g) => html`<div class="dk-col-m ${g.vencida ? 'is-late' : ''}">
          <span class="dk-col-val">${g.total}</span>
          <span class="dk-col-bar" style="height:${(g.total / max) * 100}%">
            <span class="dk-col-sin" style="height:${pct(g.sinCandidato, g.total)}%"></span></span>
          <span class="dk-col-lbl">${g.fecha ? fmtMonth(g.fecha, { short: true }) : 'Sin fecha'}</span>
          <span class="dk-col-sub">${g.porArea.map(([a, n]) => `${a} ${n}`).join(' · ')}</span>
        </div>`)}</div>
        <p class="dk-legend"><i class="dk-l-proc"></i>con candidato en proceso <i class="dk-l-sin"></i>sin candidato <i class="dk-l-late"></i>mes vencido</p>
      </div>
    </div></section>`;
}

// Meses objetivo que existen en el mapa y período por defecto (el mes anterior al actual).
function mesesDelMapa() {
  return [...new Set(state.positions.map((p) => monthKey(p.fecha_objetivo)).filter(Boolean))].sort();
}
function periodoPorDefecto() {
  const cur = monthKey(todayISO());
  const prev = mesesDelMapa().filter((m) => m < cur);
  return prev.length ? [prev[prev.length - 1]] : mesesDelMapa().slice(0, 1);
}
const nombrePeriodo = (meses) => (meses.length === 1 ? fmtMonth(meses[0])
  : `${fmtMonth(meses[0], { short: true })} a ${fmtMonth(meses[meses.length - 1], { short: true })}${meses.length > 2 ? ` (${meses.length} meses)` : ''}`);

function slidePeriodo({ pos, cands, today, meses }) {
  const a = avancePeriodo(pos, meses, { candidatos: cands, today });
  if (!a || !a.req) {
    return html`<section class="dk-slide">${header('periodo')}<div class="dk-body"><div class="dk-card dk-card--full">
      <h3>Avance del período</h3><p class="dk-empty">No hay sillas con mes objetivo en el período elegido.</p></div></div></section>`;
  }
  const barras = (g) => html`<span class="dk-bars-track">
    <span class="dk-bars-fill" style="width:${pct(g.ok, g.req)}%"></span>
    <span class="dk-bars-proc" style="width:${pct(g.despues, g.req)}%"></span></span>`;
  return html`<section class="dk-slide">${header('periodo')}
    <div class="dk-body dk-grid-2">
      <div class="dk-col">
        <div class="dk-big dk-big--green"><b>${a.avance}%</b><span>Avance de ${nombrePeriodo(a.meses)}<br><b>${fmtN(a.ok)}</b> de <b>${fmtN(a.req)}</b> sillas cubiertas al ${fmtDate(a.corte)}</span></div>
        <div class="dk-kpis">
          ${dkKpi(a.req, 'Sillas requeridas', `mes objetivo en el período`)}
          ${dkKpi(a.ok, 'Ingresaron', `hasta el ${fmtDate(a.corte)}`, 'green')}
          ${dkKpi(a.faltan, 'Pendientes al corte', a.faltan ? `${pct(a.faltan, a.req)}% de lo requerido · hoy siguen abiertas ${a.pend}` : '', a.faltan ? 'lime' : '')}
          ${dkKpi(a.despues, 'Ingresaron después', 'cubiertas en meses siguientes')}
        </div>
      </div>
      <div class="dk-card">
        <h3>Por área <small>al ${fmtDate(a.corte)}</small></h3>
        <ul class="dk-bars">${a.porArea.map(([ar, g]) => html`<li>
          <span class="dk-bars-lbl">${ar}</span>${barras(g)}
          <span class="dk-bars-val"><b>${g.ok}</b>/${g.req} · ${pct(g.ok, g.req)}%</span></li>`)}</ul>
        ${a.meses.length > 1 ? html`<h3 class="dk-sub">Por mes objetivo</h3>
        <ul class="dk-bars">${a.porMes.filter(([, g]) => g.req).map(([m, g]) => html`<li>
          <span class="dk-bars-lbl">${fmtMonth(m, { short: true })}</span>${barras(g)}
          <span class="dk-bars-val"><b>${g.ok}</b>/${g.req} · ${pct(g.ok, g.req)}%</span></li>`)}</ul>` : ''}
        <p class="dk-legend"><i class="dk-l-cub"></i>ingresaron en el período <i class="dk-l-proc"></i>ingresaron después <i class="dk-l-sin"></i>pendiente</p>
      </div>
    </div></section>`;
}

function slideReclutamiento({ cands }) {
  const s = interviewStats(cands, state.stageMap);
  const de10 = s.entrevistados ? Math.round((s.aprobados / s.entrevistados) * 10) : 0;
  const ing10 = s.entrevistados ? Math.round((s.ingresados / s.entrevistados) * 10) : 0;
  const pasos = [['CV recibidos', s.cvs], ['Entrevistados', s.entrevistados], ['Aprobaron la entrevista', s.aprobados], ['Examen médico', s.examen], ['Aptos', s.aptos], ['Ingresaron', s.ingresados]];
  const ingresados = cands.filter((c) => c.stage === 'ingresado');
  const fuentes = new Map();
  for (const c of ingresados) { const k = canonTxt(c.procedencia); fuentes.set(k, (fuentes.get(k) || 0) + 1); }
  const fuentesArr = [...fuentes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return html`<section class="dk-slide">${header('reclutamiento')}
    <div class="dk-body dk-grid-2">
      <div class="dk-card">
        <h3>Embudo de selección</h3>
        <ol class="dk-funnel">${pasos.map(([l, v], i) => html`<li>
          <span class="dk-funnel-lbl">${l}</span>
          <span class="dk-funnel-bar" style="width:${pct(v, pasos[0][1] || 1)}%"></span>
          <span class="dk-funnel-val"><b>${fmtN(v)}</b>${i ? html`<small>${pct(v, pasos[i - 1][1])}%</small>` : ''}</span></li>`)}</ol>
      </div>
      <div class="dk-col">
        <div class="dk-big dk-big--green"><b>${s.efectividad ?? 0}%</b><span>Efectividad de entrevistas · de cada 10 entrevistados, <b>${de10}</b> aprueban y <b>${ing10}</b> ingresan</span></div>
        <div class="dk-card">
          <h3>Ingresados por fuente</h3>
          <div class="dk-split">${fuentesArr.map(([k, v]) => html`<div style="flex:${v}"><b>${pct(v, ingresados.length)}%</b><span>${k}</span></div>`)}</div>
        </div>
      </div>
    </div></section>`;
}

function slideIngresos({ pos, cands, today }) {
  const ing = cands.filter((c) => c.stage === 'ingresado' && c.fecha_ingreso);
  const meses = new Map();
  for (const c of ing) { const m = monthKey(c.fecha_ingreso); meses.set(m, (meses.get(m) || 0) + 1); }
  const serie = [...meses.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-9);
  const max = Math.max(1, ...serie.map((m) => m[1]));
  const proximos = pos.filter((p) => p.stage === 'proximo_ingreso')
    .sort((a, b) => String(a.fecha_ingreso || a.ingreso_previsto || '9').localeCompare(String(b.fecha_ingreso || b.ingreso_previsto || '9'))).slice(0, 8);
  const internos = pos.filter((p) => isCovered(p) && p.tipo_cobertura === 'Movimiento interno').length;
  return html`<section class="dk-slide">${header('ingresos')}
    <div class="dk-body dk-grid-2">
      <div class="dk-card">
        <h3>Ingresos por mes <small>${fmtN(ing.length)} por selección · ${internos} por movimiento interno</small></h3>
        <div class="dk-cols dk-cols--green">${serie.map(([m, v]) => html`<div class="dk-col-m">
          <span class="dk-col-val">${v}</span><span class="dk-col-bar" style="height:${(v / max) * 100}%"></span>
          <span class="dk-col-lbl">${fmtMonth(m, { short: true })}</span></div>`)}</div>
      </div>
      <div class="dk-card">
        <h3>Próximos ingresos</h3>
        ${proximos.length ? html`<table class="dk-table"><tbody>${proximos.map((p) => html`<tr>
          <td class="dk-mono">${p.fecha_ingreso ? fmtDate(p.fecha_ingreso) : p.ingreso_previsto ? `${fmtDate(p.ingreso_previsto)} (prev.)` : 'a confirmar'}</td>
          <td><b>${p.candidato_nombre || '—'}</b><small>${p.puesto} · ${p.yacimiento}${p.sector ? ' · ' + p.sector : ''}</small></td></tr>`)}</tbody></table>`
          : html`<p class="dk-empty">Sin ingresos programados.</p>`}
      </div>
    </div></section>`;
}

function slideExamenes({ cands }) {
  const ex = cands.filter((c) => c.epo);
  const cnt = (f) => ex.filter(f).length;
  const aptos = cnt((c) => esApto(estadoMedico(c)));
  const noAptos = cnt((c) => ['no_apto', 'no_apto_temp'].includes(estadoMedico(c).code));
  const inter = cnt((c) => estadoMedico(c).code === 'interconsulta');
  const pend = cnt((c) => estadoMedico(c).code === 'pendiente');
  const porClinica = new Map();
  for (const c of ex) {
    const k = clinicaCanon(c.clinica) || 'Sin dato';
    const g = porClinica.get(k) || { n: 0, aptos: 0 };
    g.n++; if (esApto(estadoMedico(c))) g.aptos++;
    porClinica.set(k, g);
  }
  return html`<section class="dk-slide">${header('examenes')}
    <div class="dk-body dk-grid-2">
      <div class="dk-col">
        <div class="dk-big dk-big--dark"><b>${fmtN(ex.length)}</b><span>Enviados a examen preocupacional</span></div>
        <div class="dk-kpis">
          ${dkKpi(aptos, 'Aptos', `${pct(aptos, aptos + noAptos)}% de los resultados`, 'green')}
          ${dkKpi(noAptos, 'No aptos', 'definitivos y temporales', noAptos ? 'red' : '')}
          ${dkKpi(inter, 'En interconsulta', '')}
          ${dkKpi(pend, 'Pendientes', 'de resultado')}
        </div>
      </div>
      <div class="dk-card">
        <h3>Por clínica</h3>
        <ul class="dk-bars">${[...porClinica.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, g]) => html`<li>
          <span class="dk-bars-lbl">${k}</span>
          <span class="dk-bars-track"><span class="dk-bars-fill" style="width:${pct(g.aptos, g.n)}%"></span></span>
          <span class="dk-bars-val"><b>${g.n}</b> · ${pct(g.aptos, g.n)}% aptos</span></li>`)}</ul>
      </div>
    </div></section>`;
}

// Plan de capacitación: horas hombre, personas, avance por curso (por fechas) y sillas capacitadas.
const MES_C = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
function slideCapacitacion() {
  const d = capDatos();
  if (!d) return html`<section class="dk-slide">${header('capacitacion')}<div class="dk-body"><p class="dk-empty">Cargando capacitaciones…</p></div></section>`;
  const c = calcularPlan(d);
  const cursos = d.cursos.filter((x) => x.tipo === 'competencias' && x.fecha_inicio && x.fecha_fin)
    .sort((a, b) => ESPECIALIDADES.findIndex((e) => e.clave === a.especialidad) - ESPECIALIDADES.findIndex((e) => e.clave === b.especialidad) || a.fecha_inicio.localeCompare(b.fecha_inicio));
  const ini = cursos.reduce((m, x) => (x.fecha_inicio < m ? x.fecha_inicio : m), c.hoy).slice(0, 7);
  const fin = cursos.reduce((m, x) => (x.fecha_fin > m ? x.fecha_fin : m), c.hoy).slice(0, 7);
  const meses = [];
  for (let [y, m] = ini.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= fin && meses.length < 8; m === 12 ? (y++, m = 1) : m++) meses.push([y, m]);
  const t0 = Date.UTC(meses[0][0], meses[0][1] - 1, 1); const [yl, ml] = meses[meses.length - 1]; const t1 = Date.UTC(yl, ml, 1);
  const x = (iso, extra = 0) => Math.max(0, Math.min(100, ((Date.parse(iso) + extra - t0) / (t1 - t0)) * 100));
  const hoyX = x(c.hoy, 864e5 / 2);
  const corto = (cu) => `${ESPECIALIDADES.find((e) => e.clave === cu.especialidad)?.corto || cu.programa} · N${cu.nivel}${cu.edicion > 1 ? ` · Ed. ${cu.edicion}` : ''}`;
  const sil = ESPECIALIDADES.map((e) => [e, c.sillas.get(e.clave)]).filter(([, g]) => g?.requeridas);
  const nCum = c.activos.filter((p) => p.algunoCumplido).length;
  return html`<section class="dk-slide">${header('capacitacion')}
    <div class="dk-body dk-cap">
      <div class="dk-cap-k">
        <div class="dk-big dk-big--green"><b>${fmtN(Math.round(c.horas.total))}</b><span>Horas hombre<br>de capacitación</span></div>
        ${dkKpi(c.activos.length, 'Personas en programa', '')}
        ${dkKpi(nCum, 'Con un curso cumplido', '')}
        ${dkKpi(c.activos.filter((p) => p.apto).length, 'Aptas para adicional', 'todo su nivel cumplido', 'green')}
        ${dkKpi(c.plan.terminados, 'Cursos terminados', `de ${c.plan.total} del plan`)}
      </div>
      <div class="dk-card dk-cap-g"><h3>Avance por curso <small>${fmtDate(c.hoy)} · según fechas de inicio y fin</small></h3>
        <div class="dk-g-row dk-g-head"><span></span><div class="dk-g-meses" style="grid-template-columns:repeat(${meses.length},1fr)">${meses.map(([, m]) => html`<span>${MES_C[m - 1]}</span>`)}</div><span></span></div>
        ${cursos.map((cu) => { const a = avanceCurso(cu, c.hoy); const ia = x(cu.fecha_inicio); const fa = x(cu.fecha_fin, 864e5); const mid = Math.max(ia, Math.min(fa, hoyX));
          return html`<div class="dk-g-row"><span class="dk-g-n">${corto(cu)}</span><div class="dk-g-track">
            ${mid > ia ? html`<i class="dk-g-done" style="left:${ia}%;width:${mid - ia}%"></i>` : ''}${fa > mid ? html`<i class="dk-g-pend" style="left:${mid}%;width:${fa - mid}%"></i>` : ''}
            <b class="dk-g-hoy" style="left:${hoyX}%"></b></div><span class="dk-g-p ${a ? '' : 'is-cero'}">${a}%</span></div>`; })}
        <p class="dk-legend"><i class="dk-l-cub"></i>Dictado <i class="dk-g-l-pend"></i>Pendiente <i class="dk-l-late"></i>Hoy</p>
      </div>
      <div class="dk-card dk-cap-s">
        <div class="dk-cap-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="dk-ring-bg"/><circle cx="50" cy="50" r="40" class="dk-ring-fg" stroke-dasharray="${(c.plan.pct / 100) * 251.3} 251.3" transform="rotate(-90 50 50)"/></svg>
          <div><b>${c.plan.pct}%</b><span>avance del plan</span></div></div>
        ${sil.length ? html`<h3>Sillas ${YAC_PLAN} con titular capacitado</h3>
          <ul class="dk-bars dk-cap-bars">${sil.map(([e, g]) => html`<li><span class="dk-bars-lbl">${e.corto}</span>
            <span class="dk-bars-track"><span class="dk-bars-fill" style="width:${pct(g.cubiertas, g.requeridas)}%"></span></span>
            <span class="dk-bars-val"><b>${g.cubiertas}</b> de ${g.requeridas}</span></li>`)}</ul>` : ''}
      </div>
    </div></section>`;
}

function slideCierre() {
  return html`<section class="dk-slide dk-cover dk-cover--end">
    <img src="./brand/efis-isologo-negativo.svg" alt="EFiS Energy Field Services" class="dk-cover-logo">
    <div class="dk-cover-main"><h1>¡Muchas gracias!</h1><span class="dk-cover-tag">Recursos Humanos · EFiS</span></div>
  </section>`;
}

function dkKpi(v, label, sub, tone = '') {
  return html`<div class="dk-kpi ${tone ? 'dk-kpi--' + tone : ''}"><b>${fmtN(v)}</b><span>${label}</span>${sub ? html`<small>${sub}</small>` : ''}</div>`;
}

// ---------------------------------------------------------------------------
export function render(el, params) {
  if (el !== ultimoEl) { ultimoEl = el; portadaVista = false; } // se volvió a entrar al modo reunión
  if (state.loading && !state.positions.length) { el.innerHTML = String(mascot('loading')); return; }
  const area = params?.get('area') || '';
  const disponibles = mesesDelMapa();
  const pedidos = (params?.get('meses') || '').split(',').filter((m) => disponibles.includes(m));
  const meses = pedidos.length ? pedidos.sort() : periodoPorDefecto();
  const d = { area, meses, ...datos(area) };
  if (puedeVerCapacitaciones() && !capDatos()) {
    const off = alCambiar(() => { off(); if (el.isConnected && location.hash.startsWith('#/reunion')) render(el, params); });
    cargarCapacitaciones();
  }
  const slides = [slidePortada(d), ...SECCIONES.filter(visible).map((s) => s.slide(d)), slideCierre()];
  const ids = ['portada', ...SECCIONES.filter(visible).map((s) => s.id), 'cierre'];
  // ?ir=… abre directamente esa diapositiva (una vez por enlace)
  if (params?.get('ir') && ids.includes(params.get('ir')) && render._ir !== location.hash) { idx = ids.indexOf(params.get('ir')); render._ir = location.hash; }
  idx = Math.min(idx, slides.length - 1);

  const areas = [...new Set(state.positions.map((p) => p.yacimiento).filter(Boolean))].sort();

  el.innerHTML = String(html`<div class="dk-root">
    <div class="dk-tools">
      <a class="dk-btn" href="#/posiciones">← Salir</a>
      <label class="dk-sel"><span>Área</span><select id="dk-area"><option value="">Todas</option>${areas.map((a) => html`<option value="${a}" ${raw(a === area ? 'selected' : '')}>${a}</option>`)}</select></label>
      <details class="dk-sel dk-meses"><summary><span>Período</span> ${meses.length ? nombrePeriodo(meses) : '—'}</summary>
        <div class="dk-meses-box">${disponibles.map((m) => html`<label><input type="checkbox" value="${m}" ${raw(meses.includes(m) ? 'checked' : '')}> ${fmtMonth(m)}</label>`)}
          <div class="dk-meses-pre"><button type="button" class="dk-btn" data-dk-meses="hasta">Hasta el mes pasado</button><button type="button" class="dk-btn" data-dk-meses="aplicar">Aplicar</button></div></div>
      </details>
      <span class="dk-spacer"></span>
      <button class="dk-btn" type="button" data-dk="prev" aria-label="Anterior">◀</button>
      <span class="dk-count">${idx + 1} / ${slides.length}</span>
      <button class="dk-btn" type="button" data-dk="next" aria-label="Siguiente">▶</button>
      <button class="dk-btn" type="button" data-dk="full">Pantalla completa</button>
    </div>
    <div class="dk-viewport"><div class="dk-stage" id="dk-stage">${slides.map((s, i) => html`<div class="dk-frame ${i === idx ? 'is-on' : ''}" data-dk-id="${ids[i]}">${s}</div>`)}</div></div>
  </div>`);

  const stage = el.querySelector('#dk-stage');
  const fit = () => {
    const vp = el.querySelector('.dk-viewport');
    if (!vp) return;
    const sc = Math.min(vp.clientWidth / 1280, vp.clientHeight / 720);
    stage.style.transform = `translate(-50%, -50%) scale(${sc})`;
  };
  fit();
  const ir = (i) => { idx = Math.max(0, Math.min(slides.length - 1, i)); render(el, params); };
  el.querySelector('[data-dk="prev"]').onclick = () => ir(idx - 1);
  el.querySelector('[data-dk="next"]').onclick = () => ir(idx + 1);
  el.querySelector('[data-dk="full"]').onclick = () => { if (!document.fullscreenElement) el.querySelector('.dk-root').requestFullscreen?.(); else document.exitFullscreen?.(); };
  const irA = (ar, ms) => {
    const q = new URLSearchParams();
    if (ar) q.set('area', ar);
    if (ms?.length) q.set('meses', ms.join(','));
    location.hash = '#/reunion' + (q.toString() ? '?' + q.toString().replace(/%2C/g, ',') : '');
  };
  el.querySelector('#dk-area').onchange = (e) => { idx = 0; irA(e.target.value, pedidos); };
  el.querySelectorAll('[data-dk-meses]').forEach((b) => {
    b.onclick = () => {
      const cur = monthKey(todayISO());
      const ms = b.dataset.dkMeses === 'hasta' ? disponibles.filter((m) => m < cur)
        : [...el.querySelectorAll('.dk-meses-box input:checked')].map((i) => i.value);
      if (!ms.length) return;
      const pi = ids.indexOf('periodo'); if (pi >= 0) idx = pi;
      irA(area, ms);
    };
  });
  el.querySelectorAll('[data-dk-go]').forEach((b) => { b.onclick = () => ir(ids.indexOf(b.dataset.dkGo)); });
  stage.onclick = (e) => { if (!e.target.closest('button, a, select, details')) ir(idx + 1); };
  window.onresize = fit;
  apertura(stage);
  if (!keysBound) {
    keysBound = true;
    document.addEventListener('keydown', (e) => {
      if (!location.hash.startsWith('#/reunion')) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); document.querySelector('[data-dk="next"]')?.click(); }
      if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); document.querySelector('[data-dk="prev"]')?.click(); }
      if (e.key === 'f' || e.key === 'F') document.querySelector('[data-dk="full"]')?.click();
    });
  }
}


function apertura(stage) {
  const sec = stage.querySelector('.dk-frame.is-on .dk-apertura');
  if (!sec) { portadaVista = false; return; }
  if (portadaVista || sinMovimiento()) { sec.classList.add('fase2', 'quieta'); return; }
  portadaVista = true;
  sec.querySelectorAll('[data-cuenta]').forEach((n) => { n.textContent = '0' + (n.dataset.sufijo || ''); });
  requestAnimationFrame(() => sec.classList.add('play'));
  setTimeout(() => {
    if (!sec.isConnected) return;
    sec.classList.add('fase2');
    setTimeout(() => sec.querySelectorAll('[data-cuenta]').forEach((n) => contar(n)), 1000);
  }, 2300);
}
