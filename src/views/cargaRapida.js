// Candidatos › Carga rápida de CVs: se sueltan varios CV (PDF o Word), el navegador lee
// nombre, DNI, teléfono, mail y localidad, se revisa en una tabla y se guardan todos juntos,
// sentados en las sillas libres de la búsqueda o en stock. Reglas en src/lib/cargaRapida.js.
import './cargaRapida.css';
import { html, raw } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { todayISO, fmtInt } from '../lib/format.js';
import { leerDatosCV, LOCALIDADES } from '../lib/cvLectura.js';
import { estados, sillasLibres, destinos, resumen, completarVacios, fichaNueva, ESTADOS, ACEPTA, MAX_MB } from '../lib/cargaRapida.js';
import { mensajeError } from '../lib/errores.js';
import { yaCargado } from '../lib/entrevistasPersona.js';
import { pickField, field, formData, toast, confirmDialog, opcionesDe } from '../components/ui.js';
import { leerArchivo } from '../components/leerArchivo.js';

const S = {
  filas: [], modo: 'busqueda', sentar: true, guardando: null, resultado: null,
  comun: { procedencia: '', area: '', servicio: '', posicion: '', cv_recibido: todayISO() },
};
let sec = 0;
let raiz = null;

const existe = (dni) => yaCargado(dni).fichas[0] || null;
const CAMPOS = [['nombre', 'Nombre y apellido'], ['dni', 'DNI'], ['telefono', 'Teléfono'], ['mail', 'Mail'], ['localidad', 'Localidad']];

function calcular() {
  const ests = estados(S.filas, existe);
  const sillas = S.modo === 'busqueda' ? sillasLibres(state.positions, S.comun) : [];
  const ds = destinos(S.filas, ests, sillas, { sentar: S.modo === 'busqueda' && S.sentar });
  return { ests, sillas, ds, r: resumen(S.filas, ests, ds) };
}

const plural = (n, uno, varios) => `${fmtInt(n)} ${n === 1 ? uno : varios}`;
function lineaEstado(r) {
  return [plural(r.archivos, 'archivo', 'archivos'), r.listos && `${r.listos} ${r.listos === 1 ? 'listo' : 'listos'}`,
    r.revisar && `${r.revisar} para revisar`, r.sinTexto && `${r.sinTexto} sin texto`,
    r.existe && `${r.existe} ya ${r.existe === 1 ? 'cargado' : 'cargados'}`, r.repetidos && `${r.repetidos} ${r.repetidos === 1 ? 'repetido' : 'repetidos'}`]
    .filter(Boolean).join(' · ');
}
function lineaPie(r) {
  return [r.nuevas && plural(r.nuevas, 'ficha nueva', 'fichas nuevas'), r.completa && `${r.completa} ${r.completa === 1 ? 'completa una ficha existente' : 'completan fichas existentes'}`,
    r.sillas && `${r.sillas} ${r.sillas === 1 ? 'sentado' : 'sentados'} en silla`, r.stock && `${r.stock} en stock`].filter(Boolean).join(' · ') || 'Nada para guardar';
}

const chip = (e) => (e === 'quitada' ? '' : html`<span class="cr-est cr-est--${e}">${ESTADOS[e]}</span>`);
const destino = (d) => html`<span class="cr-dest cr-dest--${d.tipo}" title="${d.silla ? `${d.silla.puesto} · ${d.silla.sector || ''}${d.silla.pos_sap ? ` · POS ${d.silla.pos_sap}` : ''}` : ''}">${d.txt}</span>`;

function filaHtml(f, e, d) {
  const marca = (k) => (k === 'nombre' && e === 'revisar') || (k === 'dni' && (e === 'sin_dni' || e === 'repetido')) ? 'is-revisar' : '';
  return html`<tr data-key="${f.key}" class="${e === 'repetido' ? 'is-apagada' : ''}">
    <td><button type="button" class="cr-arch" data-ver="${f.key}" title="Ver ${f.file.name}"><span class="cr-tipo cr-tipo--${f.tipo}">${f.tipo}</span><span class="cr-nom">${f.file.name}</span></button></td>
    ${f.leyendo ? html`<td colspan="${CAMPOS.length}" class="cr-leyendo">Leyendo…</td>` : CAMPOS.map(([k, l]) => html`<td><input id="cr-${f.key}-${k}" class="cr-in ${marca(k)}" data-campo="${k}" value="${f[k] || ''}" aria-label="${l}" autocomplete="off" ${raw(k === 'dni' ? 'inputmode="numeric"' : k === 'mail' ? 'type="email"' : '')}></td>`)}
    <td data-est="${f.key}">${f.leyendo ? '' : chip(e)}</td>
    <td data-dest="${f.key}">${f.leyendo ? '' : destino(d)}</td>
    <td class="cr-acc"><button type="button" class="btn btn--sm btn--ghost" data-quitar="${f.key}" aria-label="Quitar ${f.file.name}">Quitar</button></td>
  </tr>`;
}

