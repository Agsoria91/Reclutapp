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
import { toast, confirmDialog, openDrawer, closeDrawer, loadLocal, saveLocal, filterGroup, toggleFilter, animateIn, field, multiSelectFilter } from '../components/ui.js';
import { icono } from '../components/iconos.js';
import { norm, fmtDate } from '../lib/format.js';
import { PROGRAMAS, reglaDe, aplicarRegla, estadoVisible, ESTADO_TXT, personasCapacitadas, resumenCursantes, nombreCurso, horasDe, horasPorGrupo, esAdicional, budgetDe, rangoBudget } from '../lib/capacitaciones.js';
import { ESPECIALIDADES, nombreEsp, TIPOS, ESTADOS_SEG, SEG_TXT, RESULTADO_TXT, NIVEL_ADICIONAL, YAC_PLAN, estadoCurso, estadoMatriz, fueraDePrograma, situacionPrograma } from '../lib/capacitacionesPlan.js';
import { cargarCapacitaciones, capDatos, calcularPlan as calcPlan } from '../lib/capacitacionesDatos.js';
const calcularPlan = () => calcPlan({ cursos, cursantes, matriz, participantes, seguimiento });

/** Función de la persona en la Nómina (si falta, el título o el puesto). */
/** Valor de un cursante para cada filtro. */
const SIN = 'Sin dato';
const DIM_VAL = {
  budget: (c) => budgetDe(c.fecha || c.curso.fecha_inicio || c.curso.fecha_fin),
  programa: (c) => c.curso.programa, estado: (c) => ESTADO_TXT[c.visible], situacion: (c) => c.situacion, yacimiento: (c) => c.yacimiento,
  tipo: (c) => (c.curso.tipo === 'competencias' ? 'Adicional competencias LT2E' : 'Capacitaciones'),
  sector: (c) => c.n?.sector || SIN, funcion: (c) => funcionDe(c.n) || SIN, encuadre: (c) => c.n?.encuadre || SIN,
  nomina: (c) => (!c.n ? 'No figura en la Nómina' : c.n.estado === 'baja' ? 'De baja' : 'Activo'),
};
const valorDim = (c, d) => DIM_VAL[d](c);
const funcionDe = (n) => n?.funcion || n?.titling || n?.puesto || '';

const K = 'reclutapp.capacitaciones.';
const DIMS = ['budget', 'tipo', 'programa', 'yacimiento', 'sector', 'funcion', 'encuadre', 'nomina', 'estado', 'situacion'];
let cursos = null; let cursantes = null; let matriz = []; let participantes = []; let seguimiento = []; let error = null;
const filtros = Object.fromEntries(DIMS.map((d) => [d, new Set(loadLocal(K + 'f.' + d, []))]));
let tab = loadLocal(K + 'tab', 'plan');
let buscar = ''; let filtrosAbiertos = false; let openMulti = null; const busqMulti = {};
const abiertos = new Set();
let vista = null;
const redibujar = () => { if (vista?.isConnected) render(vista); };
const nFiltrosAct = () => DIMS.reduce((a, d) => a + filtros[d].size, 0);
const guardarFiltros = () => DIMS.forEach((d) => saveLocal(K + 'f.' + d, [...filtros[d]]));
const dig = (v) => String(v || '').replace(/\D/g, '');
const TONO = { asistio: 'dt-ok', aprobado: 'dt-ok', desaprobado: 'dt-falta', 'en curso': 'dt-sobra' };
const pct = (v) => (v == null ? '—' : `${String(v).replace('.', ',')} %`);
const nro = (v) => (v == null ? '—' : String(v).replace('.', ','));
const horas = (n) => Math.round(n || 0).toLocaleString('es-AR');
const fechas = (c) => [c.fecha_inicio && fmtDate(c.fecha_inicio), c.fecha_fin && fmtDate(c.fecha_fin)].filter(Boolean).join(' a ');

function tomar(d) {
  if (!d) return;
  ({ cursos, cursantes, matriz, participantes, seguimiento } = d); error = d.error;
}
function cargar(forzar = false) {
  if (cursos && !forzar) return;
  if (!forzar && capDatos()) { tomar(capDatos()); return; }
  cargarCapacitaciones(forzar).then((d) => { tomar(d); redibujar(); });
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
  const leidos = []; const errores = []; const segs = [];
  for (const f of archivos) {
    try {
      const hojas = leerXlsx(await f.arrayBuffer());
      if (hojas.some((h) => /^(participantes|seguimiento_cursos)$/i.test(h.nombre))) {
        const { leerSeguimiento } = await import('../lib/capacitacionesSeguimiento.js');
        segs.push({ archivo: f.name, ...leerSeguimiento(hojas, matriz) });
      } else leidos.push(leerCapacitacion(hojas, f.name));
    } catch (e) { errores.push(e.message); }
  }
  if (segs.length) { revisarSeguimiento(segs); if (!leidos.length) return; }
  if (!leidos.length) { toast(errores[0] || 'No se pudo leer ningún archivo.', 'error'); return; }
  revisarCarga(leidos, errores);
}

