// Parte diario del Facilitador: personal de sus cuadrillas (función mi_parte, sin DNI ni importes).
// Pestañas: Mes (grilla) y Hoy (lista del día con "Según ciclo" y "Copiar ayer"). Envío por quincena.
import { html } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { toast, confirmDialog, openDrawer, closeDrawer, loadLocal } from '../components/ui.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis, mTabs } from '../components/moderno.js';
import { resumenDiaFacilitador } from '../components/resumenDia.js';
import { grilla, leyenda, abrirDia, guardarVarios, hoyISO, diasDelMes } from '../components/parte.js';
import { alertaDia, fmtHora, largoCiclo, tipoCodigo } from '../lib/horas.js';
import { nombreMesMay, mesAnterior } from '../lib/novedadesDatos.js';

let datos = null; let cargando = false; let periodo = hoyISO().slice(0, 8) + '01'; let ingresantes = [];
let filtro = { q: '', cuadrilla: '', quincena: Number(hoyISO().slice(8, 10)) > 15 ? 2 : 1 };

async function cargar(el) {
  cargando = true;
  const [r, ing] = await Promise.all([sb.rpc('mi_parte', { p_periodo: periodo }), sb.rpc('mis_ingresantes', { p_periodo: periodo })]);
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
  const hoy = hoyISO(); const enMes = hoy.startsWith(periodo.slice(0, 7));
  const hoyCargados = (datos.personal || []).filter((p) => p.dias.some((d) => d.fecha === hoy && d.codigo)).length;
  const alertas = (datos.personal || []).flatMap((p) => p.dias.filter((d) => alertaDia(d)).map((d) => ({ p, d })));
  const cerrado = datos.estado === 'cerrado';
  const env = datos.enviados || [];
  const meses = [0, 1, 2].map((i) => { let p = hoyISO().slice(0, 8) + '01'; for (let k = 0; k < i; k++) p = mesAnterior(p); return p; });
  const q = filtro.quincena;
  el.innerHTML = String(html`${mHead({ titulo: 'Parte diario', sub: `${nombreMesMay(periodo)}${cerrado ? ' · cerrado' : ''} · ${env.length ? `${env.map((x) => `${x}.ª`).join(' y ')} quincena enviada` : 'sin envíos'}`,
    acciones: html`<label class="nv-sel"><span>Mes</span><select id="pt-mes">${meses.map((m) => html`<option value="${m}" ${m === periodo ? 'selected' : ''}>${nombreMesMay(m)}</option>`)}</select></label>
      ${cerrado ? '' : html`<button class="btn btn--primary" id="pt-enviar">Enviar ${q}.ª quincena a RRHH</button>`}` })}
    ${datos.estado == null ? html`<div class="nv-aviso">RRHH todavía no abrió ${nombreMesMay(periodo)}.</div>` : ''}
    ${enMes ? resumenDiaFacilitador({ total: datos.personal.length, cargados: hoyCargados, alertas: alertas.length, enviados: env }) : html`<div class="mk-fila">${mKpis([{ icono: 'personas', label: 'Mi personal', valor: datos.personal.length, sub: `${cuads.length} ${cuads.length === 1 ? 'cuadrilla' : 'cuadrillas'}` },
      enMes ? { icono: 'reloj', label: 'Hoy cargado', valor: `${hoyCargados}/${datos.personal.length}`, barra: datos.personal.length ? hoyCargados / datos.personal.length * 100 : 0 } : null,
      { icono: 'revisar', label: 'Alertas', valor: alertas.length, sub: 'código y horario', tono: alertas.length ? 'alerta' : '' },
    ].filter(Boolean))}</div>`}
    ${ingresantes.map((n) => html`<div class="nv-aviso"><span><b>${n.nombre}</b> · ${[n.puesto, n.yacimiento].filter(Boolean).join(' · ')} · ingresa el ${n.fecha_ingreso ? n.fecha_ingreso.split('-').reverse().slice(0, 2).join('/') : '—'}</span>
      ${cerrado ? '' : html`<button class="btn btn--sm btn--primary" data-asignar="${n.nomina_id}">Asignar cuadrilla y diagrama</button>`}</div>`)}
    ${mTabs('parte', [['hoy', 'Hoy'], ['mes', 'Mes']], tab)}
    <section class="m-barra"><label class="m-buscar"><input type="search" id="pt-q" placeholder="Buscar persona" value="${filtro.q}"></label>
      <label class="nv-sel"><span>Cuadrilla</span><select id="pt-cua"><option value="">Todas</option>${cuads.map((c) => html`<option ${c === filtro.cuadrilla ? 'selected' : ''}>${c}</option>`)}</select></label>
      ${tab === 'mes' ? html`<label class="nv-sel"><span>Ver</span><select id="pt-qui"><option value="1" ${q === 1 ? 'selected' : ''}>1.ª quincena</option><option value="2" ${q === 2 ? 'selected' : ''}>2.ª quincena</option><option value="0" ${q === 0 ? 'selected' : ''}>Todo el mes</option></select></label>` : ''}</section>
    ${!datos.personal.length ? mascot('empty', { title: 'Sin personal', text: 'No hay personal de tus cuadrillas en este mes.' })
      : tab === 'mes' ? html`<section class="card"><div class="nv-cardh"><h2 class="card-title">${nombreMesMay(periodo)}</h2>${leyenda()}</div>${grilla(pers, periodo, { edit: true, desde: q === 2 ? 16 : 1, hasta: q === 1 ? 15 : 31 })}</section>`
      : vistaHoy(pers, enMes ? hoy : diasDelMes(periodo).at(-1).fecha, cerrado)}`);
  enlazar(el);
}