function vistaResultado(el) {
  const r = S.resultado;
  el.innerHTML = String(html`<nav class="cr-migas"><a href="#/candidatos">Candidatos</a> / Carga rápida de CVs</nav>
  <section class="card cr-fin">
    <h1 class="cr-fin-tit">Carga terminada</h1>
    <ul class="cr-fin-lista">
      ${r.nuevas ? html`<li><b>${r.nuevas}</b> ${r.nuevas === 1 ? 'ficha nueva' : 'fichas nuevas'} en CV recibido</li>` : ''}
      ${r.sentados ? html`<li><b>${r.sentados}</b> ${r.sentados === 1 ? 'sentado' : 'sentados'} en silla</li>` : ''}
      ${r.completadas ? html`<li><b>${r.completadas}</b> ${r.completadas === 1 ? 'ficha existente completada' : 'fichas existentes completadas'}</li>` : ''}
      ${r.sinCv ? html`<li><b>${r.sinCv}</b> sin CV adjunto (no se pudo subir el archivo)</li>` : ''}
    </ul>
    ${r.errores.length ? html`<div class="cr-errores"><h2>No se guardaron</h2><ul>${r.errores.map((x) => html`<li><b>${x.nombre}</b> · ${x.msg}</li>`)}</ul></div>` : ''}
    <div class="cr-fin-acc"><a class="btn btn--ghost" href="#/candidatos">Ir a Candidatos</a><button type="button" class="btn btn--primary" data-otra>Cargar otra tanda</button></div>
  </section>`);
  el.querySelector('[data-otra]').addEventListener('click', () => { S.resultado = null; render(el); });
}

export function render(el) {
  raiz = el;
  if (!state.isStaff) { el.innerHTML = String(html`<p class="vacio">Disponible solo para Recursos Humanos.</p>`); return; }
  if (S.resultado) return vistaResultado(el);
  const { ests, sillas, ds, r } = calcular();
  const c = S.comun;
  const visibles = S.filas.filter((f) => !f.quitada);
  const g = S.guardando;

  el.innerHTML = String(html`<nav class="cr-migas"><a href="#/candidatos">Candidatos</a> / Carga rápida de CVs</nav>
  <section class="m-head"><div><h1>Carga rápida de CVs</h1><p id="cr-resumen">${visibles.length ? lineaEstado(r) : 'PDF o Word, varios a la vez'}</p></div>
    <div class="m-acciones"><label class="btn btn--ghost cr-sumar">Sumar archivos<input type="file" id="cr-archivos" multiple accept="${ACEPTA}" hidden></label></div></section>

  <form id="cr-comun" class="card cr-comun" novalidate>
    <div class="seg" role="radiogroup" aria-label="Destino de la tanda">
      <label class="seg-opt ${S.modo === 'busqueda' ? 'is-on' : ''}"><input type="radio" name="cr-modo" value="busqueda" ${S.modo === 'busqueda' ? html`checked` : ''}> Para una búsqueda</label>
      <label class="seg-opt ${S.modo === 'stock' ? 'is-on' : ''}"><input type="radio" name="cr-modo" value="stock" ${S.modo === 'stock' ? html`checked` : ''}> Stock · bolsa de trabajo</label>
    </div>
    <div class="cr-campos">
      ${pickField('Origen', 'procedencia', c.procedencia, [state.candidates.map((x) => x.procedencia), 'Línea', 'Sindicato', 'Postulación', 'Consultora'], { required: true })}
      ${pickField('Área', 'area', c.area, [state.candidates.map((x) => x.area), state.positions.map((x) => x.yacimiento)])}
      ${pickField('Servicio / Sector', 'servicio', c.servicio, state.candidates.map((x) => x.servicio))}
      ${pickField('Posición', 'posicion', c.posicion, [state.candidates.map((x) => x.posicion), state.positions.map((x) => x.puesto)])}
      ${field('CV recibido', 'cv_recibido', c.cv_recibido, { type: 'date' })}
    </div>
    ${S.modo === 'busqueda' ? html`<label class="cr-sentar"><input type="checkbox" id="cr-sentar" ${S.sentar ? html`checked` : ''} ${sillas.length ? '' : html`disabled`}>
      ${sillas.length ? `Sentar en ${sillas.length === 1 ? 'la silla libre' : `las ${sillas.length} sillas libres`}` : 'Sin sillas libres para esta búsqueda'}</label>` : ''}
  </form>

  ${visibles.length ? html`<section class="card cr-tabla-card">
    <div class="table-wrap"><table class="tbl tbl--compact cr-tabla" data-no-ordenar>
      <thead><tr><th>Archivo</th>${CAMPOS.map(([, l]) => html`<th>${l}</th>`)}<th>Estado</th><th>Destino</th><th></th></tr></thead>
      <tbody>${S.filas.map((f, k) => (f.quitada ? '' : filaHtml(f, ests[k], ds[k])))}</tbody>
    </table></div>
  </section>
  <div class="cr-pie">
    <span id="cr-pie">${g ? `Guardando ${g.hecho} de ${g.total}…` : lineaPie(r)}</span>
    <span class="spacer"></span>
    <button type="button" class="btn btn--ghost" data-cancelar ${g ? html`disabled` : ''}>Cancelar</button>
    <button type="submit" form="cr-comun" class="btn btn--primary" id="cr-guardar" ${g || !r.guardar ? html`disabled` : ''}>${g ? 'Guardando…' : `Guardar ${plural(r.guardar, 'candidato', 'candidatos')}`}</button>
  </div>` : html`<label class="cr-soltar" id="cr-soltar"><input type="file" multiple accept="${ACEPTA}" hidden data-archivos>
    <b>Soltá acá los CV</b><span>o tocá para elegirlos · PDF y Word, hasta ${MAX_MB} MB cada uno</span></label>`}`);

  enlazar(el);
}

