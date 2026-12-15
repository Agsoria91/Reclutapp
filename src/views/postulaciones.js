// Postulaciones web (solo RRHH): bandeja de nuevas, banco de candidatos, búsquedas publicadas y revisadas.
// Las postulaciones llegan por el formulario público (#/postular) y RRHH decide: pasar a candidato,
// mover a otra búsqueda, pasar al banco o descartar.
import './postulaciones.css';
import { html, raw } from '../lib/html.js';
import { state, loadAll, set } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { todayISO } from '../lib/format.js';
import { toast, toastDeshacer, openDrawer, closeDrawer, formData, confirmDialog } from '../components/ui.js';
import { mHead, mKpis, mTabs, subTab } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';
import { YACIMIENTOS } from '../data/yacimientos.js';
import {
  AREAS, ESPECIALIDADES, EXPERIENCIA, LICENCIA, coincidencia, NIVEL_TXT, ORDEN_NIVEL, postulaATodo, aLimpiar,
  residenciaLabel, estudiosLabel, experienciaLabel, licenciaLabel, diagramaWebLabel, diagramaWeb, requisitosTexto,
  dniLimpio, ESPACIO_TOTAL, ESPACIO_AVISO, PROVINCIAS, residenciaTexto, vinculoTexto, enNomina,
} from '../lib/postulacion.js';

let datos = null; // { post: [], busq: [] }
let cargando = false;
let vista = null; // elemento donde se dibuja ahora (la app puede volver a llamar a render mientras carga)
let limpio = false;
let areaBanco = '';
let provincia = '';
const deProv = (p) => !provincia || (p.provincia || (p.residencia === 'no_vive' ? '' : 'Neuquén')) === provincia;

const nombreYac = (c) => YACIMIENTOS.find((y) => y.codigo === c)?.nombre || c || '';
const fecha = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const link = () => `${location.origin}${location.pathname.replace(/[^/]*$/, "")}postulate/`;
const DIAG_SILLA = [['7x7', '7x7'], ['2x1', '10x5'], ['LaV', 'Lun a Vie']];

async function cargar(el) {
  if (cargando) return;
  cargando = true;
  const [p, b] = await Promise.all([
    sb.from('postulaciones').select('*').order('creada', { ascending: false }),
    sb.from('busquedas').select('*').order('creada', { ascending: false }),
  ]);
  cargando = false;
  el = vista || el;
  if (p.error || b.error) { el.innerHTML = String(mascot('error', { text: (p.error || b.error).message })); return; }
  datos = { post: p.data || [], busq: b.data || [] };
  if (!limpio && !state.soloLectura) { limpio = true; limpiar(); }
  dibujar(el);
}

// CV de descartadas a los 90 días y banco vencido a los 12 meses (libera espacio)
async function limpiar() {
  const { cvDescartadas, bancoVencido } = aLimpiar(datos.post, todayISO());
  const conCv = [...cvDescartadas, ...bancoVencido].filter((x) => x.cv_path);
  if (conCv.length) await sb.storage.from('postulaciones').remove(conCv.map((x) => x.cv_path));
  for (const x of cvDescartadas) await sb.from('postulaciones').update({ cv_path: null }).eq('id', x.id);
  for (const x of bancoVencido) await sb.from('postulaciones').update({ estado: 'vencida', cv_path: null }).eq('id', x.id);
}

export function render(el) {
  if (!state.isStaff) { el.innerHTML = String(mascot('empty', { title: 'Solo RRHH', text: 'Ingresá con un usuario de RRHH.' })); return; }
  if (!el._init) { el._init = true; if (!cargando) datos = null; bind(el); }
  vista = el;
  if (!datos) { el.innerHTML = String(mascot('loading')); cargar(el); return; }
  dibujar(el);
}

function etiquetas(p) {
  const dni = p.dni;
  const otras = datos.post.filter((x) => x.dni === dni && x.id !== p.id).length;
  const esCand = state.candidates.some((c) => dniLimpio(c.dni) === dni);
  return html`${p.vinculo_interno ? html`<span class="pw-tag pw-tag--vinc" title="${vinculoTexto(p)}">Vínculo interno</span>` : ''}
    ${esCand && p.estado !== 'candidato' ? html`<span class="pw-tag pw-tag--cand">Ya es candidato</span>` : ''}
    ${postulaATodo(datos.post, dni, todayISO()) ? html`<span class="pw-tag pw-tag--todo">Postula a todo</span>` : otras ? html`<span class="pw-tag">Ya postuló</span>` : ''}`;
}
const busqDe = (p) => datos.busq.find((b) => b.id === p.busqueda_id) || null;
function nivelTag(p) {
  const c = coincidencia(p, busqDe(p));
  return html`<span class="pw-nivel pw-nivel--${c.nivel}" title="${[...c.faltas, ...c.puntos].join(' · ')}">${NIVEL_TXT[c.nivel]}</span>`;
}