// Planilla "Seguimiento de participantes": personas del programa y estado por curso de la matriz.
// Actualiza lo que trae y no borra lo que no trae.
function revisarSeguimiento(segs) {
  const nom = indiceNomina();
  const part = new Map(); const seg = new Map(); const sinM = new Set();
  for (const s of segs) { s.participantes.forEach((p) => part.set(p.dni, p)); s.seguimiento.forEach((g) => seg.set(`${g.dni}|${g.matriz_id}`, g)); s.sinMatriz.forEach((x) => sinM.add(x)); }
  const ps = [...part.values()]; const gs = [...seg.values()];
  const enNom = ps.filter((p) => nom.has(p.dni)).length;
  const porEsp = ESPECIALIDADES.map((e) => [e.nombre, ps.filter((p) => p.especialidad === e.clave).length]).filter(([, n]) => n);
  const root = openDrawer(html`<div class="cap-carga">
      <p><b>${ps.length}</b> participantes · ${enNom} en la Nómina${ps.length - enNom ? ` · ${ps.length - enNom} no figuran` : ''}</p>
      <p class="small muted">${porEsp.map(([n, k]) => `${n}: ${k}`).join(' · ')}</p>
      <p><b>${gs.length}</b> registros de cursos de la matriz</p>
      ${sinM.size ? html`<p class="note small">No están en la matriz y no se cargan: ${[...sinM].join(' · ')}</p>` : ''}
      <div class="form-actions"><span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="button" class="btn btn--primary" data-act="guardar-seg">Guardar</button></div></div>`,
  { title: 'Seguimiento de participantes', sub: segs.map((s) => s.archivo).join(' · ') });
  root.querySelector('[data-act="guardar-seg"]').addEventListener('click', async () => {
    const r1 = ps.length ? await sb.from('capacitacion_participantes').upsert(ps.map((p) => ({ ...p, updated_at: new Date().toISOString() })), { onConflict: 'dni' }) : {};
    const r2 = gs.length ? await sb.from('capacitacion_seguimiento').upsert(gs.map((g) => ({ ...g, updated_at: new Date().toISOString() })), { onConflict: 'dni,matriz_id' }) : {};
    if (r1.error || r2.error) { toast(r1.error || r2.error, 'error'); return; }
    toast('Seguimiento cargado.', 'ok'); closeDrawer(); tab = 'personas'; cargar(true);
  });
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
  let tipo = c?.tipo || 'competencias';
  const opcMatriz = (esp) => matriz.filter((m) => m.especialidad === esp).sort((x, y) => x.nivel - y.nivel || x.orden - y.orden)
    .map((m) => [m.id, `Nivel ${m.nivel} · ${m.capacitacion}`]);
  const esp0 = c?.especialidad && ESPECIALIDADES.some((e) => e.clave === c.especialidad) ? c.especialidad : ESPECIALIDADES[0].clave;
  const root = openDrawer(html`<form id="cap-curso" class="form-grid">
      <div class="field field--wide"><span>Tipo</span><div class="cap-seg" role="group" aria-label="Tipo de curso">
        ${TIPOS.map(([k, l]) => html`<button type="button" class="${tipo === k ? 'is-on' : ''}" data-tipo="${k}" aria-pressed="${tipo === k}">${l}</button>`)}</div></div>
      <div class="field--wide form-grid cap-solo-comp">
        ${field('Especialidad', 'especialidad', esp0, { options: ESPECIALIDADES.map((e) => [e.clave, e.nombre]) })}
        ${field('Programa (de la matriz)', 'matriz_id', c?.matriz_id ?? '', { options: opcMatriz(esp0), span: 2 })}
      </div>
      <div class="field--wide form-grid cap-solo-otros">
        ${field('Nombre del curso', 'programa', c?.tipo === 'otros' ? c?.programa : '', { list: 'cap-programas2' })}
        ${field('Área', 'area', c?.area)}
      </div>
      ${field('Nivel', 'nivel', c?.nivel ?? 1, { type: 'number', required: true })}
      ${field('Edición', 'edicion', c?.edicion ?? 1, { type: 'number', required: true })}
      ${field('Cantidad de horas', 'horas', c?.horas ?? '', { type: 'number', step: 'any' })}
      ${field('Lugar', 'lugar', c?.lugar)}
      ${field('Inicio', 'fecha_inicio', c?.fecha_inicio, { type: 'date' })}
      ${field('Fin', 'fecha_fin', c?.fecha_fin, { type: 'date' })}
      ${field('Aprueba con nota desde', 'nota_min', c?.nota_min ?? '', { type: 'number' })}
      ${field('y asistencia desde (%)', 'asistencia_min', c?.asistencia_min ?? '', { type: 'number' })}
      ${c?.tipo === 'otros' ? field('Unir con otro curso', 'unir', '', { options: [['', 'No unir'], ...(cursos || []).filter((x) => x.tipo === 'otros' && x.id !== c.id).sort((a, b) => a.programa.localeCompare(b.programa, 'es')).map((x) => [x.id, nombreCurso(x)])], span: 2, hint: 'Pasa sus cursantes al curso elegido y quita este' }) : ''}
      <datalist id="cap-programas2">${[...new Set((cursos || []).filter((x) => x.tipo === 'otros').map((x) => x.programa))].map((p) => html`<option value="${p}"></option>`)}</datalist>
      <div class="form-actions field--wide">
        ${c ? html`<button type="button" class="btn btn--danger-ghost" data-act="borrar-curso">Quitar curso</button>` : ''}<span class="spacer"></span>
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Guardar</button></div>
    </form>`, { title: c ? nombreCurso(c) : 'Nuevo curso', sub: c ? 'Datos del curso' : 'Después se suman los cursantes desde la lista del curso' });
  const form = root.querySelector('#cap-curso');
  const mostrar = () => {
    form.querySelectorAll('[data-tipo]').forEach((b) => { b.classList.toggle('is-on', b.dataset.tipo === tipo); b.setAttribute('aria-pressed', b.dataset.tipo === tipo); });
    form.querySelector('.cap-solo-comp').hidden = tipo !== 'competencias';
    form.querySelector('.cap-solo-otros').hidden = tipo === 'competencias';
    form.programa.required = tipo !== 'competencias';
  };
  const nivelDeMatriz = () => { const m = matriz.find((x) => String(x.id) === form.matriz_id.value); if (m && !c) form.nivel.value = m.nivel; };
  mostrar();
  form.addEventListener('click', (e) => { const b = e.target.closest('[data-tipo]'); if (b) { tipo = b.dataset.tipo; mostrar(); } });
  form.especialidad.addEventListener('change', () => {
    form.matriz_id.innerHTML = opcMatriz(form.especialidad.value).map(([v, l]) => `<option value="${v}">${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</option>`).join('');
    nivelDeMatriz();
  });
  form.matriz_id.addEventListener('change', nivelDeMatriz);
  if (!c) nivelDeMatriz();
  form.programa.addEventListener('change', () => { const p = PROGRAMAS.find((x) => x.programa === form.programa.value); if (p && !form.area.value) form.area.value = p.area; });
  root.querySelector('[data-act="borrar-curso"]')?.addEventListener('click', () => { closeDrawer(); borrar(c.id); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.unir?.value) { await unirCursos(c, cursos.find((x) => x.id === form.unir.value)); return; }
    const v = (k) => String(form[k].value ?? '').trim();
    const n = (k) => (v(k) === '' ? null : Number(v(k).replace(',', '.')));
    let base;
    if (tipo === 'competencias') {
      const m = matriz.find((x) => String(x.id) === v('matriz_id'));
      if (!m) { toast('Elegí el programa de la matriz.', 'error'); return; }
      const ed = (cursos || []).find((x) => x.matriz_id === m.id && x.programa);
      base = { tipo, especialidad: m.especialidad, matriz_id: m.id, programa: c?.matriz_id === m.id ? c.programa : ed?.programa || m.capacitacion,
        area: ed?.area || (['Eléctrico', 'Mecánico', 'Instrumentos'].includes(m.especialidad) ? 'Mantenimiento' : m.especialidad === 'Plantas' ? 'Operaciones' : 'Producción') };
    } else {
      if (!v('programa')) { toast('Completá el programa.', 'error'); return; }
      base = { tipo, especialidad: null, matriz_id: null, programa: v('programa'), area: v('area') || null };
    }
    const dato = { ...base, nivel: n('nivel') || 1, edicion: n('edicion') || 1, horas: n('horas'), lugar: v('lugar') || null,
      fecha_inicio: v('fecha_inicio') || null, fecha_fin: v('fecha_fin') || null, nota_min: n('nota_min'), asistencia_min: n('asistencia_min') };
    const { data, error: e1 } = c ? await sb.from('capacitaciones').update(dato).eq('id', c.id).select('id').single()
      : await sb.from('capacitaciones').insert(dato).select('id').single();
    if (e1) { toast(/duplicate|unique/i.test(e1.message) ? 'Ya existe ese programa con el mismo nivel y edición.' : e1, 'error'); return; }
    toast('Curso guardado.', 'ok'); closeDrawer(); abiertos.add(data.id); if (tab === 'cursantes' || tab === 'personas') tab = 'cursos'; cargar(true);
  });
}

