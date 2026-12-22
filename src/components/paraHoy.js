// "Para hoy": lo urgente del día en una franja, arriba de Posiciones (solo RRHH).
// Cada ítem lleva a la pantalla correspondiente con el filtro ya aplicado.
import { html } from '../lib/html.js';
import { NOVEDADES_OCULTA } from '../lib/ocultos.js';
import { state } from '../lib/store.js';
import { todayISO } from '../lib/format.js';
import { estaDemorado, isCovered, monthKey } from '../lib/kpis.js';
import { pendientesDeAviso } from './avisos.js';
import { preingresoProgress } from './ingreso.js';
import { estadoMedico } from './examen.js';
import { icono } from './iconos.js';
import { cumplesCampana, hayCumples } from './cumples.js';
import { esperaVencida, ESPERA_DIAS } from '../lib/evaluacion.js';
import { avisosSupervisor } from '../lib/avisosSupervisor.js';
import { sinTitular } from './ternaCaida.js';
import { loadLocal, saveLocal } from './ui.js';
import { ESPACIO_TOTAL, ESPACIO_AVISO } from '../lib/postulacion.js';

// Supervisor (rol entrevistador): avisos propios. "Nuevas" y "revisadas" se dan por vistas al abrir la campanita.
const esSupervisor = () => state.isEntrevistador && !state.canRead;

// Laborales (Relaciones Laborales): candidatos en etapa Validación RRLL sin validar con el sindicato.
export function itemsLaborales() {
  const n = (state.candidates || []).filter((c) => c.stage === 'validacion_rrll' && !c.validacion_sindicato).length;
  return n ? [['validar', n, (x) => `${x} ${x === 1 ? 'candidato' : 'candidatos'} para validar con el sindicato`, 'alerta']] : [];
}
const claveVistos = () => `reclutapp.sup.vistos.${state.session?.user?.id || ''}`;
function vistos() { const v = loadLocal(claveVistos(), {}) || {}; return { nuevas: new Set(v.nuevas || []), revisadas: new Set(v.revisadas || []) }; }
function supervisor() { return avisosSupervisor({ mis: state.misEntrevistas, sillas: state.misSillas, cumples: state.misCumples, hoy: todayISO(), vistos: vistos() }); }
export function marcarVistos() {
  if (!esSupervisor()) return;
  const { claves } = supervisor(); const v = vistos();
  // solo se guardan los que siguen pendientes (la lista no crece sin límite)
  const pend = new Set(state.misEntrevistas.map((c) => c.id));
  saveLocal(claveVistos(), { nuevas: [...v.nuevas, ...claves.nuevas].filter((id) => pend.has(id)), revisadas: [...v.revisadas, ...claves.revisadas].filter((k) => pend.has(k.split(':')[0])) });
}

