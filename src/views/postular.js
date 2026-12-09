// Formulario público de postulación (#/postular). No requiere sesión.
// Lee solo las búsquedas publicadas y graba con postular() (la base valida todo de nuevo).
import './postular.css';
import { html, raw } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import {
  AREAS, ESPECIALIDADES, RESIDENCIA_NQN, PROVINCIAS, esNeuquen, VINCULOS, ESTUDIOS, EXPERIENCIA, LICENCIA, DIAGRAMAS_WEB,
  validarPostulacion, estudiosDescarta, requisitosTexto, diagramaWeb, diagramaWebLabel,
} from '../lib/postulacion.js';
import { YACIMIENTOS } from '../data/yacimientos.js';

const MAX_CV = 2 * 1024 * 1024;
const ERRORES = {
  ESTUDIOS: 'Para nuestras búsquedas es requisito tener el secundario completo.',
  DATOS: 'Revisá los datos: hay alguno incompleto o con formato inválido.',
  MAX_ACTIVAS: 'Ya tenés 2 postulaciones activas con este DNI. Cuando RRHH las revise vas a poder postularte a otra búsqueda.',
  LIMITE: 'Recibimos muchas postulaciones en este momento. Probá de nuevo en un rato.',
  BUSQUEDA: 'Esa búsqueda ya no está disponible. Elegí otra.',
};
// Quien no cumple el secundario queda cortado en este dispositivo por 90 días
const CORTE = 'reclutapp.pw.corte';
const CORTE_DIAS = 90;
function cortado() {
  try { const t = +localStorage.getItem(CORTE) || 0; return t && Date.now() - t < CORTE_DIAS * 864e5; } catch { return false; }
}
function cortar() { try { localStorage.setItem(CORTE, String(Date.now())); } catch { /* sin almacenamiento: igual se corta en esta visita */ } }
const nombreYac = (c) => YACIMIENTOS.find((y) => y.codigo === c)?.nombre || c || '';

let F = {};
let paso = 1;
let busquedas = null;
let errores = {};
let enviando = false;
let resultado = null;
let archivo = null;

export function render(el) {
  if (!el._init) {
    el._init = true;
    F = { diagramas: [] }; paso = cortado() ? 'corte' : 1; errores = {}; resultado = null; archivo = null;
    el.addEventListener('click', (e) => clic(el, e));
    el.addEventListener('input', (e) => leer(e.target));
    el.addEventListener('change', (e) => cambio(el, e));
    sb.rpc('busquedas_publicadas').then(({ data, error }) => { busquedas = error ? [] : data || []; dibujar(el); });
  }
  dibujar(el);
}

function leer(t) {
  if (!t.name) return;
  if (t.type === 'checkbox' && t.name === 'diagramas') {
    F.diagramas = [...t.closest('form, .pw').querySelectorAll('input[name="diagramas"]:checked')].map((i) => i.value);
  } else if (t.type === 'checkbox') F[t.name] = t.checked;
  else if (t.type === 'radio') { if (t.checked) F[t.name] = t.value; }
  else if (t.type !== 'file') F[t.name] = t.value;
}

