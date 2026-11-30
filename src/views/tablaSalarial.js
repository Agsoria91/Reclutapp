// Entrevistas › Tabla salarial (solo RRHH): simulación del convenio 644/12 por vigencia.
// Solo muestra los valores cargados; se agregan con "Agregar valor". El buscador lleva a la
// fila de la categoría (o de las categorías de un puesto de convenio), como el "buscar" de Excel.
import { html } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { fmtDate, fmtMoney, todayISO, norm } from '../lib/format.js';
import { openDrawer, closeDrawer, toast } from '../components/ui.js';
import { mHead, mTabs } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';
import { DIAGRAMAS, vigenciaDe, ordenCategoria, TOLERANCIA } from '../lib/salarial.js';

let vigSel = null;
let buscar = '';
const numero = (v) => { const n = Number(String(v || '').replace(/[^\d]/g, '')); return n > 0 ? n : null; };
const TITULOS = [['II', 'Título II · Mantenimiento y Producción'], ['III', 'Título III · Servicios Especiales']];

// Coincidencias del buscador: categoría exacta (A, VII…) o puestos de convenio que contienen el texto
function coincidencias(q) {
  const t = norm(q);
  if (!t) return { claves: new Set(), puestos: [] };
  const claves = new Set();
  const cat = String(q).trim().toUpperCase().replace(/^CAT(EGORIA|EGORÍA)?\.?\s*/i, '');
  (state.tablaSalarial || []).forEach((r) => { if (r.categoria === cat) claves.add(`${r.titulo}|${r.categoria}`); });
  const puestos = t.length >= 3 ? (state.puestosConvenio || []).filter((p) => norm(p.puesto).includes(t)).slice(0, 8) : [];
  puestos.forEach((p) => claves.add(`${p.titulo}|${p.categoria}`));
  return { claves, puestos };
}