// Solo repinta estados, destinos y totales (no pierde el foco mientras se escribe).
function refrescar() {
  if (!raiz?.isConnected) return;
  const { ests, ds, r } = calcular();
  S.filas.forEach((f, k) => {
    if (f.quitada || f.leyendo) return;
    const e = raiz.querySelector(`[data-est="${f.key}"]`); if (e) e.innerHTML = String(chip(ests[k]));
    const d = raiz.querySelector(`[data-dest="${f.key}"]`); if (d) d.innerHTML = String(destino(ds[k]));
    for (const [campo] of CAMPOS) {
      const i = raiz.querySelector(`#cr-${f.key}-${campo}`);
      i?.classList.toggle('is-revisar', (campo === 'nombre' && ests[k] === 'revisar') || (campo === 'dni' && ['sin_dni', 'repetido'].includes(ests[k])));
    }
    raiz.querySelector(`tr[data-key="${f.key}"]`)?.classList.toggle('is-apagada', ests[k] === 'repetido');
  });
  const res = raiz.querySelector('#cr-resumen'); if (res) res.textContent = lineaEstado(r);
  const pie = raiz.querySelector('#cr-pie'); if (pie && !S.guardando) pie.textContent = lineaPie(r);
  const btn = raiz.querySelector('#cr-guardar');
  if (btn && !S.guardando) { btn.disabled = !r.guardar; btn.textContent = `Guardar ${plural(r.guardar, 'candidato', 'candidatos')}`; }
}

function enlazar(el) {
  const form = el.querySelector('#cr-comun');
  form.addEventListener('change', (e) => {
    if (e.target.name === 'cr-modo') { S.modo = e.target.value; return render(el); }
    if (e.target.id === 'cr-sentar') { S.sentar = e.target.checked; return refrescar(); }
    if (e.target.value === '__otro__') return;
    Object.assign(S.comun, formData(form));
    render(el);
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!form.reportValidity()) return; Object.assign(S.comun, formData(form)); guardar(el); });

  el.querySelectorAll('input[type=file]').forEach((i) => i.addEventListener('change', () => { sumar([...i.files]); i.value = ''; }));
  const zona = el.querySelector('#cr-soltar');
  const cuerpo = el;
  cuerpo.ondragover = (e) => { e.preventDefault(); zona?.classList.add('is-sobre'); };
  cuerpo.ondragleave = (e) => { if (!cuerpo.contains(e.relatedTarget)) zona?.classList.remove('is-sobre'); };
  cuerpo.ondrop = (e) => { e.preventDefault(); zona?.classList.remove('is-sobre'); sumar([...(e.dataTransfer?.files || [])]); };

  el.querySelector('tbody')?.addEventListener('input', (e) => {
    const campo = e.target.dataset.campo;
    const f = S.filas.find((x) => x.key === e.target.closest('tr').dataset.key);
    if (!campo || !f) return;
    f[campo] = e.target.value;
    if (campo === 'nombre') f.editadoNombre = true;
    refrescar();
  });
  el.querySelector('tbody')?.addEventListener('click', (e) => {
    const ver = e.target.closest('[data-ver]');
    if (ver) { const f = S.filas.find((x) => x.key === ver.dataset.ver); const u = URL.createObjectURL(f.file); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); return; }
    const q = e.target.closest('[data-quitar]');
    if (q) { S.filas.find((x) => x.key === q.dataset.quitar).quitada = true; render(el); }
  });
  el.querySelector('[data-cancelar]')?.addEventListener('click', async () => {
    if (S.filas.some((f) => !f.quitada) && !(await confirmDialog('¿Descartar los archivos cargados? No se guarda nada.', { ok: 'Descartar', danger: true }))) return;
    S.filas = []; render(el);
  });
}