// Une un curso cargado con otro nombre: sus cursantes pasan al curso destino (si ya estaban, queda el del destino) y se quita.
async function unirCursos(origen, destino) {
  if (!destino || !(await confirmDialog(`¿Unir ${nombreCurso(origen)} con ${nombreCurso(destino)}? Sus cursantes pasan a ${nombreCurso(destino)} y este curso se quita.`, { ok: 'Unir' }))) return;
  const ya = new Set(cursantes.filter((x) => x.capacitacion_id === destino.id).map((x) => x.dni));
  const mover = cursantes.filter((x) => x.capacitacion_id === origen.id);
  const repetidos = mover.filter((x) => ya.has(x.dni)).map((x) => x.id);
  const pasar = mover.filter((x) => !ya.has(x.dni)).map((x) => x.id);
  if (pasar.length) { const r = await sb.from('capacitacion_cursantes').update({ capacitacion_id: destino.id }).in('id', pasar); if (r.error) { toast(r.error, 'error'); return; } }
  if (repetidos.length) await sb.from('capacitacion_cursantes').delete().in('id', repetidos);
  const fi = [origen.fecha_inicio, destino.fecha_inicio].filter(Boolean).sort()[0] || null;
  const ff = [origen.fecha_fin, destino.fecha_fin].filter(Boolean).sort().pop() || null;
  await sb.from('capacitaciones').update({ fecha_inicio: fi, fecha_fin: ff }).eq('id', destino.id);
  const { error: e2 } = await sb.from('capacitaciones').delete().eq('id', origen.id);
  if (e2) { toast(e2, 'error'); return; }
  toast(`Cursos unidos: ${pasar.length} cursantes pasaron a ${nombreCurso(destino)}.`, 'ok'); closeDrawer(); abiertos.add(destino.id); cargar(true);
}