export function renderTablaSalarial(el, tab, tabs) {
  if (!state.isStaff) { el.innerHTML = String(mascot('empty', { title: 'Solo RRHH', text: 'Iniciá sesión con un usuario de RRHH.' })); return; }
  const tabla = state.tablaSalarial || [];
  const vigs = [...new Set(tabla.map((r) => r.vigencia))].sort().reverse();
  const actual = vigenciaDe(tabla, todayISO());
  const vig = vigs.includes(vigSel) ? vigSel : actual;
  const filas = tabla.filter((r) => r.vigencia === vig);
  const { claves, puestos } = coincidencias(buscar);

  const bloque = (t, nombre) => {
    const deT = filas.filter((r) => r.titulo === t);
    const cols = DIAGRAMAS.filter(([d]) => deT.some((r) => r.diagrama === d));
    const cats = [...new Set(deT.map((r) => r.categoria))].sort(ordenCategoria);
    if (!cats.length) return '';
    return html`<section class="card ts-card"><h2 class="card-title">${nombre}</h2>
      <div class="table-wrap"><table class="ts-tabla">
        <thead><tr><th>Cat.</th>${cols.map(([, l]) => html`<th class="num">${l}</th>`)}</tr></thead>
        <tbody>${cats.map((c) => { const k = `${t}|${c}`; return html`<tr data-ts-fila="${k}" class="${claves.has(k) ? 'is-hallada' : ''}">
          <th scope="row">${c}</th>${cols.map(([d]) => { const r = deT.find((x) => x.categoria === c && x.diagrama === d); return html`<td class="num">${r ? fmtMoney(r.bruto) : ''}</td>`; })}</tr>`; })}</tbody>
      </table></div></section>`;
  };

  el.innerHTML = String(html`
  ${mHead({ titulo: 'Entrevistas', sub: 'Tabla salarial · convenio 644/12', acciones: html`<button type="button" class="btn btn--primary btn--sm" data-ts-agregar>Agregar valor</button>` })}
  ${mTabs('entrevistas', tabs, tab)}
  <div class="m-cuerpo">
    <section class="card ts-barra">
      <label class="me-filtro"><span>Vigencia</span><select data-ts-vig>${vigs.length ? vigs.map((v) => html`<option value="${v}" ${v === vig ? html`selected` : ''}>${fmtDate(v)}${v === actual ? ' · vigente' : ''}</option>`) : html`<option>Sin cargar</option>`}</select></label>
      <input type="search" class="ev-buscar ts-buscar" placeholder="Buscar categoría o puesto de convenio (ej.: A, VII, electricista)" value="${buscar}" aria-label="Buscar">
      <button type="button" class="btn btn--sm" data-ts-nueva>Nueva vigencia</button>
      <small class="muted ts-nota">Bruto mensual · referencia ±${TOLERANCIA * 100}%</small>
      ${puestos.length ? html`<div class="ts-puestos">${puestos.map((p) => html`<button type="button" class="chip" data-ts-ir="${p.titulo}|${p.categoria}">${p.puesto} <b>${p.categoria}</b> <small>Tít. ${p.titulo}</small></button>`)}</div>` : ''}
      ${buscar && !claves.size ? html`<p class="muted small ts-puestos">Sin resultados para «${buscar}».</p>` : ''}
    </section>
    ${filas.length ? TITULOS.map(([t, n]) => bloque(t, n)) : mascot('empty', { compact: true, size: 110, text: 'Todavía no hay valores cargados.' })}
  </div>`);

  // lleva a la primera fila encontrada
  const primera = el.querySelector('tr.is-hallada');
  if (primera && buscar) primera.scrollIntoView({ block: 'center', behavior: 'smooth' });

  if (!el._tsBound) {
    el._tsBound = true;
    el.addEventListener('change', (e) => { if (e.target.matches('[data-ts-vig]')) { vigSel = e.target.value; renderTablaSalarial(el, tab, tabs); } });
    el.addEventListener('input', (e) => {
      if (!e.target.matches('.ts-buscar')) return;
      buscar = e.target.value; const pos = e.target.selectionStart;
      renderTablaSalarial(el, tab, tabs);
      const i = el.querySelector('.ts-buscar'); i?.focus(); i?.setSelectionRange(pos, pos);
    });
    el.addEventListener('click', (e) => {
      if (!el.querySelector('.ts-barra')) return;
      const ir = e.target.closest('[data-ts-ir]');
      if (ir) { el.querySelectorAll('tr.is-hallada').forEach((x) => x.classList.remove('is-hallada')); const f = el.querySelector(`tr[data-ts-fila="${CSS.escape(ir.dataset.tsIr)}"]`); if (f) { f.classList.add('is-hallada'); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else toast('Esa categoría todavía no tiene valores cargados.', 'info'); return; }
      if (e.target.closest('[data-ts-agregar]')) { agregarValor(vig, () => renderTablaSalarial(el, tab, tabs)); return; }
      if (e.target.closest('[data-ts-nueva]')) nuevaVigencia(vig, (v) => { vigSel = v; renderTablaSalarial(el, tab, tabs); });
    });
  }
}

// Agregar (o actualizar) un valor de la vigencia elegida
function agregarValor(vig, listo) {
  const hoy = todayISO();
  const root = openDrawer(html`<form id="ts-form" class="form-grid">
    <label class="field"><span>Vigencia</span><input name="vigencia" type="date" required value="${vig || hoy}"></label>
    <label class="field"><span>Título</span><select name="titulo" required>${TITULOS.map(([t, n]) => html`<option value="${t}">${n}</option>`)}</select></label>
    <label class="field"><span>Categoría</span><input name="categoria" required autocomplete="off" placeholder="A, B… o I, II…"></label>
    <label class="field"><span>Diagrama</span><select name="diagrama" required>${DIAGRAMAS.map(([d, l]) => html`<option value="${d}">${l}</option>`)}</select></label>
    <label class="field"><span>Bruto mensual</span><input name="bruto" required inputmode="numeric" autocomplete="off" placeholder="$"></label>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button type="submit" class="btn btn--primary">Guardar</button></div>
  </form>`, { title: 'Agregar valor a la tabla salarial' });
  root.querySelector('#ts-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const categoria = String(f.categoria.value).trim().toUpperCase();
    const bruto = numero(f.bruto.value);
    if (!bruto) { toast('Ingresá el bruto mensual.', 'error'); return; }
    if (f.titulo.value === 'II' && !/^[A-Z]$/.test(categoria)) { toast('En el Título II la categoría es una letra.', 'error'); return; }
    if (f.titulo.value === 'III' && !/^[IVXL]+$/.test(categoria)) { toast('En el Título III la categoría es un número romano.', 'error'); return; }
    const fila = { vigencia: f.vigencia.value, titulo: f.titulo.value, categoria, diagrama: f.diagrama.value, bruto };
    const existe = (state.tablaSalarial || []).find((r) => r.vigencia === fila.vigencia && r.titulo === fila.titulo && r.categoria === categoria && r.diagrama === fila.diagrama);
    const { error } = await sb.from('tabla_salarial').upsert(fila, { onConflict: 'vigencia,titulo,categoria,diagrama' });
    if (error) { toast(error.message, 'error'); return; }
    toast(existe ? `Valor actualizado: ${categoria} ${fmtMoney(bruto)}` : `Valor agregado: ${categoria} ${fmtMoney(bruto)}`, 'ok');
    vigSel = fila.vigencia;
    closeDrawer();
    await loadAll({ silent: true });
    listo();
  });
}

// Nueva vigencia (paritaria): copia los valores de la vigencia elegida para actualizarlos
function nuevaVigencia(desde, listo) {
  const root = openDrawer(html`<form id="tsv-form" class="form-grid">
    <label class="field"><span>Rige desde</span><input name="vigencia" type="date" required></label>
    <label class="field"><span>Aumento a aplicar (%)</span><input name="pct" inputmode="decimal" autocomplete="off" placeholder="0"></label>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button type="submit" class="btn btn--primary">Crear vigencia</button></div>
  </form>`, { title: `Nueva vigencia${desde ? ` · copia de ${fmtDate(desde)}` : ''}` });
  root.querySelector('#tsv-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nueva = e.target.vigencia.value;
    const pct = Number(String(e.target.pct.value || '0').replace(',', '.')) || 0;
    if ((state.tablaSalarial || []).some((r) => r.vigencia === nueva)) { toast('Ya existe una tabla con esa vigencia.', 'error'); return; }
    const filas = (state.tablaSalarial || []).filter((r) => r.vigencia === desde)
      .map(({ titulo, categoria, diagrama, bruto }) => ({ vigencia: nueva, titulo, categoria, diagrama, bruto: Math.round(Number(bruto) * (1 + pct / 100)) }));
    if (!filas.length) { toast('No hay valores para copiar.', 'error'); return; }
    const { error } = await sb.from('tabla_salarial').insert(filas);
    if (error) { toast(error.message, 'error'); return; }
    toast(`Vigencia ${fmtDate(nueva)} creada con ${filas.length} valores${pct ? ` (+${pct}%)` : ''}`, 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    listo(nueva);
  });
}