async function sumar(files) {
  const yaEstan = new Set(S.filas.filter((f) => !f.quitada).map((f) => `${f.file.name}|${f.file.size}`));
  const grandes = files.filter((f) => f.size > MAX_MB * 1024 * 1024);
  if (grandes.length) toast(`${grandes.map((f) => f.name).join(', ')}: supera${grandes.length > 1 ? 'n' : ''} ${MAX_MB} MB`, 'error', 6000);
  const nuevos = files.filter((f) => f.size <= MAX_MB * 1024 * 1024 && !yaEstan.has(`${f.name}|${f.size}`))
    .map((file) => ({ key: `f${++sec}`, file, tipo: /\.pdf$/i.test(file.name) ? 'PDF' : /\.docx?$/i.test(file.name) ? 'DOC' : 'IMG', leyendo: true }));
  if (!nuevos.length) return;
  S.filas.push(...nuevos);
  if (raiz?.isConnected) render(raiz);
  const localidades = opcionesDe(LOCALIDADES, state.candidates.map((c) => c.localidad));
  for (const f of nuevos) {
    const { texto, tipo } = await leerArchivo(f.file);
    Object.assign(f, leerDatosCV(texto, f.file.name, { localidades }), { tipo, leyendo: false });
    if (raiz?.isConnected) { const foco = document.activeElement; const id = foco?.id; const sel = [foco?.selectionStart, foco?.selectionEnd]; render(raiz); if (id) { const n = document.getElementById(id); n?.focus(); try { n?.setSelectionRange(...sel); } catch { /* sin cursor */ } } }
  }
}

async function subirCv(id, file) {
  const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${id}/${Date.now()}.${ext}`;
  const up = await sb.storage.from('cvs').upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (up.error) return null;
  return path;
}

async function guardar(el) {
  if (S.guardando) return;
  const { ests, ds } = calcular();
  const trabajo = S.filas.map((f, k) => ({ f, d: ds[k], e: ests[k] })).filter(({ d }) => d.tipo !== 'no');
  if (!trabajo.length) return;
  const hoy = todayISO();
  const res = { nuevas: 0, sentados: 0, completadas: 0, sinCv: 0, errores: [] };
  S.guardando = { hecho: 0, total: trabajo.length };
  render(el);
  for (const { f, d } of trabajo) {
    const nombre = String(f.nombre || f.file.name).trim();
    try {
      if (d.tipo === 'existe') {
        const fichas = yaCargado(f.dni).fichas;
        for (const ref of fichas) {
          const cambios = completarVacios(ref, f);
          if (Object.keys(cambios).length) { const { error } = await sb.from('candidates').update(cambios).eq('id', ref.id); if (error) throw error; }
        }
        const sinCv = fichas.filter((x) => !x.cv_path);
        if (sinCv.length) {
          const path = await subirCv(sinCv[0].id, f.file);
          if (path) await sb.from('candidates').update({ cv_path: path }).in('id', sinCv.map((x) => x.id)); else res.sinCv++;
        }
        res.completadas++;
      } else {
        const { data, error } = await sb.from('candidates').insert(fichaNueva(f, S.comun, hoy)).select('id').single();
        if (error) throw error;
        res.nuevas++;
        const path = await subirCv(data.id, f.file);
        if (path) await sb.from('candidates').update({ cv_path: path }).eq('id', data.id); else res.sinCv++;
        if (d.tipo === 'silla') {
          const { error: e2 } = await sb.rpc('assign_candidate', { p_candidate: data.id, p_position: d.silla.id, p_force: false });
          if (e2) res.errores.push({ nombre, msg: 'quedó en stock: la silla se ocupó mientras se guardaba' }); else res.sentados++;
        }
      }
    } catch (err) {
      res.errores.push({ nombre, msg: mensajeError(err.message || String(err)) });
    }
    S.guardando.hecho++;
    const pie = el.querySelector('#cr-pie'); if (pie) pie.textContent = `Guardando ${S.guardando.hecho} de ${S.guardando.total}…`;
  }
  S.guardando = null;
  S.filas = [];
  S.resultado = res;
  await loadAll({ silent: true });
  if (raiz?.isConnected) render(raiz);
}