function tabla(lista, { banco = false } = {}) {
  if (!lista.length) return html`<p class="vacio">${banco ? 'No hay candidatos en el banco.' : 'No hay postulaciones nuevas.'}</p>`;
  return html`<div class="table-wrap"><table class="tbl tbl--compact is-clickable">
    <thead><tr><th>Postulante</th><th>${banco ? 'Área de interés' : 'Búsqueda'}</th><th>Experiencia</th><th>Residencia</th><th>Estudios</th>${banco ? '' : raw('<th>Coincidencia</th>')}<th>Fecha</th><th></th></tr></thead>
    <tbody>${lista.map((p) => { const b = busqDe(p); return html`<tr data-post="${p.id}">
      <td><b>${p.nombre}</b><small class="muted pw-sub">${p.localidad}</small>${etiquetas(p)}</td>
      <td>${b ? html`${b.puesto}<small class="muted pw-sub">${nombreYac(b.yacimiento)}</small>` : p.area_interes || '—'}</td>
      <td>${experienciaLabel(p.experiencia)}</td>
      <td>${residenciaTexto(p)}</td>
      <td>${estudiosLabel(p.estudios)}</td>
      ${banco ? '' : html`<td>${nivelTag(p)}</td>`}
      <td>${fecha(p.actualizada)}</td>
      <td class="pw-acc">${p.cv_path ? html`<button type="button" class="btn btn--ghost btn--sm" data-pact="cv" data-id="${p.id}">CV</button>` : ''}
        <button type="button" class="btn btn--primary btn--sm" data-pact="candidato" data-id="${p.id}">Pasar a candidato</button></td>
    </tr>`; })}</tbody></table></div>`;
}

function tablaBusquedas() {
  const n = (b, est) => datos.post.filter((p) => p.busqueda_id === b.id && (!est || p.estado === est)).length;
  return html`<section class="card">
    <div class="pw-cab"><h2 class="card-title">Búsquedas</h2><button type="button" class="btn btn--primary btn--sm" data-pact="nueva-busq">Nueva búsqueda</button></div>
    ${datos.busq.length ? html`<div class="table-wrap"><table class="tbl tbl--compact is-clickable">
      <thead><tr><th>Puesto</th><th>Yacimiento</th><th>Diagrama</th><th>Área</th><th>Requisitos</th><th>Nuevas</th><th>Total</th><th>Estado</th></tr></thead>
      <tbody>${datos.busq.map((b) => html`<tr data-busq="${b.id}">
        <td><b>${b.puesto}</b></td><td>${nombreYac(b.yacimiento)}</td><td>${diagramaWebLabel(diagramaWeb(b.diagrama))}</td>
        <td>${[b.area, b.especialidad].filter(Boolean).join(' · ')}</td><td>${requisitosTexto(b).join(' · ') || '—'}</td>
        <td>${n(b, 'nueva')}</td><td>${n(b)}</td>
        <td><span class="pw-tag ${b.publicada ? 'pw-tag--pub' : ''}">${b.publicada ? 'Publicada' : 'Pausada'}</span></td>
      </tr>`)}</tbody></table></div>` : html`<p class="vacio">Todavía no hay búsquedas. Las que publiques aparecen en el formulario.</p>`}
  </section>`;
}

function tablaRevisadas(lista) {
  const EST = { candidato: 'Pasó a candidato', descartada: 'Descartada', vencida: 'Vencida' };
  return lista.length ? html`<div class="table-wrap"><table class="tbl tbl--compact is-clickable">
    <thead><tr><th>Postulante</th><th>Búsqueda o área</th><th>Resultado</th><th>Fecha</th></tr></thead>
    <tbody>${lista.map((p) => { const b = busqDe(p); return html`<tr data-post="${p.id}"><td><b>${p.nombre}</b><small class="muted pw-sub">${p.localidad}</small></td>
      <td>${b ? `${b.puesto} · ${nombreYac(b.yacimiento)}` : p.area_interes || '—'}</td><td>${EST[p.estado] || p.estado}</td><td>${fecha(p.revisada || p.actualizada)}</td></tr>`; })}</tbody></table></div>`
    : html`<p class="vacio">Todavía no hay postulaciones revisadas.</p>`;
}

