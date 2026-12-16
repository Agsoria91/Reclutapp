// Parte diario del Facilitador: el personal de su sector (función mi_parte, sin DNI ni importes).
// Mes en curso: indicadores del sector, grilla por cuadrilla con los días proyectados según el diagrama,
// "Para resolver hoy" y sillas vacantes de su sector (mis_vacantes, solo lectura).
// Pestañas: Hoy (lista del día con "Según ciclo" y "Copiar ayer") y Mes. Envío por quincena.
// "Mover personas": cambia cuadrilla, diagrama, sector o yacimiento desde una fecha (mover_personal);
// si cambia de sector o yacimiento, RRHH recibe el aviso.
import { html, raw } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { toast, confirmDialog, openDrawer, closeDrawer, loadLocal } from '../components/ui.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis, mTabs } from '../components/moderno.js';
import { grilla, leyenda, abrirDia, guardarVarios, hoyISO, diasDelMes } from '../components/parte.js';
import { alertaDia, fmtHora, largoCiclo, tipoCodigo } from '../lib/horas.js';
import { estadoDia, resumenSector, porCuadrilla, paraResolver, diasParaQuincena } from '../lib/parteSector.js';
import { nombreMesMay, mesAnterior } from '../lib/novedadesDatos.js';
import { mesNovedades, periodoDe, enPeriodo, quincenaDe, rangoPeriodo, textoQuincena, textoRangoCorto } from '../lib/periodoNov.js';

// El facilitador ve el mes de las novedades que carga (Diciembre), no el de liquidación (Enero).
const nombreParte = (p) => nombreMesMay(mesNovedades(p));
let datos = null; let cargando = false; let periodo = periodoDe(hoyISO()); let ingresantes = []; let vacantes = null;
let filtro = { q: '', cuadrilla: '', quincena: quincenaDe(hoyISO()) };

async function cargar(el) {
  cargando = true;
  const [r, ing, vac] = await Promise.all([sb.rpc('mi_parte', { p_periodo: periodo }), sb.rpc('mis_ingresantes', { p_periodo: periodo }),
    vacantes ? Promise.resolve({ data: vacantes }) : sb.rpc('mis_vacantes')]);
  vacantes = vac.error ? [] : vac.data || [];
  cargando = false;
  if (r.error) { toast(r.error.message, 'error'); datos = { personal: [], enviados: [], estado: null, error: r.error.message }; }
  else datos = r.data || { personal: [], enviados: [], estado: null };
  datos.periodo = periodo;
  for (const p of datos.personal || []) for (const d of p.dias) for (const k of ['ing', 'egr', 'ing2', 'egr2']) if (d[k] != null) d[k] = Number(d[k]);
  ingresantes = ing.error ? [] : ing.data || [];
  render(vista || el);
}

const visibles = () => (datos?.personal || []).filter((p) => (!filtro.cuadrilla || p.cuadrilla === filtro.cuadrilla) && (!filtro.q || p.nombre.toLowerCase().includes(filtro.q.toLowerCase())));