function vistaHoy(pers, fecha, cerrado) {
  const dd = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
  return html`<section class="card"><div class="nv-cardh"><h2 class="card-title">Parte del ${dd}</h2>
    ${cerrado ? '' : html`<div class="nv-acc"><button class="btn btn--sm btn--ghost" data-relleno="ciclo">Según ciclo</button><button class="btn btn--sm btn--ghost" data-relleno="ayer">Copiar ayer</button></div>`}</div>
    <div class="nv-hoy" data-fecha="${fecha}">${pers.map((p) => {
      const d = p.dias.find((x) => x.fecha === fecha) || {};
      const al = alertaDia(d);
      return html`<button type="button" class="nv-hoy-f ${al ? 'is-al' : ''}" data-nv-dia="${p.id}|${fecha}"><div><b>${p.nombre}</b><small>${[p.cuadrilla, p.diagrama].filter(Boolean).join(' · ')}${al ? ` · ${al}` : ''}</small></div>
        <span class="nv-cel nv-k-${{ dia: 'D', noche: 'N', tarde: 'T', franco: 'F', ft: 'FT', vac: 'V', lic: 'X', relevo: 'D', vacio: '0' }[tipoCodigo(d.codigo)]}">${d.codigo || '—'}</span>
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
    const q = filtro.quincena || (Number(hoyISO().slice(8, 10)) > 15 ? 2 : 1);
    const dias = diasDelMes(periodo).filter((x) => (q === 1 ? x.d <= 15 : x.d > 15));
    const faltan = datos.personal.reduce((a, p) => a + dias.filter((x) => !p.dias.some((d) => d.fecha === x.fecha && d.codigo)).length, 0);
    const al = datos.personal.reduce((a, p) => a + p.dias.filter((d) => dias.some((x) => x.fecha === d.fecha) && alertaDia(d)).length, 0);
    const msg = [`¿Enviar la ${q}.ª quincena de ${nombreMesMay(periodo)} a RRHH?`, faltan ? `Quedan ${faltan} días sin código.` : '', al ? `Hay ${al} alertas.` : ''].filter(Boolean).join(' ');
    if (!(await confirmDialog(msg, { ok: 'Enviar' }))) return;
    const { error } = await sb.rpc('enviar_quincena', { p_periodo: periodo, p_quincena: q });
    if (error) { toast(error.message, 'error'); return; }
    toast('Quincena enviada a RRHH', 'ok'); datos = null; render(vista);
  });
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