function selProv() {
  const usadas = new Set(datos.post.map((p) => p.provincia || (p.residencia === 'no_vive' ? '' : 'Neuquén')).filter(Boolean));
  return html`<label class="fselect"><span class="sr-only">Provincia</span><select id="pw-prov"><option value="">Todas las provincias</option>${PROVINCIAS.filter((v) => usadas.has(v) || v === provincia).map((v) => html`<option ${v === provincia ? raw('selected') : ''}>${v}</option>`)}</select></label>`;
}

// Excel con todas las postulaciones (los CV no viajan: solo se indica si lo adjuntó)
async function descargar() {
  const EST = { nueva: 'Nueva', banco: 'Banco', candidato: 'Pasó a candidato', descartada: 'Descartada', vencida: 'Vencida' };
  const { downloadXlsx } = await import('../lib/xlsx.js');
  const cols = [['N.º', 13], ['Fecha', 11], ['Estado', 16], ['Búsqueda', 26], ['Yacimiento', 18], ['Área de interés', 24], ['Coincidencia', 12],
    ['Nombre y apellido', 26], ['DNI', 11], ['Nacimiento', 11], ['Celular', 14], ['Mail', 26], ['Provincia', 16], ['Localidad', 18],
    ['Antigüedad en Neuquén', 22], ['Estudios', 20], ['Experiencia', 16], ['Última empresa', 26], ['Licencia', 12], ['Diagramas', 14], ['Familiar o conocido en EFiS', 14], ['Nombre del vínculo', 24], ['Relación', 18], ['CV adjunto', 10]];
  const dmy = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
  const rows = datos.post.map((p) => { const b = busqDe(p); const prov = p.provincia || (p.residencia === 'no_vive' ? '' : 'Neuquén'); return [
    p.nro, dmy(p.creada), EST[p.estado] || p.estado, b?.puesto || '', b ? nombreYac(b.yacimiento) : '', p.area_interes || '',
    b ? NIVEL_TXT[coincidencia(p, b).nivel] : '', p.nombre, p.dni, dmy(p.nacimiento), p.telefono, p.mail || '', prov, p.localidad,
    prov === 'Neuquén' ? residenciaLabel(p.residencia) : '', estudiosLabel(p.estudios), experienciaLabel(p.experiencia), p.ultima_empresa || '',
    licenciaLabel(p.licencia), (p.diagramas || []).map(diagramaWebLabel).join(', '),
    p.vinculo_interno == null ? '' : p.vinculo_interno ? 'Sí' : 'No', p.vinculo_nombre || '', p.vinculo_relacion || '', p.cv_path ? 'Sí' : 'No']; });
  downloadXlsx(`Postulaciones_web_${todayISO()}.xlsx`, [{ name: 'Postulaciones', title: 'Postulaciones web', note: `${rows.length} postulaciones`,
    columns: cols.map(([header, width]) => ({ header, width })), rows }]);
  toast(`Excel descargado: ${rows.length} postulaciones`, 'ok');
}

