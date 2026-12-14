// Capacitaciones: cursos (programa, nivel y edición) y quiénes los hicieron, cruzados con la Nómina.
// RRHH sube las planillas de asistencia y notas y ve todo; el lector con permiso Dotación ve
// cursos y cursantes sin DNI (la persona se cruza con la Nómina por una clave de la base).
import '../components/historialDotacion.css';
import './capacitaciones.css';
import { html, raw } from '../lib/html.js';
import { state } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { mascot } from '../components/mascot.js';
import { mHead, mKpis } from '../components/moderno.js';
import { toast, confirmDialog, openDrawer, closeDrawer, loadLocal, saveLocal, filterGroup, toggleFilter, animateIn, field } from '../components/ui.js';
import { icono } from '../components/iconos.js';
import { norm, fmtDate } from '../lib/format.js';
import { PROGRAMAS, reglaDe, aplicarRegla, estadoVisible, ESTADO_TXT, personasCapacitadas, resumenCursantes, nombreCurso } from '../lib/capacitaciones.js';

const K = 'reclutapp.capacitaciones.';
const DIMS = ['programa', 'yacimiento', 'estado'];
let cursos = null; let cursantes = null; let cargando = false; let error = null;
const filtros = Object.fromEntries(DIMS.map((d) => [d, new Set(loadLocal(K + 'f.' + d, []))]));
let tab = loadLocal(K + 'tab', 'cursos');
let buscar = ''; let filtrosAbiertos = false;
const abiertos = new Set();
let vista = null;
const redibujar = () => { if (vista?.isConnected) render(vista); };
const guardarFiltros = () => DIMS.forEach((d) => saveLocal(K + 'f.' + d, [...filtros[d]]));
const dig = (v) => String(v || '').replace(/\D/g, '');
const TONO = { aprobado: 'dt-ok', desaprobado: 'dt-falta', 'en curso': 'dt-sobra' };
const pct = (v) => (v == null ? '—' : `${String(v).replace('.', ',')} %`);
const nro = (v) => (v == null ? '—' : String(v).replace('.', ','));
const fechas = (c) => [c.fecha_inicio && fmtDate(c.fecha_inicio), c.fecha_fin && fmtDate(c.fecha_fin)].filter(Boolean).join(' a ');

function cargar(forzar = false) {
  if ((cursos && !forzar) || cargando) return;
  cargando = true;
  const staff = state.isStaff;
  Promise.all([
    sb.from('capacitaciones').select('*').order('fecha_inicio', { ascending: false }),
    sb.from(staff ? 'capacitacion_cursantes' : 'capacitacion_cursantes_dotacion')
      .select(`id, capacitacion_id, nombre, asistencia, nota, estado, ${staff ? 'dni' : 'clave'}`).order('id').limit(10000),
  ]).then(([a, b]) => {
    error = a.error || b.error || null;
    cursos = a.data || [];
    cursantes = (b.data || []).map((c) => (staff ? c : { ...c, dni: c.clave }));
  }).finally(() => { cargando = false; redibujar(); });
}

// La persona en la Nómina: RRHH por DNI, el lector por la clave.
function indiceNomina() {
  const m = new Map();
  for (const n of state.nomina || []) {
    const k = state.isStaff ? dig(n.dni) : n.clave;
    if (k && (!m.has(k) || n.estado === 'activo')) m.set(k, n);
  }
  return m;
}

// ---------------------------------------------------------------- importar
async function importar(archivos) {
  const [{ leerXlsx }, { leerCapacitacion }] = await Promise.all([import('../lib/xlsxRead.js'), import('../lib/capacitaciones.js')]);
  const leidos = []; const errores = [];
  for (const f of archivos) {
    try { leidos.push(leerCapacitacion(leerXlsx(await f.arrayBuffer()), f.name)); } catch (e) { errores.push(e.message); }
  }
  if (!leidos.length) { toast(errores[0] || 'No se pudo leer ningún archivo.', 'error'); return; }
  revisarCarga(leidos, errores);
}