const masDias = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function items() {
  const hoy = todayISO();
  const semana = masDias(hoy, 7);
  const semana30 = masDias(hoy, 30); // plazos fijos: aviso con 30 días para decidir la renovación
  const byId = new Map(state.candidates.map((c) => [c.id, c]));
  const ingresosSemana = state.positions.filter((p) => p.stage === 'proximo_ingreso' && p.fecha_ingreso && p.fecha_ingreso >= hoy && p.fecha_ingreso <= semana)
    .filter((p) => { const c = byId.get(p.candidate_id); return !c || preingresoProgress(c).missing.length; });
  const mes = monthKey(hoy);
  return [
    ['espacio', (state.resumenPost?.bytes || 0) >= ESPACIO_TOTAL * ESPACIO_AVISO ? Math.round((state.resumenPost.bytes / ESPACIO_TOTAL) * 100) : 0, (n) => `Archivos: ${n} % del espacio usado`, 'alerta'],
    ['ot', state.soloLectura ? 0 : (state.solicitudesOT || []).filter((x) => x.estado === 'pendiente').length, (n) => `${n} ${n === 1 ? 'pedido de OT' : 'pedidos de OT'} para aprobar`, 'alerta'],
    ['sap', state.sapPendientes || 0, (n) => `${n} ${n === 1 ? 'cambio de la nómina SAP' : 'cambios de la nómina SAP'} para aprobar`, 'alerta'],
    ['movimientos', NOVEDADES_OCULTA ? 0 : state.movPendientes || 0, (n) => `${n} ${n === 1 ? 'movimiento de personal informado' : 'movimientos de personal informados'} por facilitadores`, 'aviso'],
    ['sintitular', sinTitular().length, (n) => `${n} ${n === 1 ? 'silla quedó' : 'sillas quedaron'} sin titular por baja`, 'alerta'],
    ['entrevistas', (state.evaluaciones || []).filter((ev) => ev.revision === 'pendiente').length, (n) => `${n} ${n === 1 ? 'resultado de entrevista' : 'resultados de entrevista'} para revisar`, 'alerta'],
    ['validados', state.candidates.filter((c) => c.stage === 'validacion_rrll' && c.validacion_sindicato).length, (n) => `${n} ${n === 1 ? 'candidato validado' : 'candidatos validados'} por el sindicato`, 'aviso'],
    ['espera', (state.evaluaciones || []).filter((ev) => ev.rol === 'entrevistador' && esperaVencida(ev, hoy) && ['cv_recibido', 'entrevista'].includes(byId.get(ev.candidate_id)?.stage)).length, (n) => `${n} ${n === 1 ? 'candidato' : 'candidatos'} en espera hace más de ${ESPERA_DIAS} días`, 'alerta'],
    ['referidos', (state.evaluaciones || []).filter((ev) => ev.referido_estado === 'pendiente').length, (n) => `${n} ${n === 1 ? 'candidato referido' : 'candidatos referidos'} a otro sector`, 'aviso'],
    ['avisar', pendientesDeAviso().length, (n) => `${n} ${n === 1 ? 'aviso pendiente' : 'avisos pendientes'}`, 'aviso'],
    ['demorados', state.candidates.filter((c) => estaDemorado(c, hoy)).length, (n) => `${n} ${n === 1 ? 'proceso demorado' : 'procesos demorados'}`, 'alerta'],
    ['interconsulta', state.candidates.filter((c) => c.epo && estadoMedico(c).code === 'interconsulta').length, (n) => `${n} ${n === 1 ? 'interconsulta abierta' : 'interconsultas abiertas'}`, 'aviso'],
    ['ingresos', ingresosSemana.length, (n) => `${n} ${n === 1 ? 'ingreso' : 'ingresos'} esta semana con datos faltantes`, 'aviso'],
    ['plazos', state.nomina.filter((n) => n.estado === 'activo' && n.fin_pf && n.fin_pf <= semana30).length,
      (n) => `${n} ${n === 1 ? 'plazo fijo vence' : 'plazos fijos vencen'} en 30 días`, state.nomina.some((n) => n.estado === 'activo' && n.fin_pf && n.fin_pf < hoy) ? 'alerta' : 'aviso'],
    ['vencen', state.positions.filter((p) => !isCovered(p) && monthKey(p.fecha_objetivo) === mes).length, (n) => `${n} ${n === 1 ? 'silla vence' : 'sillas vencen'} este mes`, 'neutro'],
  ].filter(([k, n]) => n > 0 && !(state.soloLectura && SOLO_RRHH.has(k)));
}
// tareas que solo hace RRHH: OT (solo lectura) no las ve en la campanita
const SOLO_RRHH = new Set(['avisar', 'espacio', 'movimientos', 'validados']);

// dentro: va dentro de la franja del resumen del día, sin los ítems que ya muestran sus tarjetas
const EN_RESUMEN = new Set(['entrevistas', 'ingresos']);
export function paraHoy({ dentro = false } = {}) {
  if (!state.isStaff) return '';
  const xs = items().filter(([k]) => !(dentro && EN_RESUMEN.has(k)));
  if (!xs.length) return '';
  const chips = xs.map(([k, n, txt, tono]) => html`<button type="button" class="hoy hoy--${tono}" data-hoy="${k}">${txt(n)}</button>`);
  if (dentro) return html`<div class="rd-hoy" aria-label="Para hoy"><span class="para-hoy-tit">Para hoy</span>${chips}</div>`;
  return html`<section class="para-hoy" aria-label="Para hoy"><span class="para-hoy-tit">Para hoy</span>${chips}</section>`;
}