function dibujar(el) {
  const post = datos.post;
  const nuevas = post.filter((p) => p.estado === 'nueva' && deProv(p))
    .sort((a, b) => ORDEN_NIVEL[coincidencia(a, busqDe(a)).nivel] - ORDEN_NIVEL[coincidencia(b, busqDe(b)).nivel] || b.creada.localeCompare(a.creada));
  const banco = post.filter((p) => p.estado === 'banco' && deProv(p) && (!areaBanco || String(p.area_interes || '').startsWith(areaBanco)));
  const revisadas = post.filter((p) => ['candidato', 'descartada', 'vencida'].includes(p.estado));
  const hace30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const pasadas = post.filter((p) => p.estado === 'candidato' && (p.revisada || '') >= hace30).length;
  const bytes = state.resumenPost?.bytes || 0;
  const pct = Math.round((bytes / ESPACIO_TOTAL) * 1000) / 10;
  const tab = subTab('postulaciones', ['bandeja', 'banco', 'busquedas', 'revisadas'], 'bandeja');
  el.innerHTML = String(html`
    ${mHead({ titulo: 'Postulaciones web', sub: `${datos.busq.filter((b) => b.publicada).length} búsquedas publicadas`, acciones: html`
      <button type="button" class="btn btn--sm btn--excel" data-pact="excel">Descargar Excel</button>
      <button type="button" class="btn btn--sm" data-pact="copiar">Copiar link del formulario</button>
      <a class="btn btn--ghost btn--sm" href="#/postular" target="_blank" rel="noopener">Ver formulario</a>` })}
    ${mKpis([
      { id: 'pw-nuevas', label: 'Nuevas', valor: nuevas.length, icono: 'postulaciones', sub: `${nuevas.filter((p) => coincidencia(p, busqDe(p)).nivel === 'alta').length} con coincidencia alta` },
      { id: 'pw-banco', label: 'En el banco', valor: post.filter((p) => p.estado === 'banco').length, icono: 'personas', sub: 'vencen a los 12 meses' },
      { id: 'pw-pasadas', label: 'Pasaron a candidato', valor: pasadas, icono: 'candidatos', sub: 'últimos 30 días' },
      { id: 'pw-espacio', label: 'Espacio de archivos', valor: `${String(pct).replace('.', ',')} %`, icono: 'documento', tono: bytes >= ESPACIO_TOTAL * ESPACIO_AVISO ? 'alerta' : '', sub: `${Math.round(bytes / 1048576)} MB de 1 GB`, barra: pct },
    ])}
    ${mTabs('postulaciones', [['bandeja', `Bandeja (${nuevas.length})`], ['banco', 'Banco'], ['busquedas', 'Búsquedas'], ['revisadas', 'Revisadas']], tab)}
    ${tab === 'bandeja' ? html`<section class="card"><div class="pw-cab"><h2 class="card-title">Postulaciones nuevas</h2>${selProv()}</div>${tabla(nuevas)}</section>` : ''}
    ${tab === 'banco' ? html`<section class="card"><div class="pw-cab"><h2 class="card-title">Banco de candidatos</h2>
        <label class="fselect"><span class="sr-only">Área de interés</span><select id="pw-area"><option value="">Todas las áreas</option>${AREAS.map((a) => html`<option ${a === areaBanco ? raw('selected') : ''}>${a}</option>`)}</select></label>${selProv()}</div>${tabla(banco, { banco: true })}</section>` : ''}
    ${tab === 'busquedas' ? tablaBusquedas() : ''}
    ${tab === 'revisadas' ? html`<section class="card">${tablaRevisadas(revisadas)}</section>` : ''}`);
}

function bind(el) {
  el.addEventListener('change', (e) => {
    if (e.target.id === 'pw-area') { areaBanco = e.target.value; dibujar(el); }
    if (e.target.id === 'pw-prov') { provincia = e.target.value; dibujar(el); }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pact]');
    if (b) {
      e.stopPropagation();
      const p = datos?.post.find((x) => x.id === b.dataset.id);
      if (b.dataset.pact === 'excel') descargar().catch((err) => toast('No se pudo armar el Excel: ' + err.message, 'error'));
      if (b.dataset.pact === 'copiar') { await navigator.clipboard?.writeText(link()).catch(() => {}); toast('Link copiado', 'ok'); }
      if (b.dataset.pact === 'cv' && p) verCv(p);
      if (b.dataset.pact === 'candidato' && p) pasarACandidato(el, p);
      if (b.dataset.pact === 'nueva-busq') editarBusqueda(el, null);
      return;
    }
    const tr = e.target.closest('tr[data-post]');
    if (tr) return detalle(el, datos.post.find((x) => x.id === tr.dataset.post));
    const tb = e.target.closest('tr[data-busq]');
    if (tb) editarBusqueda(el, datos.busq.find((x) => x.id === tb.dataset.busq));
  });
}

async function verCv(p) {
  const { data, error } = await sb.storage.from('postulaciones').createSignedUrl(p.cv_path, 120);
  if (error) return toast(error.message, 'error');
  window.open(data.signedUrl, '_blank', 'noopener');
}