const ESTADOS_EDIT = [['', 'Sin resultado (en curso si no terminó)'], ['asistio', 'Asistió'], ['aprobado', 'Aprobado'], ['desaprobado', 'Desaprobado'], ['ausente', 'Ausente'], ['baja', 'Baja del curso']];
function editarCursante(x, curso) {
  if (!curso) return;
  const nuevo = !x;
  const ya = new Set((cursantes || []).filter((y) => y.capacitacion_id === curso.id).map((y) => y.dni));
  const opciones = new Map((state.nomina || []).filter((n) => dig(n.dni) && !ya.has(dig(n.dni)))
    .map((n) => [`${n.nombre} · ${[funcionDe(n), n.yacimiento].filter(Boolean).join(' · ')}${n.estado === 'baja' ? ' (baja)' : ''}`, n]));
  const root = openDrawer(html`<form id="cap-cs" class="form-grid">
      ${nuevo ? html`${field('Persona de la Nómina', 'persona', '', { required: true, span: 2, list: 'cap-personas' })}
        <datalist id="cap-personas">${[...opciones.keys()].sort().map((k) => html`<option value="${k}"></option>`)}</datalist>` : ''}
      ${field('Fecha de asistencia', 'fecha', x?.fecha ?? '', { type: 'date' })}
      ${field('Días que asistió', 'dias', x?.dias ?? '', { type: 'number' })}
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
    const dato = { asistencia: num('asistencia'), nota: num('nota'), estado: form.estado.value || null, fecha: form.fecha.value || null, dias: num('dias') };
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

// ---------------------------------------------------------------- plan LT2E
const hoyISO = () => new Date().toISOString().slice(0, 10);
const PUNTO = { dictado: 'ok', 'en curso': 'cur', programado: 'prog' };
const TONO_RES = { apto: 'dt-ok', falta: 'dt-sobra', vencida: 'dt-falta', pendiente: '' };
const TONO_SEG = { cumplida: 'ok', 'en curso': 'cur', inscripto: 'prog', vencida: 'venc' };

function abrirPersonaPlan(p) {
  const staff = state.isStaff && !state.soloLectura;
  const n = indiceNomina().get(p.dni);
  const root = openDrawer(html`<form id="cap-per" class="cap-per">
      ${staff ? html`<div class="form-grid">
        ${field('Especialidad', 'especialidad', p.especialidad, { options: ESPECIALIDADES.map((e) => [e.clave, e.nombre]) })}
        ${field('Nivel objetivo', 'nivel_objetivo', p.nivel_objetivo, { options: [[1, 'Nivel 1'], [2, 'Nivel 2'], [3, 'Nivel 3']] })}
        ${field('Estado en el programa', 'estado', p.estado || 'activo', { options: [['activo', 'Activo'], ['pausa', 'Pausa'], ['baja', 'Baja'], ['finalizado', 'Finalizado']] })}
        ${field('Nivel para el adicional', 'nivel_acreditado', p.nivel_acreditado ?? '', { options: [['', `Según los cursos · ${NIVEL_ADICIONAL[p.nivelAuto]}`], ...[0, 1, 2, 3].map((k) => [k, NIVEL_ADICIONAL[k]])] })}
      </div>` : html`<p>${nombreEsp(p.especialidad)} · Nivel objetivo ${p.nivel_objetivo} · Adicional: ${NIVEL_ADICIONAL[p.nivel]}</p>`}
      <p class="cap-per-res"><span class="dt-tag ${TONO_RES[p.resultado]}">${RESULTADO_TXT[p.resultado]}</span> ${p.cumplidos} de ${p.requeridos} cursos cumplidos</p>
      <table class="tbl tbl--compact" data-no-ordenar><thead><tr><th>Curso de la matriz</th><th>Estado</th>${staff ? html`<th>Fecha</th><th>Vence</th>` : html`<th>Fecha</th>`}</tr></thead>
      <tbody>${p.items.map((i, k) => html`<tr><td><small class="muted">N${i.m.nivel}</small> ${i.m.capacitacion}</td>
        <td>${staff ? html`<select name="e_${k}" aria-label="Estado">${ESTADOS_SEG.map((e) => html`<option value="${e}" ${raw(e === i.estado ? 'selected' : '')}>${SEG_TXT[e]}</option>`)}</select>`
          : html`<span class="cap-seg-e cap-seg-e--${TONO_SEG[i.estado] || ''}">${SEG_TXT[i.estado]}</span>`}</td>
        ${staff ? html`<td><input type="date" name="f_${k}" value="${i.seg?.fecha || ''}" aria-label="Fecha"></td><td><input type="date" name="v_${k}" value="${i.seg?.vencimiento || ''}" aria-label="Vencimiento"></td>`
          : html`<td>${i.seg?.fecha ? fmtDate(i.seg.fecha) : ''}</td>`}</tr>`)}</tbody></table>
      ${staff ? html`<div class="form-actions">
        ${!p.auto ? html`<button type="button" class="btn btn--danger-ghost" data-act="quitar-part">Quitar del programa</button>` : ''}<span class="spacer"></span>
        ${n ? html`<button type="button" class="btn btn--ghost" data-act="ver-nom">Ver en la Nómina</button>` : ''}
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn btn--primary">Guardar</button></div>` : n ? html`<div class="form-actions"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-act="ver-nom">Ver en la Nómina</button></div>` : ''}
    </form>`, { title: n?.nombre || p.nombre || 'Participante', sub: [n?.yacimiento, n?.sector, funcionDe(n)].filter(Boolean).join(' · ') || 'No figura en la Nómina', wide: true });
  root.querySelector('[data-act="ver-nom"]')?.addEventListener('click', async () => { closeDrawer(); (await import('./nomina.js')).abrirPersona(n.id); });
  root.querySelector('[data-act="quitar-part"]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`¿Quitar a ${p.nombre || 'esta persona'} del programa? Se borra su seguimiento cargado a mano.`, { ok: 'Quitar', danger: true }))) return;
    await sb.from('capacitacion_seguimiento').delete().eq('dni', p.dni);
    const { error: e1 } = await sb.from('capacitacion_participantes').delete().eq('dni', p.dni);
    if (e1) { toast(e1, 'error'); return; }
    toast('Quitado del programa.', 'ok'); closeDrawer(); cargar(true);
  });
  root.querySelector('#cap-per').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const ahora = new Date().toISOString();
    const r1 = await sb.from('capacitacion_participantes').upsert({ dni: p.dni, nombre: n?.nombre || p.nombre || null, especialidad: f.especialidad.value,
      nivel_objetivo: Number(f.nivel_objetivo.value), estado: f.estado.value,
      nivel_acreditado: f.nivel_acreditado.value === '' ? null : Number(f.nivel_acreditado.value), updated_at: ahora }, { onConflict: 'dni' });
    if (r1.error) { toast(r1.error, 'error'); return; }
    // se guarda el seguimiento que cambió o que ya estaba cargado (lo que sale de los cursos dictados no se copia)
    const filas = p.items.map((i, k) => ({ i, estado: f[`e_${k}`].value, fecha: f[`f_${k}`].value || null, vencimiento: f[`v_${k}`].value || null }))
      .filter((x) => x.i.seg || x.estado !== x.i.estado || x.fecha || x.vencimiento)
      .map((x) => ({ dni: p.dni, matriz_id: x.i.m.id, estado: x.estado, fecha: x.fecha, vencimiento: x.vencimiento, proveedor: x.i.seg?.proveedor || null, updated_at: ahora }));
    if (filas.length) { const r2 = await sb.from('capacitacion_seguimiento').upsert(filas, { onConflict: 'dni,matriz_id' }); if (r2.error) { toast(r2.error, 'error'); return; } }
    toast('Guardado.', 'ok'); closeDrawer(); cargar(true);
  });
}

function agregarParticipante() {
  const ya = new Set(participantes.map((p) => p.dni));
  const opciones = new Map((state.nomina || []).filter((n) => n.estado === 'activo' && dig(n.dni) && !ya.has(dig(n.dni)))
    .map((n) => [`${n.nombre} · ${[funcionDe(n), n.yacimiento].filter(Boolean).join(' · ')}`, n]));
  const root = openDrawer(html`<form id="cap-np" class="form-grid">
      ${field('Persona de la Nómina', 'persona', '', { required: true, span: 2, list: 'cap-np-l' })}
      <datalist id="cap-np-l">${[...opciones.keys()].sort().map((k) => html`<option value="${k}"></option>`)}</datalist>
      ${field('Especialidad', 'especialidad', ESPECIALIDADES[0].clave, { options: ESPECIALIDADES.map((e) => [e.clave, e.nombre]) })}
      ${field('Nivel objetivo', 'nivel_objetivo', 1, { options: [[1, 'Nivel 1'], [2, 'Nivel 2'], [3, 'Nivel 3']] })}
      <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button type="submit" class="btn btn--primary">Agregar</button></div>
    </form>`, { title: 'Agregar al programa', sub: 'Plan de capacitación LT2E' });
  root.querySelector('#cap-np').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const n = opciones.get(f.persona.value);
    if (!n) { toast('Elegí una persona de la lista.', 'error'); return; }
    const { error: e1 } = await sb.from('capacitacion_participantes').insert({ dni: dig(n.dni), nombre: n.nombre, especialidad: f.especialidad.value, nivel_objetivo: Number(f.nivel_objetivo.value) });
    if (e1) { toast(e1, 'error'); return; }
    toast('Agregado al programa.', 'ok'); closeDrawer(); tab = 'personas'; cargar(true);
  });
}

function vistaPlan(calc, filtroEsp) {
  const { hoy, personas, sillas } = calc;
  const esps = ESPECIALIDADES.filter((e) => !filtroEsp.size || filtroEsp.has(e.nombre));
  const otros = cursos.filter((c) => c.tipo !== 'competencias');
  return html`<div class="cap-ley"><span><i class="cap-dot cap-dot--ok"></i>Dictado</span><span><i class="cap-dot cap-dot--cur"></i>En curso</span><span><i class="cap-dot cap-dot--prog"></i>Programado</span><span><i class="cap-dot"></i>Sin programar</span></div>
    ${esps.map((e) => {
      const ms = matriz.filter((m) => m.especialidad === e.clave);
      const g = sillas.get(e.clave);
      const pers = personas.filter((p) => p.especialidad === e.clave && !['baja', 'finalizado'].includes(p.estado));
      return html`<section class="card cap-esp">
        <div class="cap-esp-izq"><h3>${e.nombre}</h3><p class="muted small">${ms.length} cursos en la matriz · ${pers.length} ${pers.length === 1 ? 'persona' : 'personas'} · ${pers.filter((p) => p.apto).length} aptas</p>
          ${g?.requeridas ? html`<div class="cap-req"><b>${g.cubiertas}</b> <span class="muted">de ${g.requeridas} sillas ${YAC_PLAN} con titular capacitado</span>
            <span class="cap-bar"><i style="width:${Math.round((g.cubiertas / g.requeridas) * 100)}%"></i></span>
            <small class="muted">${g.ocupadas} ocupadas · ${g.requeridas - g.ocupadas} sin titular</small></div>` : ''}</div>
        <div class="cap-niveles">${[1, 2, 3].map((nv) => {
          const items = ms.filter((m) => m.nivel === nv).map((m) => ({ m, ...estadoMatriz(m, cursos, hoy) }))
            .sort((a, b) => (b.eds.length ? 1 : 0) - (a.eds.length ? 1 : 0) || a.m.orden - b.m.orden);
          return html`<div class="cap-nivel"><h4>Nivel ${nv} <span>${items.length} ${items.length === 1 ? 'curso' : 'cursos'}</span></h4>
            ${items.map(({ m, estado, eds }) => html`<div class="cap-item"><i class="cap-dot ${PUNTO[estado] ? 'cap-dot--' + PUNTO[estado] : ''}" title="${estado}"></i><div>${m.capacitacion}
              ${eds.map((c) => { const cs = cursantes.filter((x) => x.capacitacion_id === c.id); const ap = cs.filter((x) => estadoVisible(x, c, hoy) === 'aprobado').length;
                return html`<button type="button" class="cap-ed" data-ir-curso="${c.id}">${c.edicion > 1 ? `Ed. ${c.edicion} · ` : ''}${fechas(c) || 'sin fechas'}${cs.length ? ` · ${estadoCurso(c, hoy) === 'dictado' ? `${ap} aprobados de ${cs.length}` : `${cs.length} cursantes`}` : ''}${c.lugar ? ` · ${c.lugar}` : ''}</button>`; })}</div></div>`)}</div>`;
        })}</div></section>`;
    })}
    ${!filtroEsp.size && otros.length ? html`<details class="card cap-otros-d"><summary class="cap-otros-t">Capacitaciones · ${otros.length} cursos</summary>
      <ul class="cap-otros">${otros.map((c) => html`<li><button type="button" class="cap-ed" data-ir-curso="${c.id}"><b>${nombreCurso(c)}</b> · ${fechas(c) || 'sin fechas'}${c.lugar ? ` · ${c.lugar}` : ''} · ${cursantes.filter((x) => x.capacitacion_id === c.id).length} cursantes</button></li>`)}</ul></details>` : ''}`;
}

function vistaPersonas(lista, nom, staff) {
  return html`<section class="card m-lista">
    ${staff ? html`<div class="cap-per-acc"><button type="button" class="btn btn--ghost btn--sm" data-act="agregar-part">+ Agregar al programa</button></div>` : ''}
    ${lista.length ? html`<div class="table-wrap"><table class="tbl tbl--tarjetas is-clickable">
      <thead><tr><th>Persona</th><th>Especialidad</th><th class="num">Nivel objetivo</th><th>Cursos de su nivel</th><th class="num">Cumplidos</th><th>Adicional</th></tr></thead>
      <tbody>${lista.map((p) => { const n = nom.get(p.dni); return html`<tr data-persona="${p.dni}" tabindex="0">
        <td data-th="Persona"><strong>${n?.nombre || p.nombre || '—'}</strong> <small class="muted">${n ? [funcionDe(n), n.yacimiento, n.sector].filter(Boolean).join(' · ') : 'no figura en la Nómina'}${p.estado && p.estado !== 'activo' ? ` · ${p.estado}` : ''}</small></td>
        <td data-th="Especialidad">${nombreEsp(p.especialidad)}</td><td data-th="Nivel objetivo" class="num">${p.nivel_objetivo}</td>
        <td data-th="Cursos de su nivel"><span class="cap-mini" title="${p.items.map((i) => `${i.m.capacitacion}: ${SEG_TXT[i.estado]}`).join('\n')}">${p.items.map((i) => html`<i class="${TONO_SEG[i.estado] || ''} ${i.estado === 'no aplica' ? 'na' : ''}"></i>`)}</span></td>
        <td data-th="Cumplidos" class="num">${p.cumplidos} de ${p.requeridos}</td>
        <td data-th="Adicional"><span class="dt-tag ${TONO_RES[p.resultado]}">${RESULTADO_TXT[p.resultado]}</span>${p.nivel || p.nivel_acreditado != null ? html` <small class="muted">${NIVEL_ADICIONAL[p.nivel]}${p.nivel_acreditado != null ? ' (fijado)' : ''}</small>` : ''}</td></tr>`; })}</tbody></table></div>`
      : html`<p class="vacio">Sin participantes para mostrar.</p>`}</section>`;
}

// Horas por yacimiento con los filtros aplicados (o el total).
function tablaHorasYac(filas, tot, nPers) {
  if (!filas.length) return '';
  return html`<section class="card cap-hyac"><h2 class="card-title">Horas de capacitación por yacimiento <small class="muted">· ${nFiltrosAct() || buscar ? 'según los filtros' : 'total'}</small></h2>
    <div class="table-wrap"><table class="tbl tbl--compact" data-ord-tabla="cap-hyac">
      <thead><tr><th>Yacimiento</th><th class="num">Personas</th><th class="num">Capacitaciones</th><th class="num">Adicional competencias</th><th class="num">Total horas</th><th class="num hide-sm">Horas por persona</th></tr></thead>
      <tbody>${filas.map((g) => html`<tr><td>${g.grupo}</td><td class="num">${g.personas}</td><td class="num">${horas(g.capacitaciones)}</td><td class="num">${horas(g.adicional)}</td>
        <td class="num"><b>${horas(g.total)}</b></td><td class="num hide-sm">${g.personas ? nro(Math.round((g.total / g.personas) * 10) / 10) : '—'}</td></tr>`)}
        <tr class="cap-hyac-tot" data-ord-fijo><td>Total</td><td class="num">${nPers}</td><td class="num">${horas(tot.capacitaciones)}</td><td class="num">${horas(tot.adicional)}</td><td class="num"><b>${horas(tot.total)}</b></td><td class="hide-sm"></td></tr>
      </tbody></table></div>${tot.sinHoras ? html`<p class="muted small">${tot.sinHoras} asistencias en cursos sin horas cargadas no suman.</p>` : ''}</section>`;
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
  const acciones = staff ? html`<button type="button" class="btn btn--ghost" data-act="nuevo">Nuevo curso</button><label class="btn btn--ghost" title="Planillas de asistencia y notas o de seguimiento de participantes">Subir planillas<input type="file" id="cap-archivos" accept=".xlsx" multiple hidden></label>` : '';
  if (error || !cursos.length) {
    el.innerHTML = String(html`${mHead({ titulo: 'Capacitaciones', acciones })}<p class="vacio">${error ? 'No se pudieron leer las capacitaciones.' : 'Todavía no hay capacitaciones cargadas.'}</p>`);
    enlazar(el); return;
  }
  const nom = indiceNomina();
  const porId = new Map(cursos.map((c) => [c.id, c]));
  const partPorDni = new Map(participantes.map((p) => [p.dni, p]));
  const q = norm(buscar);
  // cursante con su curso, su estado visible y su lugar en la Nómina
  const filas = cursantes.map((c) => {
    const curso = porId.get(c.capacitacion_id); const n = nom.get(c.dni);
    const part = partPorDni.get(c.dni);
    return { ...c, curso, visible: estadoVisible(c, curso), n, yacimiento: n?.yacimiento || 'Sin dato', part,
      fuera: fueraDePrograma(curso, part), situacion: situacionPrograma(curso, part) };
  }).filter((c) => c.curso);
  const pasa = (c, salvo) => DIMS.every((d) => d === salvo || !filtros[d].size
    || filtros[d].has(valorDim(c, d)));
  const vis = filas.filter((c) => pasa(c) && (!q || norm([c.nombre, c.n?.sector, c.n?.yacimiento, funcionDe(c.n), c.curso.programa].join(' ')).includes(q)));
  const opciones = (d) => {
    const m = new Map();
    for (const c of filas.filter((x) => pasa(x, d))) {
      const v = valorDim(c, d);
      m.set(v, (m.get(v) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const calc = calcularPlan();
  const sillasTot = [...calc.sillas.values()].reduce((a, g) => ({ requeridas: a.requeridas + g.requeridas, cubiertas: a.cubiertas + g.cubiertas }), { requeridas: 0, cubiertas: 0 });
  const res = resumenCursantes(vis.map((c) => ({ ...c, estado: c.visible === 'aprobado' ? 'aprobado' : c.visible === 'desaprobado' ? 'desaprobado' : null })));
  const conResultado = res.aprobados + res.desaprobados;
  const personas = personasCapacitadas(vis, cursos);
  const hVis = horasDe(vis);
  const hSinCap = horasDe(vis.filter((x) => !esAdicional(x.curso))).sinHoras;
  const porYac = horasPorGrupo(vis);
  const sinFiltro = !nFiltrosAct() && !q;
  const ordenEsp = (c) => (c.tipo === 'competencias' ? ESPECIALIDADES.findIndex((e) => e.clave === c.especialidad) : 99);
  const cursosVis = cursos.filter((c) => vis.some((x) => x.capacitacion_id === c.id) || (sinFiltro && !cursantes.some((x) => x.capacitacion_id === c.id)))
    .sort((a, b) => ordenEsp(a) - ordenEsp(b) || String(a.fecha_inicio || '9').localeCompare(String(b.fecha_inicio || '9')));
  const nFiltros = DIMS.reduce((a, d) => a + filtros[d].size, 0);
  const chips = DIMS.flatMap((d) => [...filtros[d]].map((v) => [d, v]));

  el.innerHTML = String(html`
    ${mHead({ titulo: 'Capacitaciones', acciones })}
    <section class="m-barra">
      <label class="m-buscar">${icono('buscar')}<input type="search" id="cap-buscar" placeholder="Buscar por nombre, curso, sector o yacimiento" value="${buscar}"></label>
      ${multiSelectFilter({ dim: 'budget', label: 'Budget', options: opciones('budget').sort((a, b) => b[0].localeCompare(a[0])), selected: filtros.budget, allLabel: 'Todos', open: openMulti === 'budget', labelOf: (v) => (rangoBudget(v) ? `${v} · ${rangoBudget(v)}` : v) })}
      <button type="button" class="m-btn-filtros ${filtrosAbiertos ? 'is-on' : ''}" data-act="filtros" aria-expanded="${filtrosAbiertos}">${icono('filtro')} Filtros${nFiltros ? html`<b>${nFiltros}</b>` : ''}</button>
    </section>
    ${chips.length ? html`<div class="m-chips">${chips.map(([d, v]) => html`<button type="button" class="m-chip" data-filter="${d}" data-value="${v}">${v} <span aria-hidden="true">✕</span></button>`)}
      <button type="button" class="m-limpiar" data-act="limpiar">Limpiar todo</button></div>` : ''}
    <section class="m-panel ${filtrosAbiertos ? 'is-open' : ''}" ${filtrosAbiertos ? '' : raw('hidden')}>
      ${filterGroup({ dim: 'tipo', label: 'Tipo de curso', options: opciones('tipo'), selected: filtros.tipo, allLabel: 'Todos' })}
      <div class="cap-multis">
      ${multiSelectFilter({ dim: 'programa', label: 'Curso', options: opciones('programa'), selected: filtros.programa, allLabel: 'Todos', open: openMulti === 'programa', buscador: true, busqueda: busqMulti.programa || '' })}
      ${multiSelectFilter({ dim: 'funcion', label: 'Función', options: opciones('funcion'), selected: filtros.funcion, allLabel: 'Todas', open: openMulti === 'funcion', buscador: true, busqueda: busqMulti.funcion || '' })}
      </div>
      ${filterGroup({ dim: 'yacimiento', label: 'Yacimiento', options: opciones('yacimiento'), selected: filtros.yacimiento, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'sector', label: 'Sector / servicio', options: opciones('sector'), selected: filtros.sector, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'encuadre', label: 'Encuadre', options: opciones('encuadre'), selected: filtros.encuadre, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'nomina', label: 'Situación en la Nómina', options: opciones('nomina'), selected: filtros.nomina, allLabel: 'Todas' })}
      ${filterGroup({ dim: 'estado', label: 'Resultado', options: opciones('estado'), selected: filtros.estado, allLabel: 'Todos' })}
      ${filterGroup({ dim: 'situacion', label: 'Programa de la persona', options: opciones('situacion'), selected: filtros.situacion, allLabel: 'Todos' })}
    </section>
    ${tab === 'plan' || tab === 'personas' ? mKpis([
      { id: 'cap-avance', icono: 'cobertura', label: 'Avance del plan', valor: calc.plan.pct, sufijo: ' %', sub: `${calc.plan.terminados} de ${calc.plan.total} cursos terminados` },
      { id: 'cap-prog', icono: 'personas', label: 'Personas en programa', valor: calc.activos.length, sub: `${calc.activos.filter((p) => p.algunoCumplido).length} con algún curso cumplido` },
      { id: 'cap-aptos', icono: 'capacitaciones', label: 'Aptas para adicional', valor: calc.activos.filter((p) => p.apto).length, sub: 'todo su nivel cumplido' },
      { id: 'cap-horas', icono: 'reloj', label: `Horas plan ${YAC_PLAN}`, valor: horas(hVis.adicional), sub: nFiltrosAct() || buscar ? 'según los filtros' : 'cursos del adicional' },
      ...(sillasTot.requeridas ? [{ id: 'cap-sillas', icono: 'posiciones', label: `Sillas ${YAC_PLAN} capacitadas`, valor: sillasTot.cubiertas, sub: `de ${sillasTot.requeridas} · titular con curso cumplido` }] : []),
    ]) : mKpis([
      { id: 'cap-cursos', icono: 'capacitaciones', label: 'Cursos', valor: cursosVis.length, sub: `${new Set(cursosVis.map((c) => c.programa)).size} programas` },
      { id: 'cap-pers', icono: 'personas', label: 'Personas capacitadas', valor: personas.length, sub: `${personas.filter((p) => p.cursos.length > 1).length} con más de un curso` },
      { id: 'cap-aprob', icono: 'cobertura', label: 'Aprobados', valor: conResultado ? Math.round((res.aprobados / conResultado) * 100) : '—', sufijo: conResultado ? ' %' : '', sub: `${res.aprobados} de ${conResultado} con resultado` },
      { id: 'cap-asis', icono: 'reloj', label: 'Asistencia promedio', valor: res.asistencia == null ? '—' : pct(res.asistencia), sub: res.nota == null ? '' : `Nota promedio ${nro(res.nota)}` },
      { id: 'cap-horas-c', icono: 'reloj', label: 'Horas cursos', valor: horas(hVis.capacitaciones), sub: hSinCap ? `${hSinCap} asistencias sin horas cargadas` : `${new Set(vis.filter((x) => !esAdicional(x.curso)).map((x) => x.capacitacion_id)).size} cursos` },
      { id: 'cap-horas-a', icono: 'reloj', label: `Horas plan ${YAC_PLAN}`, valor: horas(hVis.adicional), sub: `${new Set(vis.filter((x) => esAdicional(x.curso)).map((x) => x.capacitacion_id)).size} cursos del adicional` },
    ])}
    <nav class="m-tabs" aria-label="Vistas de capacitaciones">
      ${[['plan', `Plan ${YAC_PLAN}`], ['cursos', 'Cursos'], ['personas', 'Avance por persona'], ['cursantes', 'Cursantes']].map(([k, l]) => html`<button type="button" class="m-tab ${tab === k ? 'is-on' : ''}" data-act="tab" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`)}
    </nav>
    <div class="m-cuerpo">
    ${tab === 'plan' ? vistaPlan(calc, new Set()) : ''}
    ${tab === 'personas' ? vistaPersonas(calc.personas.filter((p) => !q || norm([p.nombre, nom.get(p.dni)?.nombre, nom.get(p.dni)?.sector, nombreEsp(p.especialidad)].join(' ')).includes(q)), nom, staff) : ''}
    ${tab === 'cursantes' ? tablaHorasYac(porYac, hVis, personas.length) : ''}
    ${tab === 'cursos' ? [['Adicional competencias LT2E', cursosVis.filter((c) => esAdicional(c))], ['Capacitaciones', cursosVis.filter((c) => !esAdicional(c))]].filter(([, l]) => l.length).map(([titulo, lista]) => html`<section class="card"><h2 class="card-title">${titulo} <small class="muted">· ${lista.length} cursos · ${horas(horasDe(vis.filter((x) => lista.includes(x.curso))).total)} h</small></h2><div class="table-wrap"><table class="tbl tbl--compact cap-cursos" data-no-ordenar>
      <thead><tr><th>Curso</th><th class="hide-sm">Fechas</th><th class="num">Cursantes</th><th class="num">Aprobados</th><th class="num hide-sm">Asistencia</th><th class="num hide-sm">Nota</th>${staff ? html`<th></th>` : ''}</tr></thead>
      <tbody>${lista.map((c, i, cursosVis) => {
        const grupo = c.tipo === 'competencias' ? nombreEsp(c.especialidad) : 'Capacitaciones';
        const prev = i ? (cursosVis[i - 1].tipo === 'competencias' ? nombreEsp(cursosVis[i - 1].especialidad) : 'Capacitaciones') : null;
        const cs = vis.filter((x) => x.capacitacion_id === c.id);
        const r = resumenCursantes(cs.map((x) => ({ ...x, estado: ['aprobado', 'desaprobado'].includes(x.visible) ? x.visible : null })));
        const ab = abiertos.has(c.id);
        const enCurso = cs.some((x) => x.visible === 'en curso');
        return html`${grupo !== prev && c.tipo === 'competencias' ? html`<tr class="cap-grupo"><th colspan="7">${grupo}</th></tr>` : ''}<tr class="cap-fila ${ab ? 'is-open' : ''}" data-curso="${c.id}" tabindex="0" aria-expanded="${ab}">
            <td><span class="cap-caret">▸</span> <b>${nombreCurso(c)}</b><small class="muted cap-nota">${[c.lugar || c.area, c.horas != null ? `${nro(c.horas)} h` : '', estadoCurso(c, hoyISO()) === 'programado' ? 'programado' : enCurso ? 'en marcha' : ''].filter(Boolean).join(' · ')}</small></td>
            <td class="hide-sm">${fechas(c)}</td><td class="num">${r.n}</td>
            <td class="num">${r.aprobados + r.desaprobados ? `${r.aprobados} de ${r.aprobados + r.desaprobados}` : '—'}</td>
            <td class="num hide-sm">${pct(r.asistencia)}</td><td class="num hide-sm">${nro(r.nota)}</td>
            ${staff ? html`<td class="cap-acc"><button type="button" class="btn btn--ghost btn--sm" data-editar="${c.id}">Editar</button></td>` : ''}</tr>
          ${ab ? cs.map((x) => html`<tr class="cap-cursante" ${staff ? raw(`data-cursante="${x.id}"`) : ''} data-nom="${x.n?.id || ''}"><td>${x.n ? html`<button type="button" class="cap-nom" data-ir-nom="${x.n.id}" title="Ver en la Nómina">${x.nombre}</button>` : x.nombre}${x.fuera ? html` <span class="cap-fuera" title="Su programa: ${nombreEsp(x.part.especialidad)}">Fuera de su programa</span>` : ''}${x.n ? html` <small class="muted">${[funcionDe(x.n), x.n.yacimiento, x.n.sector].filter(Boolean).join(' · ')}</small>` : html` <small class="muted">no figura en la Nómina</small>`}</td>
            <td class="hide-sm">${x.fecha ? fmtDate(x.fecha) : ''}${x.dias > 1 ? html` <small class="muted">· ${x.dias} días</small>` : ''}</td><td></td><td class="num"><span class="dt-tag ${TONO[x.visible] || ''}">${ESTADO_TXT[x.visible]}</span></td>
            <td class="num hide-sm">${pct(x.asistencia)}</td><td class="num hide-sm">${nro(x.nota)}</td>${staff ? html`<td></td>` : ''}</tr>`) : ''}
          ${ab && staff ? html`<tr class="cap-cursante cap-agregar"><td colspan="7"><button type="button" class="btn btn--ghost btn--sm" data-agregar="${c.id}">+ Agregar cursante</button></td></tr>` : ''}`;
      })}</tbody></table></div></section>`) : ''}
    ${tab === 'cursantes' ? html`<section class="card m-lista">
      ${personas.length ? html`<div class="table-wrap"><table class="tbl tbl--tarjetas is-clickable">
        <thead><tr><th>Nombre</th><th>Función</th><th>Yac. · Sector</th><th>Capacitaciones</th><th>Adicional competencias</th><th class="num">Horas</th><th>Situación</th></tr></thead>
        <tbody>${personas.map((p) => { const n = nom.get(p.key); return html`<tr data-nom="${n?.id || ''}" tabindex="0">
          <td data-th="Nombre"><strong>${n?.nombre || p.nombre}</strong>${p.cursos.some((x) => x.fuera) ? html` <span class="cap-fuera">Fuera de su programa</span>` : ''}</td>
          <td data-th="Función">${funcionDe(n)}</td>
          <td data-th="Yac. · Sector">${n ? [n.yacimiento, n.sector].filter(Boolean).join(' · ') : ''}</td>
          ${[['Capacitaciones', p.cursos.filter((x) => !esAdicional(x.curso))], ['Adicional competencias', p.cursos.filter((x) => esAdicional(x.curso))]].map(([th, cs]) => html`<td data-th="${th}"><div class="cap-chips">${cs.map((x) => html`<span class="dt-tag ${TONO[x.visible] || ''} ${x.fuera ? 'cap-chip-fuera' : ''}" title="${ESTADO_TXT[x.visible]}${x.fuera ? ' · fuera de su programa' : ''}">${nombreCurso(x.curso)}</span>`)}</div></td>`)}
          <td data-th="Horas" class="num"><b>${horas(p.horas.total)}</b>${p.horas.capacitaciones && p.horas.adicional ? html`<small class="muted cap-h-det">${horas(p.horas.capacitaciones)} + ${horas(p.horas.adicional)} adic.</small>` : ''}${p.horas.sinHoras ? html`<small class="muted cap-h-det" title="Cursos sin horas cargadas">${p.horas.sinHoras} sin horas</small>` : ''}</td>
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
  el.oninput = (e) => {
    const b = e.target.closest('[data-multi-buscar]');
    if (!b) return;
    busqMulti[b.dataset.multiBuscar] = b.value;
    const q = norm(b.value);
    b.closest('.fmulti-pop').querySelectorAll('.fmulti-opt').forEach((o) => { o.hidden = !!q && !norm(o.textContent).includes(q); });
  };
  el.onchange = (e) => {
    const mo = e.target.closest('[data-multi-opt]');
    if (!mo) return;
    const d = mo.dataset.multiOpt;
    if (mo.checked) filtros[d].add(mo.value); else filtros[d].delete(mo.value);
    guardarFiltros(); openMulti = d; render(el);
    const bq = el.querySelector(`[data-multi-buscar="${d}"]`); if (bq) { bq.focus(); bq.setSelectionRange(bq.value.length, bq.value.length); }
  };
  el.onclick = async (e) => {
    const pr = e.target.closest('[data-multi-preset]');
    if (pr) { const d = pr.dataset.multiPreset; filtros[d] = new Set(pr.dataset.values ? JSON.parse(pr.dataset.values) : []); guardarFiltros(); openMulti = d; render(el); return; }
    const sm = e.target.closest('.fmulti-box > summary');
    if (sm) { e.preventDefault(); const box = sm.parentElement; const abrir = !box.open; el.querySelectorAll('.fmulti-box[open]').forEach((x) => { x.open = false; }); box.open = abrir; openMulti = abrir ? box.dataset.multi : null; if (abrir) box.querySelector('[data-multi-buscar]')?.focus(); return; }
    if (e.target.closest('.fmulti-pop')) return;
    if (openMulti) { openMulti = null; el.querySelectorAll('.fmulti-box[open]').forEach((d) => { d.open = false; }); }
    const f = e.target.closest('[data-filter]');
    if (f) { toggleFilter(filtros, f.dataset.filter, f.dataset.value); guardarFiltros(); render(el); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'filtros') { filtrosAbiertos = !filtrosAbiertos; render(el); return; }
    if (act === 'limpiar') { DIMS.forEach((d) => filtros[d].clear()); guardarFiltros(); render(el); return; }
    if (act === 'tab') { tab = e.target.closest('[data-tab]').dataset.tab; saveLocal(K + 'tab', tab); render(el); return; }
    if (act === 'nuevo') { editarCurso(); return; }
    if (act === 'agregar-part') { agregarParticipante(); return; }
    const per = e.target.closest('[data-persona]')?.dataset.persona;
    if (per) { const p = calcularPlan().personas.find((x) => x.dni === per); if (p) abrirPersonaPlan(p); return; }
    const ir = e.target.closest('[data-ir-curso]')?.dataset.irCurso;
    if (ir) { tab = 'cursos'; saveLocal(K + 'tab', tab); abiertos.add(ir); render(el); el.querySelector(`[data-curso="${ir}"]`)?.scrollIntoView({ block: 'center' }); return; }
    const ed = e.target.closest('[data-editar]')?.dataset.editar;
    if (ed) { editarCurso(cursos.find((x) => x.id === ed)); return; }
    const ag = e.target.closest('[data-agregar]')?.dataset.agregar;
    if (ag) { editarCursante(null, cursos.find((x) => x.id === ag)); return; }
    const irNom = e.target.closest('[data-ir-nom]')?.dataset.irNom;
    if (irNom) { (await import('./nomina.js')).abrirPersona(irNom); return; }
    const cu = e.target.closest('[data-cursante]')?.dataset.cursante;
    if (cu) { const x = cursantes.find((y) => String(y.id) === cu); if (x) editarCursante(x, cursos.find((y) => y.id === x.capacitacion_id)); return; }
    const nomId = e.target.closest('[data-nom]')?.dataset.nom;
    if (nomId) { (await import('./nomina.js')).abrirPersona(nomId); return; }
    const c = e.target.closest('[data-curso]')?.dataset.curso;
    if (c) { if (abiertos.has(c)) abiertos.delete(c); else abiertos.add(c); render(el); }
  };
  el.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-curso], tr[data-nom], tr[data-persona]')) { e.preventDefault(); e.target.click(); } };
}