let vista = null; // contenedor actual (la pantalla puede redibujarse mientras carga)
export function render(el) {
  vista = el;
  if (!state.isFacilitador) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Esta sección es para facilitadores.' })); return; }
  if (!datos || datos.periodo !== periodo) {
    if (!cargando) cargar(el);
    el.innerHTML = String(mascot('loading'));
    return;
  }
  const tab = loadLocal('reclutapp.tab.parte', 'hoy');
  const pers = visibles();
  const cuads = [...new Set((datos.personal || []).map((p) => p.cuadrilla).filter(Boolean))].sort();
  const hoy = hoyISO(); const enMes = enPeriodo(hoy, periodo);
  const alertas = (datos.personal || []).flatMap((p) => p.dias.filter((d) => alertaDia(d)).map((d) => ({ p, d })));
  const cerrado = datos.estado === 'cerrado';
  const env = datos.enviados || [];
  const meses = [0, 1, 2].map((i) => { let p = periodoDe(hoyISO()); for (let k = 0; k < i; k++) p = mesAnterior(p); return p; });
  const q = filtro.quincena;
  const fechaRef = enMes ? hoy : diasDelMes(periodo).at(-1).fecha;
  const r = resumenSector(datos.personal, fechaRef);
  const alc = datos.alcance || {};
  const alcTxt = [...(alc.yacimientos || []), ...(alc.sectores || []), ...(alc.cuadrillas || [])].join(' · ');
  const faltan = diasParaQuincena(hoy);
  el.innerHTML = String(html`${mHead({ titulo: 'Parte diario', sub: `${alcTxt ? `Mi sector · ${alcTxt} · ` : ''}${nombreParte(periodo)} · ${textoRangoCorto(periodo)}${cerrado ? ' · cerrado' : ''} · ${env.length ? `${env.map((x) => `${x}.ª`).join(' y ')} quincena enviada` : 'sin envíos'}`,
    acciones: html`<label class="nv-sel"><span>Período</span><select id="pt-mes">${meses.map((m) => html`<option value="${m}" ${m === periodo ? 'selected' : ''}>${nombreParte(m)} · ${textoRangoCorto(m)}</option>`)}</select></label>
      ${cerrado || !datos.personal.length ? '' : html`<button class="btn btn--ghost" id="pt-mover">Mover personas</button>`}
      ${cerrado ? '' : html`<button class="btn btn--primary" id="pt-enviar">Enviar ${q}.ª quincena${enMes && !env.includes(q) ? ` · ${faltan ? `faltan ${faltan} ${faltan === 1 ? 'día' : 'días'}` : 'hoy cierra'}` : ''}</button>`}` })}
    ${datos.estado == null ? html`<div class="nv-aviso">RRHH todavía no abrió ${nombreParte(periodo)}.</div>` : ''}
    <div class="mk-fila">${enMes ? mKpis([
      { icono: 'personas', label: 'Trabajando hoy', valor: r.trabaja, sub: `de ${r.total} · según diagrama${r.sinCargar ? ` · ${r.sinCargar} sin cargar` : ''}` },
      { icono: 'agenda', label: 'De franco', valor: r.franco },
      { icono: 'revisar', label: 'Con novedad hoy', valor: r.novedad, sub: 'licencias y vacaciones', tono: r.novedad ? 'aviso' : '' },
      { icono: 'reloj', label: 'Horas extra del período', valor: r.horasExtra, sufijo: ' h', sub: 'al 50 % y al 100 %' },
      { icono: 'posiciones', label: 'Sillas vacantes', valor: (vacantes || []).length, sub: 'de mi sector' },
    ]) : mKpis([{ icono: 'personas', label: 'Mi personal', valor: datos.personal.length, sub: `${cuads.length} ${cuads.length === 1 ? 'cuadrilla' : 'cuadrillas'}` },
      { icono: 'revisar', label: 'Alertas', valor: alertas.length, sub: 'código y horario', tono: alertas.length ? 'alerta' : '' }])}</div>
    ${ingresantes.map((n) => html`<div class="nv-aviso"><span><b>${n.nombre}</b> · ${[n.puesto, n.yacimiento].filter(Boolean).join(' · ')} · ingresa el ${n.fecha_ingreso ? n.fecha_ingreso.split('-').reverse().slice(0, 2).join('/') : '—'}</span>
      ${cerrado ? '' : html`<button class="btn btn--sm btn--primary" data-asignar="${n.nomina_id}">Asignar cuadrilla y diagrama</button>`}</div>`)}
    <div class="pt-cols"><div class="pt-main">
    ${mTabs('parte', [['hoy', 'Hoy'], ['mes', 'Mes']], tab)}
    <section class="m-barra"><label class="m-buscar"><input type="search" id="pt-q" placeholder="Buscar persona" value="${filtro.q}"></label>
      <label class="nv-sel"><span>Cuadrilla</span><select id="pt-cua"><option value="">Todas</option>${cuads.map((c) => html`<option ${c === filtro.cuadrilla ? 'selected' : ''}>${c}</option>`)}</select></label>
      ${tab === 'mes' ? html`<label class="nv-sel"><span>Ver</span><select id="pt-qui"><option value="1" ${q === 1 ? 'selected' : ''}>1.ª quincena · ${textoQuincena(periodo, 1)}</option><option value="2" ${q === 2 ? 'selected' : ''}>2.ª quincena · ${textoQuincena(periodo, 2)}</option><option value="0" ${q === 0 ? 'selected' : ''}>Todo el período</option></select></label>` : ''}</section>
    ${!datos.personal.length ? mascot('empty', { title: 'Sin personal', text: 'No hay personal de tu sector en este mes.' })
      : tab === 'mes' ? html`${leyendaProy()}${porCuadrilla(pers, fechaRef).map((g) => html`<section class="card pt-cua"><div class="nv-cardh"><h2 class="card-title">${g.cuadrilla || 'Sin cuadrilla'}<small class="muted"> · ${enMes ? `${g.trabajando} de ${g.personas.length} trabajando hoy` : `${g.personas.length} ${g.personas.length === 1 ? 'persona' : 'personas'}`}</small></h2>
          ${cerrado ? '' : html`<button class="btn btn--sm btn--ghost" data-mover-cua="${g.cuadrilla}">Mover cuadrilla</button>`}</div>
          ${grilla(g.personas, periodo, { edit: true, quincena: q, proyectar: true })}</section>`)}`
      : vistaHoy(pers, fechaRef, cerrado)}
    </div>
    <aside class="pt-aside">${enMes ? resolver(datos.personal, hoy) : ''}${vacantesCard()}</aside></div>`);
  enlazar(el);
}