function revisarCarga(leidos, errores) {
  const nom = indiceNomina();
  const hoy = new Date().toISOString().slice(0, 10);
  const root = openDrawer(html`<form id="cap-carga" class="cap-carga">
      ${errores.length ? html`<p class="note small">No se cargan: ${errores.join(' ')}</p>` : ''}
      ${leidos.map((r, i) => {
        const regla = reglaDe(r.programa);
        const ya = cursos?.find((c) => c.programa === r.programa && c.nivel === r.nivel && c.edicion === r.edicion);
        const enNom = r.cursantes.filter((c) => nom.has(c.dni)).length;
        return html`<fieldset class="cap-arch" data-i="${i}"><legend>${r.archivo}</legend>
          <div class="form-grid">
            ${field('Programa', `programa_${i}`, r.programa, { required: true, span: 2, list: 'cap-programas' })}
            ${field('Nivel', `nivel_${i}`, r.nivel, { type: 'number', required: true })}
            ${field('Edición', `edicion_${i}`, r.edicion, { type: 'number', required: true })}
            ${field('Inicio', `inicio_${i}`, r.fecha_inicio, { type: 'date' })}
            ${field('Fin', `fin_${i}`, r.fecha_fin, { type: 'date' })}
            ${field('Aprueba con nota desde', `nota_${i}`, regla.notaMin ?? '', { type: 'number' })}
            ${field('y asistencia desde (%)', `asis_${i}`, regla.asisMin ?? '', { type: 'number' })}
          </div>
          <p class="small muted">${r.cursantes.length} cursantes · ${enNom} en la Nómina${r.cursantes.length - enNom ? ` · ${r.cursantes.length - enNom} no figuran` : ''}
            ${r.fecha_fin && r.fecha_fin >= hoy ? ' · curso en marcha' : ''}${ya ? html` · <b>ya estaba cargado: se reemplaza</b>` : ''}</p>
        </fieldset>`;
      })}
      <datalist id="cap-programas">${PROGRAMAS.map((p) => html`<option value="${p.programa}"></option>`)}</datalist>
      <div class="form-actions"><span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Guardar ${leidos.length === 1 ? 'curso' : `${leidos.length} cursos`}</button></div>
    </form>`, { title: 'Cargar capacitaciones', sub: 'Revisá el programa, el nivel y la edición de cada planilla', wide: true });
  root.querySelector('#cap-carga').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const v = (k, i) => String(fd.get(`${k}_${i}`) ?? '').trim();
    const numOrNull = (x) => (x === '' ? null : Number(x.replace(',', '.')));
    let ok = 0;
    for (const [i, r] of leidos.entries()) {
      const curso = {
        programa: v('programa', i), area: PROGRAMAS.find((p) => p.programa === v('programa', i))?.area || r.area || null,
        nivel: Number(v('nivel', i)) || 1, edicion: Number(v('edicion', i)) || 1,
        fecha_inicio: v('inicio', i) || null, fecha_fin: v('fin', i) || null, archivo: r.archivo,
        nota_min: numOrNull(v('nota', i)), asistencia_min: numOrNull(v('asis', i)),
      };
      const terminado = !curso.fecha_fin || curso.fecha_fin < hoy;
      const cs = aplicarRegla(r.cursantes, { notaMin: curso.nota_min, asisMin: curso.asistencia_min }, terminado);
      const { data, error: e1 } = await sb.from('capacitaciones').upsert(curso, { onConflict: 'programa,nivel,edicion' }).select('id').single();
      if (e1) { toast(`${r.archivo}: ${e1.message}`, 'error'); continue; }
      const del = await sb.from('capacitacion_cursantes').delete().eq('capacitacion_id', data.id);
      if (del.error) { toast(del.error.message, 'error'); continue; }
      const { error: e2 } = await sb.from('capacitacion_cursantes').insert(cs.map((c) => ({ capacitacion_id: data.id, dni: c.dni, nombre: c.nombre, asistencia: c.asistencia, nota: c.nota, estado: c.estado })));
      if (e2) { toast(`${r.archivo}: ${e2.message}`, 'error'); continue; }
      ok++;
    }
    toast(`${ok} ${ok === 1 ? 'curso cargado' : 'cursos cargados'}.`, ok === leidos.length ? 'ok' : 'error');
    closeDrawer(); cargar(true);
  });
}