function cambio(el, e) {
  const t = e.target;
  leer(t);
  if (t.type === 'file') {
    const f = t.files?.[0] || null;
    errores.cv = '';
    if (f && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { errores.cv = 'El CV tiene que ser un PDF'; archivo = null; }
    else if (f && f.size > MAX_CV) { errores.cv = 'El archivo supera 2 MB. Achicalo o exportalo de nuevo en PDF.'; archivo = null; }
    else archivo = f;
    dibujar(el);
    return;
  }
  if (t.name === 'provincia' && !esNeuquen(t.value)) F.residencia = '';
  if (['busqueda_id', 'area_interes', 'estudios', 'provincia', 'residencia', 'vinculo', 'vinculo_relacion', 'experiencia', 'licencia', 'diagramas', 'acepta', 'especialidad'].includes(t.name)) {
    if (t.name === 'busqueda_id') { F.area_interes = ''; F.especialidad = ''; }
    if (t.name === 'area_interes') F.busqueda_id = '';
    delete errores[t.name === 'busqueda_id' || t.name === 'area_interes' ? 'busqueda' : t.name];
    dibujar(el);
  }
}

async function clic(el, e) {
  const b = e.target.closest('[data-pw]');
  if (!b) return;
  const act = b.dataset.pw;
  if (act === 'banco') { F.busqueda_id = ''; F.banco = true; dibujar(el); }
  if (act === 'ver-busquedas') { F.banco = false; F.area_interes = ''; dibujar(el); }
  if (act === 'seguir') {
    if (estudiosDescarta(F.estudios)) { cortar(); paso = 'corte'; dibujar(el); window.scrollTo(0, 0); return; }
    errores = validarPostulacion(F, 1);
    if (!Object.keys(errores).length) { paso = 2; window.scrollTo(0, 0); }
    dibujar(el);
    if (Object.keys(errores).length) el.querySelector('.pw-err')?.closest('.pw-bloque')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (act === 'volver') { paso = 1; errores = {}; dibujar(el); window.scrollTo(0, 0); }
  if (act === 'quitar-cv') { archivo = null; dibujar(el); }
  if (act === 'enviar') enviar(el);
  if (act === 'otra') { F = { diagramas: [] }; paso = 1; errores = {}; resultado = null; archivo = null; dibujar(el); window.scrollTo(0, 0); }
}

async function enviar(el) {
  if (enviando) return;
  el.querySelectorAll('input, select, textarea').forEach(leer);
  errores = validarPostulacion(F, 2);
  if (Object.keys(errores).length) { dibujar(el); el.querySelector('.pw-err')?.closest('.pw-campo, .pw-bloque')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  enviando = true; dibujar(el);
  const area = F.busqueda_id ? null : [F.area_interes, F.area_interes === 'Mantenimiento' && F.especialidad ? F.especialidad : ''].filter(Boolean).join(' · ');
  const { data, error } = await sb.rpc('postular', { p: {
    busqueda_id: F.busqueda_id || null, area_interes: area, nombre: F.nombre, dni: F.dni, nacimiento: F.nacimiento || '',
    telefono: F.telefono, mail: F.mail || '', localidad: F.localidad, provincia: F.provincia, residencia: esNeuquen(F.provincia) ? F.residencia : 'no_vive', estudios: F.estudios,
    experiencia: F.experiencia, ultima_empresa: F.ultima_empresa || '', licencia: F.licencia, diagramas: F.diagramas || [],
    acepta: !!F.acepta, web: F.web || '',
    vinculo: F.vinculo, vinculo_nombre: F.vinculo === 'si' ? F.vinculo_nombre || '' : '', vinculo_relacion: F.vinculo === 'si' ? F.vinculo_relacion || '' : '',
  } });
  if (error) {
    enviando = false;
    const cod = Object.keys(ERRORES).find((k) => (error.message || '').includes(k));
    errores = { general: cod ? ERRORES[cod] : 'No pudimos enviar la postulación. Revisá tu conexión y probá de nuevo.' };
    if (cod === 'BUSQUEDA') { paso = 1; busquedas = (await sb.rpc('busquedas_publicadas')).data || []; }
    dibujar(el);
    el.querySelector('.pw-general')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  let cvOk = true;
  if (archivo && data?.id && !data.tiene_cv) {
    const up = await sb.storage.from('postulaciones').upload(`${data.id}.pdf`, archivo, { contentType: 'application/pdf', upsert: false });
    cvOk = !up.error && !(await sb.rpc('confirmar_cv_web', { p_id: data.id })).error;
  }
  enviando = false;
  resultado = { ...data, cvOk, conCv: !!archivo };
  paso = 3;
  dibujar(el);
  window.scrollTo(0, 0);
}

// ---------- Dibujo ----------

const elegida = () => (busquedas || []).find((b) => b.id === F.busqueda_id);
const err = (k) => (errores[k] && errores[k] !== 'ESTUDIOS' ? html`<span class="pw-err">${errores[k]}</span>` : '');
const opciones = (name, lista, { cols = 1 } = {}) => html`<div class="pw-ops pw-ops--${cols}" role="radiogroup">${lista.map(([v, t]) => html`
  <label class="pw-op ${F[name] === v ? 'is-on' : ''}"><input type="radio" name="${name}" value="${v}" ${F[name] === v ? raw('checked') : ''}><span>${t}</span></label>`)}</div>`;

function cabecera() {
  const b = elegida();
  return html`<header class="pw-hero">
    <img src="./brand/efis-isologo-negativo.svg" alt="EFiS Energy Field Services" class="pw-logo">
    ${paso === 1 ? html`<small>Vaca Muerta · Neuquén</small><h1>Sumate a nuestro equipo de campo</h1><p>Dejanos tus datos y tu CV. Te contactamos si tu perfil avanza.</p>`
      : html`<small>${b ? 'Postulación' : 'Banco de candidatos'}</small><h1>${b ? b.puesto : F.area_interes}</h1><p>${b ? [nombreYac(b.yacimiento), diagramaWebLabel(diagramaWeb(b.diagrama))].filter(Boolean).join(' · ') : F.especialidad || 'Próximas búsquedas'}</p>`}
    <div class="pw-pasos" aria-hidden="true"><span class="on"></span><span class="${paso >= 2 ? 'on' : ''}"></span></div>
  </header>`;
}

function paso1() {
  const lista = busquedas || [];
  const banco = F.banco || (!lista.length && busquedas);
  return html`
    <section class="pw-bloque">
      <h2><i>1</i> ${banco ? '¿En qué área te gustaría trabajar?' : '¿A qué búsqueda te postulás?'}</h2>
      ${busquedas === null ? html`<p class="pw-cargando">Cargando búsquedas…</p>` : banco ? html`
        ${opciones('area_interes', AREAS.map((a) => [a, a]), { cols: 2 })}
        ${F.area_interes === 'Mantenimiento' ? html`<div class="pw-sub"><span class="pw-lbl">Especialidad</span>${opciones('especialidad', ESPECIALIDADES.map((a) => [a, a]), { cols: 2 })}</div>` : ''}
        ${lista.length ? html`<button type="button" class="pw-link" data-pw="ver-busquedas">Ver búsquedas abiertas</button>` : ''}`
      : html`<div class="pw-busq">${lista.map((b) => { const req = requisitosTexto(b); const on = F.busqueda_id === b.id; return html`
          <label class="pw-bu ${on ? 'is-on' : ''}"><input type="radio" name="busqueda_id" value="${b.id}" ${on ? raw('checked') : ''}>
            <span class="pw-ck" aria-hidden="true">${on ? '✓' : ''}</span>
            <span class="pw-bu-txt"><b>${b.puesto}</b><em>${[diagramaWebLabel(diagramaWeb(b.diagrama)) && `Diagrama ${diagramaWebLabel(diagramaWeb(b.diagrama))}`, ...req].filter(Boolean).join(' · ')}</em></span>
            ${b.yacimiento ? html`<span class="pw-yac">${nombreYac(b.yacimiento)}</span>` : ''}
          </label>`; })}
          <button type="button" class="pw-bu pw-bu--banco" data-pw="banco"><span class="pw-ck" aria-hidden="true">+</span><span class="pw-bu-txt"><b>No encuentro mi búsqueda</b><em>Dejá tu CV para próximas búsquedas</em></span></button>
        </div>`}
      ${err('busqueda')}
    </section>
    <section class="pw-bloque">
      <h2><i>2</i> Sobre vos</h2>
      <div class="pw-campo"><span class="pw-lbl">Máximo nivel de estudios alcanzado <b>*</b></span>${opciones('estudios', ESTUDIOS, { cols: 2 })}${err('estudios')}</div>
      <label class="pw-campo"><span class="pw-lbl">Provincia donde vivís <b>*</b></span>
        <select class="pw-inp ${errores.provincia ? 'is-err' : ''}" name="provincia"><option value="">Elegí la provincia</option>${PROVINCIAS.map((v) => html`<option ${F.provincia === v ? raw('selected') : ''}>${v}</option>`)}</select>${err('provincia')}</label>
      ${esNeuquen(F.provincia) ? html`<div class="pw-campo"><span class="pw-lbl">¿Hace cuánto vivís en Neuquén? <b>*</b></span>${opciones('residencia', RESIDENCIA_NQN)}${err('residencia')}</div>` : ''}
    </section>
    <div class="pw-pie"><button type="button" class="pw-btn" data-pw="seguir">Continuar</button></div>`;
}

function paso2() {
  const inp = (name, label, { req = false, type = 'text', ph = '', mode = '', auto = '' } = {}) => html`
    <label class="pw-campo"><span class="pw-lbl">${label}${req ? raw(' <b>*</b>') : ''}</span>
      <input class="pw-inp ${errores[name] ? 'is-err' : ''}" name="${name}" type="${type}" value="${F[name] || ''}" placeholder="${ph}" ${mode ? raw(`inputmode="${mode}"`) : ''} ${auto ? raw(`autocomplete="${auto}"`) : ''}>${err(name)}</label>`;
  return html`
    <section class="pw-bloque">
      <h2><i>3</i> Tus datos</h2>
      ${inp('nombre', 'Nombre y apellido', { req: true, auto: 'name' })}
      <div class="pw-dos">${inp('dni', 'DNI', { req: true, mode: 'numeric' })}${inp('nacimiento', 'Fecha de nacimiento', { type: 'date' })}</div>
      ${inp('telefono', 'Celular (WhatsApp)', { req: true, type: 'tel', mode: 'tel', ph: '299 512-3456', auto: 'tel' })}
      ${inp('mail', 'Mail', { type: 'email', ph: 'nombre@mail.com', auto: 'email' })}
      ${inp('localidad', 'Localidad', { req: true, auto: 'address-level2' })}
      <div class="pw-campo"><span class="pw-lbl">¿Tenés algún familiar o conocido trabajando en EFiS? <b>*</b></span>${opciones('vinculo', [['no', 'No'], ['si', 'Sí']], { cols: 2 })}${err('vinculo')}</div>
      ${F.vinculo === 'si' ? html`
        ${inp('vinculo_nombre', 'Nombre y apellido de esa persona', { req: true })}
        <div class="pw-campo"><span class="pw-lbl">Relación <b>*</b></span>${opciones('vinculo_relacion', VINCULOS.map((v) => [v, v]), { cols: 2 })}${err('vinculo_relacion')}</div>` : ''}
    </section>
    <section class="pw-bloque">
      <h2><i>4</i> Experiencia</h2>
      <div class="pw-campo"><span class="pw-lbl">Años de experiencia en oil &amp; gas <b>*</b></span>${opciones('experiencia', EXPERIENCIA, { cols: 2 })}${err('experiencia')}</div>
      ${inp('ultima_empresa', 'Última empresa y puesto')}
      <div class="pw-campo"><span class="pw-lbl">Licencia de conducir <b>*</b></span>${opciones('licencia', LICENCIA, { cols: 3 })}${err('licencia')}</div>
      <div class="pw-campo"><span class="pw-lbl">Diagramas que podés hacer</span><div class="pw-ops pw-ops--3">${DIAGRAMAS_WEB.map(([v, t]) => { const on = (F.diagramas || []).includes(v); return html`
        <label class="pw-op ${on ? 'is-on' : ''}"><input type="checkbox" name="diagramas" value="${v}" ${on ? raw('checked') : ''}><span>${t}</span></label>`; })}</div></div>
    </section>
    <section class="pw-bloque">
      <h2><i>5</i> Tu CV</h2>
      ${archivo ? html`<div class="pw-archivo"><span class="pw-pdf">PDF</span><span><b>${archivo.name}</b><em>${Math.max(1, Math.round(archivo.size / 1024))} KB</em></span><button type="button" class="pw-x" data-pw="quitar-cv" aria-label="Quitar archivo">✕</button></div>`
        : html`<label class="pw-drop"><input type="file" name="cv" accept="application/pdf,.pdf"><span class="pw-drop-ic" aria-hidden="true">↑</span><span><b>Subir CV en PDF</b><em>Hasta 2 MB</em></span></label>`}
      ${err('cv')}
    </section>
    <label class="pw-trampa" aria-hidden="true">Web<input name="web" tabindex="-1" autocomplete="off"></label>
    <label class="pw-cons ${errores.acepta ? 'is-err' : ''}"><input type="checkbox" name="acepta" ${F.acepta ? raw('checked') : ''}>
      <span>Acepto que EFiS guarde mis datos para procesos de selección, según la Ley 25.326 de protección de datos personales.</span></label>
    ${err('acepta')}
    ${errores.general ? html`<div class="pw-aviso pw-general" role="alert">${errores.general}</div>` : ''}
    <div class="pw-pie pw-pie--dos"><button type="button" class="pw-btn pw-btn--sec" data-pw="volver">Volver</button>
      <button type="button" class="pw-btn" data-pw="enviar" ${enviando ? raw('disabled') : ''}>${enviando ? 'Enviando…' : 'Enviar postulación'}</button></div>`;
}

function paso3() {
  const b = elegida();
  const r = resultado || {};
  const nombre = String(F.nombre || '').trim().split(/\s+/)[0];
  return html`<section class="pw-fin">
    <div class="pw-sello" aria-hidden="true"><div><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div></div>
    <h1>${r.actualizada ? 'Actualizamos tu postulación' : '¡Recibimos tu postulación'}${nombre && !r.actualizada ? html`, ${nombre}!` : r.actualizada ? '' : '!'}</h1>
    <p>Recursos Humanos la va a revisar. Si tu perfil avanza, te escribimos por WhatsApp.</p>
    <dl class="pw-nro">
      <div><dt>${b ? 'Búsqueda' : 'Área'}</dt><dd>${b ? b.puesto : F.area_interes}</dd></div>
      ${b?.yacimiento ? html`<div><dt>Yacimiento</dt><dd>${nombreYac(b.yacimiento)}</dd></div>` : ''}
      <div><dt>N.º de postulación</dt><dd>${r.nro || ''}</dd></div>
    </dl>
    ${r.conCv && !r.cvOk ? html`<div class="pw-aviso">No pudimos adjuntar tu CV. Tu postulación quedó registrada igual.</div>` : ''}
    <ol class="pw-etapas"><li class="on"><i>✓</i>Postulación recibida</li><li><i>2</i>Revisión de RRHH</li><li><i>3</i>Entrevista</li></ol>
    <button type="button" class="pw-link" data-pw="otra">Hacer otra postulación</button>
  </section>`;
}

function corte() {
  return html`<section class="pw-fin pw-fin--corte">
    <img src="./brand/efis-isologo.svg" alt="EFiS Energy Field Services" class="pw-logo-fin">
    <h1>Gracias por tu interés</h1>
    <p>Para nuestras búsquedas es requisito tener el secundario completo. Cuando lo termines, vas a poder postularte.</p>
  </section>`;
}

function dibujar(el) {
  document.title = 'Postulate · EFiS';
  el.innerHTML = String(html`<div class="pw">${paso === 3 || paso === 'corte' ? '' : cabecera()}<div class="pw-cuerpo">${paso === 'corte' ? corte() : paso === 1 ? paso1() : paso === 2 ? paso2() : paso3()}</div></div>`);
}