async function actualizar(el, p, cambios, msg, deshacer = true) {
  const antes = Object.fromEntries(Object.keys(cambios).map((k) => [k, p[k]]));
  const { error } = await sb.from('postulaciones').update({ ...cambios, revisada: new Date().toISOString() }).eq('id', p.id);
  if (error) return toast(error.message, 'error');
  Object.assign(p, cambios);
  closeDrawer();
  dibujar(el);
  refrescarResumen();
  if (deshacer) toastDeshacer(msg, async () => { await sb.from('postulaciones').update(antes).eq('id', p.id); Object.assign(p, antes); dibujar(el); refrescarResumen(); });
  else toast(msg, 'ok');
}
async function refrescarResumen() {
  const { data } = await sb.rpc('resumen_postulaciones');
  if (data) set({ resumenPost: data });
}

// Familiar o conocido en EFiS: quién es (cruce con la nómina activa) y la autorización que requiere
function vinculoBox(p) {
  const hay = enNomina(p.vinculo_nombre, state.nomina);
  return html`<div class="pw-coinc pw-coinc--media"><b>Familiar o conocido en EFiS · requiere autorización corporativa</b>
    <span>${vinculoTexto(p)}</span>
    ${hay.length ? html`<ul>${hay.slice(0, 3).map((n) => html`<li>En nómina: ${n.nombre} · ${[n.puesto || n.funcion, n.sector, n.yacimiento].filter(Boolean).join(' · ')}</li>`)}</ul>`
      : html`<small class="pw-sub">No figura en la nómina activa con ese nombre.</small>`}</div>`;
}