const leyendaProy = () => html`<div class="pt-ley">${leyenda()}<span class="pt-ley-proy"><i class="nv-cel nv-k-D is-proy">D</i>Según diagrama, sin cargar</span></div>`;
// "PRODUCCIÓN" (sillas) → "Producción"
const capital = (t) => (t && t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t || '');
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

function resolver(personas, hoy) {
  const xs = paraResolver(personas, hoy).slice(0, 8);
  return html`<section class="card pt-side"><h2 class="card-title">Para resolver hoy</h2>
    ${xs.length ? html`<ul class="pt-res">${xs.map((x) => x.tipo === 'sincargar'
      ? html`<li><b>${x.texto}</b><small>${x.personas.slice(0, 4).map((p) => p.nombre).join(', ')}${x.personas.length > 4 ? '…' : ''}</small></li>`
      : html`<li><button type="button" class="pt-res-b" data-nv-dia="${x.persona.id}|${x.fecha}"><b>${x.persona.nombre}</b><small>${dm(x.fecha)} · ${x.texto}</small></button></li>`)}</ul>`
      : html`<p class="muted small vacio">Nada pendiente.</p>`}</section>`;
}

function vacantesCard() {
  const vs = vacantes || [];
  return html`<section class="card pt-side"><h2 class="card-title">Sillas vacantes</h2><p class="muted small pt-side-sub">De mi sector · solo lectura</p>
    ${vs.length ? html`<ul class="pt-vac">${vs.slice(0, 12).map((v) => html`<li><div><b>${v.puesto || 'Sin puesto'}</b><small>${[v.yacimiento, capital(v.sector), v.diagrama].filter(Boolean).join(' · ')}</small></div>
      <div class="pt-vac-d"><span class="tag">${v.etapa}</span><small>${v.fecha_ingreso ? `ingresa ${dm(v.fecha_ingreso)}` : v.fecha_objetivo ? `objetivo ${dm(v.fecha_objetivo)}` : ''}</small></div></li>`)}</ul>
      <p class="small"><a href="#/sillas">${vs.length > 12 ? `Ver las ${vs.length} en Posiciones` : 'Ver en Posiciones'}</a></p>`
      : html`<p class="muted small vacio">Sin sillas vacantes.</p>`}</section>`;
}

