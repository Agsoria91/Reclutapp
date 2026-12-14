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
            ${r.fecha_fin && r.fecha_fin >= hoy ? ' · curso en marcha' : ''}${ya ? html` · <b>ya estaba cargado: se actualiza sin borrar lo cargado a mano</b>` : ''}</p>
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
      // se actualiza sin pisar lo cargado a mano: lo que la planilla no trae queda como estaba
      const previos = new Map((cursantes || []).filter((x) => x.capacitacion_id === data.id).map((x) => [x.dni, x]));
      const filasCs = cs.map((c) => { const a = previos.get(c.dni) || {};
        return { capacitacion_id: data.id, dni: c.dni, nombre: c.nombre || a.nombre, asistencia: c.asistencia ?? a.asistencia ?? null, nota: c.nota ?? a.nota ?? null, estado: c.estado ?? a.estado ?? null }; });
      const { error: e2 } = await sb.from('capacitacion_cursantes').upsert(filasCs, { onConflict: 'capacitacion_id,dni' });
      if (e2) { toast(`${r.archivo}: ${e2.message}`, 'error'); continue; }
      ok++;
    }
    toast(`${ok} ${ok === 1 ? 'curso cargado' : 'cursos cargados'}.`, ok === leidos.length ? 'ok' : 'error');
    closeDrawer(); cargar(true);
  });
}

// ---------------------------------------------------------------- edición (RRHH)
function editarCurso(c = null) {
  const root = openDrawer(html`<form id="cap-curso" class="form-grid">
      ${field('Programa', 'programa', c?.programa, { required: true, span: 2, list: 'cap-programas2' })}
      ${field('Área', 'area', c?.area)}
      ${field('Nivel', 'nivel', c?.nivel ?? 1, { type: 'number', required: true })}
      ${field('Edición', 'edicion', c?.edicion ?? 1, { type: 'number', required: true })}
      ${field('Inicio', 'fecha_inicio', c?.fecha_inicio, { type: 'date' })}
      ${field('Fin', 'fecha_fin', c?.fecha_fin, { type: 'date' })}
      ${field('Aprueba con nota desde', 'nota_min', c?.nota_min ?? '', { type: 'number' })}
      ${field('y asistencia desde (%)', 'asistencia_min', c?.asistencia_min ?? '', { type: 'number' })}
      <datalist id="cap-programas2">${[...new Set([...PROGRAMAS.map((p) => p.programa), ...(cursos || []).map((x) => x.programa)])].map((p) => html`<option value="${p}"></option>`)}</datalist>
      <div class="form-actions field--wide">
        ${c ? html`<button type="button" class="btn btn--danger-ghost" data-act="borrar-curso">Quitar curso</button>` : ''}<span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Guardar</button></div>
    </form>`, { title: c ? nombreCurso(c) : 'Nuevo curso', sub: c ? 'Datos del curso' : 'Después se suman los cursantes desde la lista del curso' });
  const form = root.querySelector('#cap-curso');
  form.programa.addEventListener('change', () => { const p = PROGRAMAS.find((x) => x.programa === form.programa.value); if (p && !form.area.value) form.area.value = p.area; });
  root.querySelector('[data-act="borrar-curso"]')?.addEventListener('click', () => { closeDrawer(); borrar(c.id); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (k) => String(form[k].value ?? '').trim();
    const n = (k) => (v(k) === '' ? null : Number(v(k).replace(',', '.')));
    const dato = { programa: v('programa'), area: v('area') || null, nivel: n('nivel') || 1, edicion: n('edicion') || 1,
      fecha_inicio: v('fecha_inicio') || null, fecha_fin: v('fecha_fin') || null, nota_min: n('nota_min'), asistencia_min: n('asistencia_min') };
    const { data, error: e1 } = c ? await sb.from('capacitaciones').update(dato).eq('id', c.id).select('id').single()
      : await sb.from('capacitaciones').insert(dato).select('id').single();
    if (e1) { toast(/duplicate|unique/i.test(e1.message) ? 'Ya existe ese programa con el mismo nivel y edición.' : e1, 'error'); return; }
    toast('Curso guardado.', 'ok'); closeDrawer(); abiertos.add(data.id); tab = 'cursos'; cargar(true);
  });
}