function detalle(el, p) {
  if (!p) return;
  const b = busqDe(p);
  const c = coincidencia(p, b);
  const fila = (k, v) => (v ? html`<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
  const abierta = ['nueva', 'banco'].includes(p.estado);
  const root = openDrawer(html`
    <div class="pw-det">
      ${b ? html`<div class="pw-coinc pw-coinc--${c.nivel}"><b>Coincidencia ${NIVEL_TXT[c.nivel].toLowerCase()}</b>
        ${c.faltas.length ? html`<ul>${c.faltas.map((f) => html`<li>${f}</li>`)}</ul>` : html`<span>Cumple los requisitos de la búsqueda</span>`}</div>` : ''}
      ${p.vinculo_interno ? vinculoBox(p) : ''}
      <div class="pw-etqs">${etiquetas(p)}</div>
      <dl class="pw-kv">
        ${fila('N.º', p.nro)}${fila('DNI', p.dni)}${fila('Celular', p.telefono)}${fila('Mail', p.mail)}${fila('Nacimiento', p.nacimiento ? p.nacimiento.split('-').reverse().join('/') : '')}
        ${fila('Localidad', p.localidad)}${fila('Residencia', residenciaTexto(p))}${fila('Estudios', estudiosLabel(p.estudios))}
        ${fila('Experiencia en oil & gas', experienciaLabel(p.experiencia))}${fila('Última empresa', p.ultima_empresa)}${fila('Licencia', licenciaLabel(p.licencia))}
        ${fila('Diagramas', (p.diagramas || []).map(diagramaWebLabel).join(' · '))}
        ${fila('Recibida', fecha(p.creada))}${p.actualizada !== p.creada ? fila('Actualizada', fecha(p.actualizada)) : ''}
      </dl>
      ${abierta ? html`<form class="pw-mover" id="pw-mover"><label class="field"><span>Mover a</span><select name="destino">
          <option value="">Elegí…</option>
          <optgroup label="Búsquedas publicadas">${datos.busq.filter((x) => x.publicada && x.id !== p.busqueda_id).map((x) => html`<option value="b:${x.id}">${x.puesto} · ${nombreYac(x.yacimiento)}</option>`)}</optgroup>
          <optgroup label="Banco de candidatos">${AREAS.filter((a) => a !== p.area_interes).map((a) => html`<option value="a:${a}">${a}</option>`)}</optgroup>
        </select></label><button class="btn btn--sm" type="submit">Mover</button></form>` : ''}
      <div class="form-actions">
        ${p.cv_path ? html`<button type="button" class="btn btn--ghost" data-dact="cv">Ver CV</button>` : ''}
        <span class="spacer"></span>
        ${abierta ? html`<button type="button" class="btn btn--danger-ghost" data-dact="descartar">Descartar</button>
          <button type="button" class="btn btn--primary" data-dact="candidato">Pasar a candidato</button>` : ''}
        ${p.estado === 'candidato' && p.candidate_id ? html`<button type="button" class="btn btn--primary" data-dact="abrir">Ver ficha</button>` : ''}
      </div>
    </div>`, { title: p.nombre, sub: b ? `${b.puesto} · ${nombreYac(b.yacimiento)}` : `Banco · ${p.area_interes || ''}` });
  root.querySelector('[data-dact="cv"]')?.addEventListener('click', () => verCv(p));
  root.querySelector('[data-dact="descartar"]')?.addEventListener('click', () => actualizar(el, p, { estado: 'descartada' }, `${p.nombre}: descartada`));
  root.querySelector('[data-dact="candidato"]')?.addEventListener('click', () => pasarACandidato(el, p));
  root.querySelector('[data-dact="abrir"]')?.addEventListener('click', async () => { closeDrawer(); (await import('./candidatos.js')).openCandidate(p.candidate_id); });
  root.querySelector('#pw-mover')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = e.target.destino.value;
    if (!d) return;
    if (d.startsWith('b:')) actualizar(el, p, { busqueda_id: d.slice(2), area_interes: null, estado: 'nueva' }, `${p.nombre}: movida de búsqueda`);
    else actualizar(el, p, { busqueda_id: null, area_interes: d.slice(2), estado: 'banco' }, `${p.nombre}: pasó al banco`);
  });
}

// Crea (o completa) el candidato con los datos de la postulación y copia el CV.
// Si ya existe alguien con ese DNI, solo se completan los campos vacíos (no se pisa nada).
async function pasarACandidato(el, p) {
  const b = busqDe(p);
  const existente = state.candidates.find((c) => dniLimpio(c.dni) === p.dni);
  if (existente && !(await confirmDialog(`${existente.nombre} ya está cargado como candidato. ¿Completar sus datos vacíos con esta postulación?`, { ok: 'Completar' }))) return;
  const resumen = [`Postulación web ${p.nro}`, b ? `${b.puesto} · ${nombreYac(b.yacimiento)}` : `Banco · ${p.area_interes}`,
    `Experiencia: ${experienciaLabel(p.experiencia)}`, `Licencia: ${licenciaLabel(p.licencia)}`, `Residencia: ${residenciaTexto(p)}`,
    `Estudios: ${estudiosLabel(p.estudios)}`, p.ultima_empresa ? `Última empresa: ${p.ultima_empresa}` : '',
    p.vinculo_interno ? `Familiar o conocido en EFiS: ${vinculoTexto(p)}` : ''].filter(Boolean).join(' · ');
  const datosCand = {
    nombre: p.nombre, dni: p.dni, telefono: p.telefono, mail: p.mail, localidad: p.provincia && p.provincia !== 'Neuquén' ? `${p.localidad} (${p.provincia})` : p.localidad, fecha_nacimiento: p.nacimiento,
    area: b?.yacimiento || null, servicio: b?.area || (p.area_interes || '').split(' · ')[0] || null, posicion: b?.puesto || null,
    subsector: b?.especialidad || (p.area_interes || '').split(' · ')[1] || null,
    vinculo_interno: vinculoTexto(p) || null,
  };
  let candId;
  if (existente) {
    candId = existente.id;
    const vacios = Object.fromEntries(Object.entries(datosCand).filter(([k, v]) => v && !existente[k]));
    vacios.comentarios = [existente.comentarios, resumen].filter(Boolean).join('\n');
    const { error } = await sb.from('candidates').update(vacios).eq('id', candId);
    if (error) return toast(error.message, 'error');
  } else {
    const { data, error } = await sb.from('candidates').insert({
      ...datosCand, stage: 'cv_recibido', cv_recibido: String(p.creada).slice(0, 10), comentarios: resumen,
      motivos_baja: [], cancelado: false, entrevista_ok: false, listo_ingreso: false,
    }).select('id').single();
    if (error) return toast(error.message, 'error');
    candId = data.id;
  }
  // CV: se copia a la carpeta de CV de candidatos (si el candidato todavía no tiene uno)
  if (p.cv_path && !(existente?.cv_path)) {
    const dl = await sb.storage.from('postulaciones').download(p.cv_path);
    if (!dl.error) {
      const path = `${candId}/${Date.now()}.pdf`;
      const up = await sb.storage.from('cvs').upload(path, dl.data, { contentType: 'application/pdf', upsert: false });
      if (!up.error) await sb.from('candidates').update({ cv_path: path }).eq('id', candId);
    }
  }
  await actualizar(el, p, { estado: 'candidato', candidate_id: candId }, existente ? `${p.nombre}: datos completados` : `${p.nombre} pasó a candidato`, false);
  await loadAll({ silent: true });
  (await import('./candidatos.js')).openCandidate(candId);
}

function editarBusqueda(el, b) {
  const puestos = [...new Set(state.positions.filter((x) => x.stage !== 'ingresado' && x.puesto).map((x) => x.puesto))].sort();
  const sel = (name, lista, val) => html`<select name="${name}" id="f-${name}">${lista.map(([v, t]) => html`<option value="${v}" ${v === (val ?? '') ? raw('selected') : ''}>${t}</option>`)}</select>`;
  const root = openDrawer(html`<form id="busq-form" class="form-grid">
    <label class="field field--wide"><span>Puesto *</span><input name="puesto" required list="pw-puestos" value="${b?.puesto || ''}" autocomplete="off">
      <datalist id="pw-puestos">${puestos.map((x) => html`<option value="${x}">`)}</datalist></label>
    <label class="field"><span>Yacimiento</span>${sel('yacimiento', [['', '—'], ...YACIMIENTOS.map((y) => [y.codigo, y.nombre])], b?.yacimiento)}</label>
    <label class="field"><span>Diagrama</span>${sel('diagrama', [['', '—'], ...DIAG_SILLA], b?.diagrama)}</label>
    <label class="field"><span>Área *</span>${sel('area', AREAS.map((a) => [a, a]), b?.area || AREAS[0])}</label>
    <label class="field"><span>Especialidad</span>${sel('especialidad', [['', '—'], ...ESPECIALIDADES.map((a) => [a, a])], b?.especialidad)}</label>
    <label class="field"><span>Experiencia mínima</span>${sel('exp_min', EXPERIENCIA.map(([v, t]) => [v, v === 'sin' ? 'No se pide' : t]), b?.exp_min || 'sin')}</label>
    <label class="field"><span>Licencia de conducir</span>${sel('licencia', LICENCIA.map(([v, t]) => [v, v === 'no' ? 'No se pide' : t]), b?.licencia || 'no')}</label>
    <label class="check field--wide"><input type="checkbox" name="publicada" ${b ? (b.publicada ? raw('checked') : '') : raw('checked')}> <span>Publicada en el formulario</span></label>
    <div class="form-actions field--wide">${b ? html`<button type="button" class="btn btn--danger-ghost" data-bact="borrar">Eliminar</button>` : ''}<span class="spacer"></span>
      <button class="btn btn--primary" type="submit">${b ? 'Guardar' : 'Crear búsqueda'}</button></div>
  </form>`, { title: b ? 'Editar búsqueda' : 'Nueva búsqueda' });
  root.querySelector('#busq-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    const fila = { puesto: f.puesto, yacimiento: f.yacimiento, diagrama: f.diagrama, area: f.area, especialidad: f.especialidad, exp_min: f.exp_min, licencia: f.licencia, publicada: !!f.publicada, updated_at: new Date().toISOString() };
    const r = b ? await sb.from('busquedas').update(fila).eq('id', b.id).select().single() : await sb.from('busquedas').insert(fila).select().single();
    if (r.error) return toast(r.error.message, 'error');
    if (b) Object.assign(b, r.data); else datos.busq.unshift(r.data);
    closeDrawer(); dibujar(el);
    toast(b ? 'Búsqueda guardada' : `Búsqueda creada${fila.publicada ? ' y publicada' : ''}`, 'ok');
  });
  root.querySelector('[data-bact="borrar"]')?.addEventListener('click', async () => {
    if (!(await confirmDialog('¿Eliminar la búsqueda? Las postulaciones recibidas se conservan sin búsqueda asignada.', { ok: 'Eliminar', danger: true }))) return;
    const { error } = await sb.from('busquedas').delete().eq('id', b.id);
    if (error) return toast(error.message, 'error');
    datos.busq = datos.busq.filter((x) => x.id !== b.id);
    datos.post.forEach((p) => { if (p.busqueda_id === b.id) p.busqueda_id = null; });
    closeDrawer(); dibujar(el); toast('Búsqueda eliminada', 'ok');
  });
}