const CLASE = { dia: 'D', noche: 'N', tarde: 'T', franco: 'F', ft: 'FT', vac: 'V', lic: 'X', relevo: 'D', vacio: '0' };
function vistaHoy(pers, fecha, cerrado) {
  const dd = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
  return html`<section class="card"><div class="nv-cardh"><h2 class="card-title">Parte del ${dd}</h2>
    ${cerrado ? '' : html`<div class="nv-acc"><button class="btn btn--sm btn--ghost" data-relleno="ciclo">Según ciclo</button><button class="btn btn--sm btn--ghost" data-relleno="ayer">Copiar ayer</button></div>`}</div>
    <div class="nv-hoy" data-fecha="${fecha}">${pers.map((p) => {
      const d = p.dias.find((x) => x.fecha === fecha) || {};
      const al = alertaDia(d);
      const e = estadoDia(p, fecha);
      return html`<button type="button" class="nv-hoy-f ${al ? 'is-al' : ''}" data-nv-dia="${p.id}|${fecha}"><div><b>${p.nombre}</b>${p.movido ? html`<span class="tag nv-mov" title="Desde ${p.movido.de}">movido ${dm(p.movido.desde)}</span>` : ''}<small>${[p.cuadrilla, p.diagrama].filter(Boolean).join(' · ')}${al ? ` · ${al}` : ''}</small></div>
        <span class="nv-cel nv-k-${CLASE[tipoCodigo(e.codigo)]} ${e.cargado ? '' : e.codigo ? 'is-proy' : ''}" title="${e.cargado || !e.codigo ? '' : 'Según diagrama, sin cargar'}">${e.codigo || '—'}</span>
        <span class="nv-hor">${d.ing != null ? `${fmtHora(d.ing)} – ${fmtHora(d.egr)}` : d.codigo ? '' : 'Sin cargar'}</span></button>`;
    })}</div></section>`;
}

function enlazar(el) {
  el.querySelector('#pt-mes')?.addEventListener('change', (e) => { periodo = e.target.value; datos = null; render(vista); });
  el.querySelector('#pt-q')?.addEventListener('input', (e) => { filtro.q = e.target.value; const pos = e.target.selectionStart; render(vista); const i = el.querySelector('#pt-q'); i.focus(); i.setSelectionRange(pos, pos); });
  el.querySelector('#pt-cua')?.addEventListener('change', (e) => { filtro.cuadrilla = e.target.value; render(vista); });
  el.querySelector('#pt-qui')?.addEventListener('change', (e) => { filtro.quincena = Number(e.target.value); render(vista); });
  el.querySelectorAll('[data-nv-dia]').forEach((b) => b.addEventListener('click', () => {
    const [id, fecha] = b.dataset.nvDia.split('|');
    const p = datos.personal.find((x) => x.id === id);
    abrirDia(p, fecha, p.dias.find((x) => x.fecha === fecha) || {}, { soloLectura: datos.estado === 'cerrado', onGuardado: (d) => {
      const i = p.dias.findIndex((x) => x.fecha === fecha); if (i >= 0) p.dias[i] = d; else p.dias.push(d); render(vista);
    } });
  }));
  el.querySelectorAll('[data-relleno]').forEach((b) => b.addEventListener('click', async () => {
    const fecha = el.querySelector('.nv-hoy').dataset.fecha;
    const modo = b.dataset.relleno;
    const items = visibles().filter((p) => !p.dias.some((d) => d.fecha === fecha && d.codigo)).map((p) => {
      const atras = modo === 'ayer' ? 1 : largoCiclo(p.diagrama);
      const f = new Date(fecha + 'T12:00:00Z'); f.setUTCDate(f.getUTCDate() - atras);
      const base = p.dias.find((d) => d.fecha === f.toISOString().slice(0, 10));
      return base?.codigo ? { persona: p, fecha, base } : null;
    }).filter(Boolean);
    if (!items.length) { toast(modo === 'ayer' ? 'No hay días de ayer para copiar en el personal sin cargar' : 'No hay un ciclo anterior cargado en este mes para el personal sin cargar', 'info', 5000); return; }
    if (!(await confirmDialog(`Se completan ${items.length} ${items.length === 1 ? 'persona' : 'personas'} sin cargar ${modo === 'ayer' ? 'con el día de ayer' : 'con el mismo día del ciclo anterior'}. Después se puede corregir cada una.`, { ok: 'Completar' }))) return;
    b.disabled = true;
    try { const n = await guardarVarios(items); toast(`${n} días completados`, 'ok'); } catch (e) { toast(e.message, 'error'); }
    render(vista);
  }));
  el.querySelector('#pt-enviar')?.addEventListener('click', async () => {
    const q = filtro.quincena || quincenaDe(hoyISO());
    const dias = diasDelMes(periodo).filter((x) => x.quincena === q);
    const faltan = datos.personal.reduce((a, p) => a + dias.filter((x) => !p.dias.some((d) => d.fecha === x.fecha && d.codigo)).length, 0);
    const al = datos.personal.reduce((a, p) => a + p.dias.filter((d) => dias.some((x) => x.fecha === d.fecha) && alertaDia(d)).length, 0);
    const msg = [`¿Enviar la ${q}.ª quincena de ${nombreParte(periodo)} a RRHH?`, faltan ? `Quedan ${faltan} días sin código.` : '', al ? `Hay ${al} alertas.` : ''].filter(Boolean).join(' ');
    if (!(await confirmDialog(msg, { ok: 'Enviar' }))) return;
    const { error } = await sb.rpc('enviar_quincena', { p_periodo: periodo, p_quincena: q });
    if (error) { toast(error.message, 'error'); return; }
    toast('Quincena enviada a RRHH', 'ok'); datos = null; render(vista);
  });
  el.querySelector('#pt-mover')?.addEventListener('click', () => mover(filtro.cuadrilla ? visibles().map((p) => p.id) : []));
  el.querySelectorAll('[data-mover-cua]').forEach((b) => b.addEventListener('click', () => mover(datos.personal.filter((p) => (p.cuadrilla || '') === b.dataset.moverCua).map((p) => p.id))));
  el.querySelectorAll('[data-asignar]').forEach((b) => b.addEventListener('click', () => asignar(el, ingresantes.find((n) => n.nomina_id === b.dataset.asignar))));
}