// Lleva a la pantalla con el filtro aplicado
export async function irA(k) {
  if (k.startsWith('sup-')) {
    const m = await import('../views/misEntrevistas.js');
    const destino = { 'sup-nuevas': ['misentrevistas', 'pend'], 'sup-espera': ['misentrevistas', 'espera'], 'sup-revisadas': ['misentrevistas', 'hist'], 'sup-hoy': ['miagenda'], 'sup-manana': ['miagenda'], 'sup-cumple': ['miagenda'], 'sup-ingresos': ['missillas'] }[k] || ['misentrevistas'];
    if (destino[1]) m.elegirVista(destino[1]);
    if (destino[0] === 'miagenda') m.agendaHoy();
    if (location.hash.startsWith('#/' + destino[0])) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/' + destino[0];
    return;
  }
  if (k === 'espacio') return;
  if (k === 'validar') {
    if (location.hash.startsWith('#/validar')) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/validar';
    return;
  }
  if (k === 'validados') {
    (await import('../views/candidatos.js')).elegirRapido('validados');
    (await import('./ui.js')).saveLocal('reclutapp.tab.candidatos', 'listado');
    location.hash = '#/candidatos';
    return;
  }
  if (k === 'ot') { (await import('./solicitudesOT.js')).abrirSolicitudes(); return; }
  if (k === 'sap') {
    (await import('../views/nomina.js')).elegirTab('sap');
    if (location.hash.startsWith('#/nomina')) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/nomina';
    return;
  }
  if (k === 'movimientos') {
    (await import('./ui.js')).saveLocal('reclutapp.tab.novedades', 'movimientos');
    if (location.hash.startsWith('#/novedades')) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/novedades';
    return;
  }
  if (k === 'entrevistas' || k === 'referidos' || k === 'espera') {
    (await import('./ui.js')).saveLocal('reclutapp.tab.entrevistas', 'control');
    if (location.hash.startsWith('#/entrevistas')) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/entrevistas';
  } else if (k === 'avisar' || k === 'demorados') {
    const m = await import('../views/candidatos.js');
    m.elegirRapido(k);
    const { saveLocal } = await import('./ui.js');
    saveLocal('reclutapp.tab.candidatos', 'listado');
    location.hash = '#/candidatos';
  } else if (k === 'sintitular') {
    (await import('./ternaCaida.js')).abrirSinTitular();
  } else if (k === 'interconsulta') {
    (await import('../views/examenes.js')).elegirGrupo('interconsulta');
    (await import('./ui.js')).saveLocal('reclutapp.tab.examenes', 'personas');
    location.hash = '#/examenes';
  } else if (k === 'ingresos') {
    (await import('../views/ingresos.js')).elegirVista('falta');
    location.hash = '#/ingresos';
  } else if (k === 'plazos') {
    (await import('../views/nomina.js')).elegirPlazos(30);
    location.hash = '#/nomina';
  } else if (k === 'vencen') {
    (await import('../views/posiciones.js')).elegirVencenEsteMes();
    return 'redibujar';
  }
}

// Campanita de la barra superior: cantidad de pendientes y la misma lista desplegable
export function campanaHtml() {
  if (state.isLaborales) {
    const n = itemsLaborales().length;
    const tit = n ? 'Para validar: hay candidatos nuevos' : 'Para validar: nada pendiente';
    return html`<button type="button" class="icon-btn btn-campana" id="btn-campana" aria-haspopup="true" aria-expanded="false" title="${tit}" aria-label="${tit}">${icono('campana')}${n ? html`<b class="campana-n">${n}</b>` : ''}</button>`;
  }
  if (!state.isStaff && !esSupervisor()) return '';
  const sup = esSupervisor() ? supervisor() : null;
  const n = sup ? sup.items.length + (sup.cumpleHoy.length + sup.cumpleManana.length ? 1 : 0) : items().length + (hayCumples() ? 1 : 0);
  const tit = n ? `Para hoy: ${n} ${n === 1 ? 'aviso' : 'avisos'}` : 'Para hoy: nada pendiente';
  return html`<button type="button" class="icon-btn btn-campana" id="btn-campana" aria-haspopup="true" aria-expanded="false" title="${tit}" aria-label="${tit}">${icono('campana')}${n ? html`<b class="campana-n">${n}</b>` : ''}</button>`;
}
export function campanaLista() {
  if (state.isLaborales) return pendientesLista(itemsLaborales());
  if (esSupervisor()) return campanaSupervisor();
  const xs = items();
  const cumples = cumplesCampana();
  return html`${cumples}${xs.length || !cumples ? pendientesLista(xs) : ''}`;
}
function pendientesLista(xs) {
  return xs.length ? html`<span class="campana-tit">Para hoy</span>${xs.map(([k, n, txt, tono]) => html`<button type="button" class="hoy hoy--${tono}" data-hoy="${k}">${txt(n)}</button>`)}`
    : html`<span class="campana-tit">Para hoy</span><p class="campana-vacio">No hay pendientes.</p>`;
}

function campanaSupervisor() {
  const { items: xs, cumpleHoy, cumpleManana } = supervisor();
  const cum = (p) => html`<button type="button" class="cc-item" data-hoy="sup-cumple"><b>${p.nombre}</b><span>${[p.puesto, p.yacimiento].filter(Boolean).join(' · ')}</span></button>`;
  return html`${cumpleHoy.length || cumpleManana.length ? html`<div class="campana-cumples">
      <span class="campana-tit">${icono('cumple')} Cumpleaños de tu equipo</span>
      ${cumpleHoy.length ? html`<span class="cc-grupo">Hoy</span>${cumpleHoy.map(cum)}` : ''}
      ${cumpleManana.length ? html`<span class="cc-grupo">Mañana</span>${cumpleManana.map(cum)}` : ''}
    </div>` : ''}
    ${xs.length || !(cumpleHoy.length || cumpleManana.length) ? pendientesLista(xs) : ''}`;
}

// Pendientes de quien entra, como [clave, cantidad] (para los numeritos de la pantalla Inicio)
export function pendientesInicio() {
  if (state.isLaborales) return itemsLaborales().map(([k, n]) => [k, n]);
  if (esSupervisor()) return supervisor().items.map(([k, n]) => [k, n]);
  return state.isStaff ? items().map(([k, n]) => [k, n]) : [];
}