async function borrar(id) {
  const c = cursos.find((x) => x.id === id);
  if (!c || !(await confirmDialog(`¿Quitar ${nombreCurso(c)} y sus cursantes?`, { ok: 'Quitar', danger: true }))) return;
  const { error: e } = await sb.from('capacitaciones').delete().eq('id', id);
  if (e) { toast(e, 'error'); return; }
  toast('Curso quitado.', 'ok'); cargar(true);
}

// ---------------------------------------------------------------- pantalla
export function render(el) {
  vista = el;
  if (!state.isStaff && !state.isDotacion) { el.innerHTML = String(mascot('empty', { title: 'Sin acceso', text: 'Requiere un usuario de RRHH o con permiso Dotación.' })); return; }
  cargar();
  if (!cursos) { el.innerHTML = String(mascot('loading')); return; }
  const staff = state.isStaff;
  const acciones = staff ? html`<label class="btn btn--ghost">Subir planillas<input type="file" id="cap-archivos" accept=".xlsx" multiple hidden></label>` : '';
  if (error || !cursos.length) {
    el.innerHTML = String(html`${mHead({ titulo: 'Capacitaciones', acciones })}<p class="vacio">${error ? 'No se pudieron leer las capacitaciones.' : 'Todavía no hay capacitaciones cargadas.'}</p>`);
    enlazar(el); return;
  }
  const nom = indiceNomina();
  const porId = new Map(cursos.map((c) => [c.id, c]));
  const q = norm(buscar);
  // cursante con su curso, su estado visible y su lugar en la Nómina
  const filas = cursantes.map((c) => {
    const curso = porId.get(c.capacitacion_id); const n = nom.get(c.dni);
    return { ...c, curso, visible: estadoVisible(c, curso), n, yacimiento: n?.yacimiento || 'Sin dato' };
  }).filter((c) => c.curso);
  const pasa = (c, salvo) => DIMS.every((d) => d === salvo || !filtros[d].size
    || filtros[d].has(d === 'programa' ? c.curso.programa : d === 'estado' ? ESTADO_TXT[c.visible] : c.yacimiento));
  const vis = filas.filter((c) => pasa(c) && (!q || norm([c.nombre, c.n?.sector, c.n?.yacimiento].join(' ')).includes(q)));
  const opciones = (d) => {
    const m = new Map();
    for (const c of filas.filter((x) => pasa(x, d))) {
      const v = d === 'programa' ? c.curso.programa : d === 'estado' ? ESTADO_TXT[c.visible] : c.yacimiento;
      m.set(v, (m.get(v) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const res = resumenCursantes(vis.map((c) => ({ ...c, estado: c.visible === 'aprobado' ? 'aprobado' : c.visible === 'desaprobado' ? 'desaprobado' : null })));
  const conResultado = res.aprobados + res.desaprobados;
  const personas = personasCapacitadas(vis, cursos);
  const cursosVis = cursos.filter((c) => vis.some((x) => x.capacitacion_id === c.id));
  const nFiltros = DIMS.reduce((a, d) => a + filtros[d].size, 0);
  const chips = DIMS.flatMap((d) => [...filtros[d]].map((v) => [d, v]));

  el.innerHTML = String(html`
    ${mHead({ titulo: 'Capacitaciones', acciones })}
    <section class="m-barra">
      <label class="m-buscar">${icono('buscar')}<input type="search" id="cap-buscar" placeholder="Buscar por nombre, sector o yacimiento" value="${buscar}"></label>
      <button type="button" class="m-btn-filtros ${filtrosAbiertos ? 'is-on' : ''}" data-act="filtros" aria-expanded="${filtrosAbiertos}">${icono('filtro')} Filtros${nFiltros ? html`<b>${nFiltros}</b>` : ''}</button>
    </section>
    ${chips.length ? html`<div class="m-chips">${chips.map(([d, v]) => html`<button type="button" class="m-chip" data-filter="${d}" data-value="${v}">${v} <span aria-hidden="true">✕</span></button>`)}
      <button type="button" class="m-limpiar" data-act="limpiar">Limpiar todo</button></div>` : ''}
    <section class="m-panel ${filtrosAbiertos ? 'is-open' : ''}" ${filtrosAbiertos ? '' : raw('hidden')}>
      ${filterGroup({ dim: 'programa', label: 'Programa', options: opciones('programa'), selected: filtros.programa, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'yacimiento', label: 'Yacimiento', options: opciones('yacimiento'), selected: filtros.yacimiento, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'estado', label: 'Resultado', options: opciones('estado'), selected: filtros.estado, allLabel: 'Todos' })}
    </section>
    ${mKpis([
      { id: 'cap-cursos', icono: 'capacitaciones', label: 'Cursos', valor: cursosVis.length, sub: `${new Set(cursosVis.map((c) => c.programa)).size} programas` },
      { id: 'cap-pers', icono: 'personas', label: 'Personas capacitadas', valor: personas.length, sub: `${personas.filter((p) => p.cursos.length > 1).length} con más de un curso` },
      { id: 'cap-aprob', icono: 'cobertura', label: 'Aprobados', valor: conResultado ? Math.round((res.aprobados / conResultado) * 100) : '—', sufijo: conResultado ? ' %' : '', sub: `${res.aprobados} de ${conResultado} con resultado` },
      { id: 'cap-asis', icono: 'reloj', label: 'Asistencia promedio', valor: res.asistencia == null ? '—' : pct(res.asistencia), sub: res.nota == null ? '' : `Nota promedio ${nro(res.nota)}` },
    ])}
    <nav class="m-tabs" aria-label="Vistas de capacitaciones">
      ${[['cursos', 'Cursos'], ['cursantes', 'Cursantes']].map(([k, l]) => html`<button type="button" class="m-tab ${tab === k ? 'is-on' : ''}" data-act="tab" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`)}
    </nav>
    <div class="m-cuerpo">
    ${tab === 'cursos' ? html`<section class="card"><div class="table-wrap"><table class="tbl tbl--compact cap-cursos" data-no-ordenar>
      <thead><tr><th>Curso</th><th class="hide-sm">Fechas</th><th class="num">Cursantes</th><th class="num">Aprobados</th><th class="num hide-sm">Asistencia</th><th class="num hide-sm">Nota</th>${staff ? html`<th></th>` : ''}</tr></thead>
      <tbody>${cursosVis.map((c) => {
        const cs = vis.filter((x) => x.capacitacion_id === c.id);
        const r = resumenCursantes(cs.map((x) => ({ ...x, estado: ['aprobado', 'desaprobado'].includes(x.visible) ? x.visible : null })));
        const ab = abiertos.has(c.id);
        const enCurso = cs.some((x) => x.visible === 'en curso');
        return html`<tr class="cap-fila ${ab ? 'is-open' : ''}" data-curso="${c.id}" tabindex="0" aria-expanded="${ab}">
            <td><span class="cap-caret">▸</span> <b>${nombreCurso(c)}</b>${c.area ? html`<small class="muted cap-nota">${c.area}${enCurso ? ' · en marcha' : ''}</small>` : ''}</td>
            <td class="hide-sm">${fechas(c)}</td><td class="num">${r.n}</td>
            <td class="num">${r.aprobados + r.desaprobados ? `${r.aprobados} de ${r.aprobados + r.desaprobados}` : '—'}</td>
            <td class="num hide-sm">${pct(r.asistencia)}</td><td class="num hide-sm">${nro(r.nota)}</td>
            ${staff ? html`<td><button type="button" class="btn btn--ghost btn--sm" data-borrar="${c.id}" aria-label="Quitar curso">Quitar</button></td>` : ''}</tr>
          ${ab ? cs.map((x) => html`<tr class="cap-cursante" data-nom="${x.n?.id || ''}"><td>${x.nombre}${x.n ? html` <small class="muted">${[x.n.yacimiento, x.n.sector].filter(Boolean).join(' · ')}</small>` : html` <small class="muted">no figura en la Nómina</small>`}</td>
            <td class="hide-sm"></td><td></td><td class="num"><span class="dt-tag ${TONO[x.visible] || ''}">${ESTADO_TXT[x.visible]}</span></td>
            <td class="num hide-sm">${pct(x.asistencia)}</td><td class="num hide-sm">${nro(x.nota)}</td>${staff ? html`<td></td>` : ''}</tr>`) : ''}`;
      })}</tbody></table></div></section>` : ''}
    ${tab === 'cursantes' ? html`<section class="card m-lista">
      ${personas.length ? html`<div class="table-wrap"><table class="tbl tbl--tarjetas is-clickable">
        <thead><tr><th>Nombre</th><th>Yac. · Sector</th><th>Cursos</th><th>Situación</th></tr></thead>
        <tbody>${personas.map((p) => { const n = nom.get(p.key); return html`<tr data-nom="${n?.id || ''}" tabindex="0">
          <td data-th="Nombre"><strong>${n?.nombre || p.nombre}</strong></td>
          <td data-th="Yac. · Sector">${n ? [n.yacimiento, n.sector].filter(Boolean).join(' · ') : ''}</td>
          <td data-th="Cursos"><div class="cap-chips">${p.cursos.map((x) => html`<span class="dt-tag ${TONO[x.visible] || ''}" title="${ESTADO_TXT[x.visible]}">${nombreCurso(x.curso)}</span>`)}</div></td>
          <td data-th="Situación">${!n ? html`<span class="muted">No figura en la Nómina</span>` : n.estado === 'baja' ? html`<span class="dt-tag dt-falta">Baja</span>` : 'En nómina'}</td></tr>`; })}</tbody></table></div>`
        : html`<p class="vacio">Sin cursantes para mostrar.</p>`}</section>` : ''}
    </div>`);
  animateIn(el);
  enlazar(el);
}

function enlazar(el) {
  el.querySelector('#cap-archivos')?.addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importar(fs); });
  const s = el.querySelector('#cap-buscar');
  s?.addEventListener('input', () => { buscar = s.value; const p = s.selectionStart; render(el); const n = el.querySelector('#cap-buscar'); n?.focus(); n?.setSelectionRange(p, p); });
  el.onclick = async (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { toggleFilter(filtros, f.dataset.filter, f.dataset.value); guardarFiltros(); render(el); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'filtros') { filtrosAbiertos = !filtrosAbiertos; render(el); return; }
    if (act === 'limpiar') { DIMS.forEach((d) => filtros[d].clear()); guardarFiltros(); render(el); return; }
    if (act === 'tab') { tab = e.target.closest('[data-tab]').dataset.tab; saveLocal(K + 'tab', tab); render(el); return; }
    const b = e.target.closest('[data-borrar]');
    if (b) { borrar(b.dataset.borrar); return; }
    const nomId = e.target.closest('[data-nom]')?.dataset.nom;
    if (nomId) { (await import('./nomina.js')).abrirPersona(nomId); return; }
    const c = e.target.closest('[data-curso]')?.dataset.curso;
    if (c) { if (abiertos.has(c)) abiertos.delete(c); else abiertos.add(c); render(el); }
  };
  el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-curso], tr[data-nom]')) { e.preventDefault(); e.target.click(); } };
}