function asignar(el, n) {
  if (!n) return;
  const cuads = [...new Set(datos.personal.map((p) => p.cuadrilla).filter(Boolean))].sort();
  const diags = [...new Set(datos.personal.map((p) => p.diagrama).filter(Boolean))].sort();
  const root = openDrawer(html`<form class="form-grid" id="pt-asig">
    <p class="muted field--wide">${[n.puesto, n.yacimiento, n.sector].filter(Boolean).join(' · ')}</p>
    <label class="field"><span>Cuadrilla *</span><input name="cuadrilla" list="pt-cuads" required></label><datalist id="pt-cuads">${cuads.map((c) => html`<option value="${c}">`)}</datalist>
    <label class="field"><span>Diagrama *</span><input name="diagrama" list="pt-diags" required placeholder="7x7"></label><datalist id="pt-diags">${diags.map((c) => html`<option value="${c}">`)}</datalist>
    <label class="field"><span>Turno</span><select name="turno"><option value="">Según diagrama</option><option value="A">A (rotativo con noches)</option><option value="B">B (de día)</option><option value="S">Torre</option><option value="Y">Yacimiento (5x2)</option></select></label>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button class="btn btn--primary" type="submit">Asignar</button></div></form>`, { title: n.nombre });
  root.querySelector('#pt-asig').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const diag = f.diagrama.value.trim();
    const { error } = await sb.rpc('asignar_ingresante', { p_periodo: periodo, p_nomina: n.nomina_id, p_cuadrilla: f.cuadrilla.value.trim(), p_diagrama: diag, p_turno: f.turno.value || (/^5\s*x\s*2/i.test(diag) ? 'Y' : '') });
    if (error) { toast(error.message, 'error'); return; }
    toast('Ingresante asignado', 'ok'); closeDrawer(); datos = null; render(vista);
  });
}