const ESTADOS_EDIT = [['', 'Sin resultado (en curso si no terminó)'], ['aprobado', 'Aprobado'], ['desaprobado', 'Desaprobado'], ['ausente', 'Ausente'], ['baja', 'Baja del curso']];
function editarCursante(x, curso) {
  if (!curso) return;
  const nuevo = !x;
  const ya = new Set((cursantes || []).filter((y) => y.capacitacion_id === curso.id).map((y) => y.dni));
  const opciones = new Map((state.nomina || []).filter((n) => dig(n.dni) && !ya.has(dig(n.dni)))
    .map((n) => [`${n.nombre} · ${[n.puesto || n.funcion, n.yacimiento].filter(Boolean).join(' · ')}${n.estado === 'baja' ? ' (baja)' : ''}`, n]));
  const root = openDrawer(html`<form id="cap-cs" class="form-grid">
      ${nuevo ? html`${field('Persona de la Nómina', 'persona', '', { required: true, span: 2, list: 'cap-personas' })}
        <datalist id="cap-personas">${[...opciones.keys()].sort().map((k) => html`<option value="${k}"></option>`)}</datalist>` : ''}
      ${field('Asistencia (%)', 'asistencia', x?.asistencia ?? '', { type: 'number', step: 'any' })}
      ${field('Nota (0 a 100)', 'nota', x?.nota ?? '', { type: 'number', step: 'any' })}
      ${field('Resultado', 'estado', x?.estado || '', { options: ESTADOS_EDIT, span: 2 })}
      <div class="form-actions field--wide">
        ${!nuevo ? html`<button type="button" class="btn btn--danger-ghost" data-act="quitar-cs">Quitar del curso</button>` : ''}<span class="spacer"></span>
        ${!nuevo && x.n ? html`<button type="button" class="btn btn--ghost" data-act="ver-nom">Ver en la Nómina</button>` : ''}
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">${nuevo ? 'Agregar' : 'Guardar'}</button></div>
    </form>`, { title: nuevo ? 'Agregar cursante' : x.nombre, sub: nombreCurso(curso) });
  const form = root.querySelector('#cap-cs');
  root.querySelector('[data-act="ver-nom"]')?.addEventListener('click', async () => { closeDrawer(); (await import('./nomina.js')).abrirPersona(x.n.id); });
  root.querySelector('[data-act="quitar-cs"]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`¿Quitar a ${x.nombre} de ${nombreCurso(curso)}?`, { ok: 'Quitar', danger: true }))) return;
    const { error: e1 } = await sb.from('capacitacion_cursantes').delete().eq('id', x.id);
    if (e1) { toast(e1, 'error'); return; }
    toast('Cursante quitado.', 'ok'); closeDrawer(); cargar(true);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const num = (k) => { const t = String(form[k].value ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };
    const dato = { asistencia: num('asistencia'), nota: num('nota'), estado: form.estado.value || null };
    let r;
    if (nuevo) {
      const n = opciones.get(form.persona.value);
      if (!n) { toast('Elegí una persona de la lista.', 'error'); return; }
      r = await sb.from('capacitacion_cursantes').insert({ ...dato, capacitacion_id: curso.id, dni: dig(n.dni), nombre: n.nombre });
    } else r = await sb.from('capacitacion_cursantes').update(dato).eq('id', x.id);
    if (r.error) { toast(r.error, 'error'); return; }
    toast(nuevo ? 'Cursante agregado.' : 'Guardado.', 'ok'); closeDrawer(); cargar(true);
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
  const acciones = staff ? html`<button type="button" class="btn btn--ghost" data-act="nuevo">Nuevo curso</button><label class="btn btn--ghost">Subir planillas<input type="file" id="cap-archivos" accept=".xlsx" multiple hidden></label>` : '';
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
            ${staff ? html`<td class="cap-acc"><button type="button" class="btn btn--ghost btn--sm" data-editar="${c.id}">Editar</button></td>` : ''}</tr>
          ${ab ? cs.map((x) => html`<tr class="cap-cursante" ${staff ? raw(`data-cursante="${x.id}"`) : ''} data-nom="${x.n?.id || ''}"><td>${x.nombre}${x.n ? html` <small class="muted">${[x.n.yacimiento, x.n.sector].filter(Boolean).join(' · ')}</small>` : html` <small class="muted">no figura en la Nómina</small>`}</td>
            <td class="hide-sm"></td><td></td><td class="num"><span class="dt-tag ${TONO[x.visible] || ''}">${ESTADO_TXT[x.visible]}</span></td>
            <td class="num hide-sm">${pct(x.asistencia)}</td><td class="num hide-sm">${nro(x.nota)}</td>${staff ? html`<td></td>` : ''}</tr>`) : ''}
          ${ab && staff ? html`<tr class="cap-cursante cap-agregar"><td colspan="7"><button type="button" class="btn btn--ghost btn--sm" data-agregar="${c.id}">+ Agregar cursante</button></td></tr>` : ''}`;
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
    if (act === 'nuevo') { editarCurso(); return; }
    const ed = e.target.closest('[data-editar]')?.dataset.editar;
    if (ed) { editarCurso(cursos.find((x) => x.id === ed)); return; }
    const ag = e.target.closest('[data-agregar]')?.dataset.agregar;
    if (ag) { editarCursante(null, cursos.find((x) => x.id === ag)); return; }
    const cu = e.target.closest('[data-cursante]')?.dataset.cursante;
    if (cu) { const x = cursantes.find((y) => String(y.id) === cu); if (x) editarCursante(x, cursos.find((y) => y.id === x.capacitacion_id)); return; }
    const nomId = e.target.closest('[data-nom]')?.dataset.nom;
    if (nomId) { (await import('./nomina.js')).abrirPersona(nomId); return; }
    const c = e.target.closest('[data-curso]')?.dataset.curso;
    if (c) { if (abiertos.has(c)) abiertos.delete(c); else abiertos.add(c); render(el); }
  };
  el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-curso], tr[data-nom]')) { e.preventDefault(); e.target.click(); } };
}