// Mover personas: desde una fecha, a otra cuadrilla, diagrama, sector o yacimiento (vacío = sin cambio).
function mover(preIds = []) {
  const pre = new Set(preIds);
  const uniq = (xs) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const alc = datos.alcance || {};
  const yacs = uniq([...(alc.yacimientos || []), ...datos.personal.map((p) => p.yacimiento)]);
  const secs = uniq([...(alc.sectores || []), ...datos.personal.map((p) => p.sector)]);
  const cuads = uniq(datos.personal.map((p) => p.cuadrilla));
  const diags = uniq(datos.personal.map((p) => p.diagrama));
  const hoy = hoyISO();
  const grupos = porCuadrilla(datos.personal, hoy);
  const root = openDrawer(html`<form class="form-grid" id="pt-mov">
    <fieldset class="field field--wide u-grupo"><legend>Quiénes *</legend>
      ${grupos.map((g) => html`<div class="pt-mov-g"><label class="check"><input type="checkbox" data-todos="${g.cuadrilla}"> <b>${g.cuadrilla || 'Sin cuadrilla'}</b></label>
        <div class="checks">${g.personas.map((p) => html`<label class="check chip-check"><input type="checkbox" name="pers" value="${p.id}" data-cua="${g.cuadrilla}" ${pre.has(p.id) ? raw('checked') : ''}> ${p.nombre}</label>`)}</div></div>`)}</fieldset>
    <label class="field"><span>A partir del</span><input type="date" name="desde" required value="${enPeriodo(hoy, periodo) ? hoy : rangoPeriodo(periodo).desde}" min="${rangoPeriodo(periodo).desde}"></label>
    <label class="field"><span>Cuadrilla</span><input name="cuadrilla" list="pt-mcua" placeholder="Sin cambio"></label><datalist id="pt-mcua">${cuads.map((c) => html`<option value="${c}">`)}</datalist>
    <label class="field"><span>Diagrama</span><input name="diagrama" list="pt-mdia" placeholder="Sin cambio"></label><datalist id="pt-mdia">${diags.map((c) => html`<option value="${c}">`)}</datalist>
    <label class="field"><span>Sector</span><select name="sector"><option value="">Sin cambio</option>${secs.map((c) => html`<option>${c}</option>`)}</select></label>
    <label class="field"><span>Yacimiento</span><select name="yacimiento"><option value="">Sin cambio</option>${yacs.map((c) => html`<option>${c}</option>`)}</select></label>
    <label class="field field--wide"><span>Motivo</span><input name="motivo" required maxlength="200" placeholder="Cobertura de relevo, cambio de diagrama, refuerzo…"></label>
    <p class="note field--wide" id="pt-mov-nota" hidden>El cambio de sector o yacimiento se informa a RRHH y actualiza la Nómina.</p>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button class="btn btn--primary" type="submit">Mover</button></div>
  </form>`, { title: 'Mover personas', sub: nombreParte(periodo) });
  const f = root.querySelector('#pt-mov');
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.todos != null) f.querySelectorAll(`input[name=pers][data-cua="${CSS.escape(t.dataset.todos)}"]`).forEach((i) => { i.checked = t.checked; });
    root.querySelector('#pt-mov-nota').hidden = !(f.sector.value || f.yacimiento.value);
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = [...f.querySelectorAll('input[name=pers]:checked')].map((i) => i.value);
    if (!ids.length) { toast('Elegí al menos una persona', 'error'); return; }
    const v = (n) => f[n].value.trim();
    if (!v('cuadrilla') && !v('diagrama') && !v('sector') && !v('yacimiento')) { toast('Indicá a qué cuadrilla, diagrama, sector o yacimiento pasan', 'error'); return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    const { data, error } = await sb.rpc('mover_personal', { p_personal: ids, p_desde: v('desde'), p_yacimiento: v('yacimiento'), p_sector: v('sector'), p_cuadrilla: v('cuadrilla'), p_diagrama: v('diagrama'), p_motivo: v('motivo') });
    btn.disabled = false;
    if (error) { toast(error.message, 'error'); return; }
    toast(`${data} ${data === 1 ? 'persona movida' : 'personas movidas'}${v('sector') || v('yacimiento') ? ' · RRHH recibe el aviso' : ''}`, 'ok');
    closeDrawer(); datos = null; render(vista);
  });
}
