// Entrevistas › Centro de control (solo RRHH): recomendaciones para auditar y desempeño
// de cada entrevistador (entrevistados de su alcance, devoluciones, calidad y tiempos).
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { daysBetween } from '../lib/format.js';
import { mHead, mKpis, mTabs } from '../components/moderno.js';
import { mascot } from '../components/mascot.js';
import { stagePill } from '../components/ui.js';
import { puntajeGrupo, tieneEvaluacion, completa, enAlcance, esperaVencida, diasEnEspera, ESPERA_DIAS } from '../lib/evaluacion.js';
import { DIAGRAMAS, vigenciaDe, ordenCategoria, TOLERANCIA } from '../lib/salarial.js';
import { fmtDate } from '../lib/format.js';
import { todayISO, fmtMoney } from '../lib/format.js';
import { sb } from '../lib/supabase.js';
import { loadAll } from '../lib/store.js';
import { toast } from '../components/ui.js';
import { barraPuntaje, tarjetaEval } from '../components/evaluacion.js';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const prom = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export function indicadoresEntrevistadores() {
  const evs = (state.evaluaciones || []).filter(tieneEvaluacion);
  const cById = new Map(state.candidates.map((c) => [c.id, c]));
  const filas = (state.entrevistadores || []).map((e) => {
    const propias = evs.filter((ev) => ev.evaluador_email === e.email);
    const conEval = new Set(propias.map((ev) => ev.candidate_id));
    const entrevistados = state.candidates.filter((c) => enAlcance(c, e) && c.en_entrevista);
    return fila(e.nombre || e.email, 'Entrevistador', [e.sectores, e.subsectores, e.yacimientos].filter((x) => x?.length).map((x) => x.join(', ')).join(' · '),
      propias, entrevistados.length, entrevistados.filter((c) => !conEval.has(c.id)).length, cById);
  });
  // RRHH (sin alcance: solo sus devoluciones)
  const rrhh = new Map();
  for (const ev of evs.filter((x) => x.rol === 'rrhh')) { const k = ev.evaluador_email || ev.evaluador; if (!rrhh.has(k)) rrhh.set(k, []); rrhh.get(k).push(ev); }
  for (const lista of rrhh.values()) filas.push(fila(lista[0].evaluador_nombre || 'RRHH', 'RRHH', '', lista, null, null, cById));
  return filas.sort((a, b) => (b.devoluciones - a.devoluciones) || a.nombre.localeCompare(b.nombre, 'es'));
}

function fila(nombre, rol, alcance, propias, entrevistados, sinDevolucion, cById) {
  const dias = propias.map((ev) => { const c = cById.get(ev.candidate_id); return c?.en_entrevista && ev.fecha >= c.en_entrevista ? daysBetween(c.en_entrevista, ev.fecha) : null; }).filter((d) => d != null);
  return {
    nombre, rol, alcance, entrevistados, sinDevolucion, devoluciones: propias.length,
    calidad: pct(propias.filter(completa).length, propias.length), p: puntajeGrupo(propias), dias: prom(dias),
    pendientes: propias.filter((ev) => ev.revision === 'pendiente').length,
    confirmadas: propias.filter((ev) => ev.revision === 'confirmada').length,
    noConfirmadas: propias.filter((ev) => ev.revision === 'desestimada').length,
  };
}

export const pendientesRevision = () => (state.evaluaciones || []).filter((ev) => ev.revision === 'pendiente');

export function renderControl(el, tab, tabs) {
  const pend = pendientesRevision().sort((a, b) => String(a.updated_at || a.fecha).localeCompare(String(b.updated_at || b.fecha)));
  const filas = indicadoresEntrevistadores();
  const cById = new Map(state.candidates.map((c) => [c.id, c]));
  const devol = filas.filter((f) => f.rol === 'Entrevistador').reduce((s, f) => s + f.devoluciones, 0);
  const sinDev = filas.reduce((s, f) => s + (f.sinDevolucion || 0), 0);

  el.innerHTML = String(html`
  ${mHead({ titulo: 'Entrevistas', sub: 'Centro de control' })}
  ${mKpis([
    { icono: 'reloj', label: 'Para revisar', valor: pend.length, id: 'cc-pend', tono: pend.length ? 'aviso' : '', sub: 'recomendaciones de entrevistadores' },
    { icono: 'usuarios', label: 'Entrevistadores', valor: (state.entrevistadores || []).length, id: 'cc-ent', sub: 'con usuario activo' },
    { icono: 'entrevistas', label: 'Devoluciones', valor: devol, id: 'cc-dev', tono: 'ok', sub: 'evaluaciones cargadas' },
    { icono: 'documento', label: 'Sin devolución', valor: sinDev, id: 'cc-sin', tono: sinDev ? 'alerta' : '', sub: 'entrevistados sin evaluación del entrevistador' },
  ])}
  ${mTabs('entrevistas', tabs, tab)}
  <div class="m-cuerpo">
    <section class="card"><h2 class="card-title">Recomendaciones para revisar <small class="muted">${pend.length}</small></h2>
      ${pend.length ? html`<div class="cc-revisar">${pend.map((ev) => { const c = cById.get(ev.candidate_id); return html`<div class="cc-item">
        <div class="cc-cand"><button type="button" class="link-btn" data-cc-cand="${ev.candidate_id}"><b>${c?.nombre || 'Candidato'}</b></button>
          <small class="muted block">${[c?.posicion, c?.subsector || c?.servicio, c?.area].filter(Boolean).join(' · ')}</small>${c ? stagePill(c.stage, { small: true }) : ''}</div>
        ${tarjetaEval(ev, { auditar: true })}</div>`; })}</div>`
      : html`<p class="muted">No hay recomendaciones pendientes.</p>`}
    </section>
    ${(() => { const refs = (state.evaluaciones || []).filter((ev) => ev.referido_estado === 'pendiente'); return refs.length ? html`<section class="card"><h2 class="card-title">Referidos a otro sector <small class="muted">${refs.length}</small></h2>
      <div class="cc-revisar">${refs.map((ev) => { const c = cById.get(ev.candidate_id); return html`<div class="cc-item">
        <div class="cc-cand"><button type="button" class="link-btn" data-cc-cand="${ev.candidate_id}"><b>${c?.nombre || 'Candidato'}</b></button>
          <small class="muted block">${[c?.posicion, c?.subsector || c?.servicio, c?.area].filter(Boolean).join(' · ')}</small>${c ? stagePill(c.stage, { small: true }) : ''}</div>
        ${tarjetaEval(ev, { auditar: true })}</div>`; })}</div></section>` : ''; })()}
    ${(() => { const hoy = todayISO(); const xs = (state.evaluaciones || []).filter((ev) => ev.rol === 'entrevistador' && esperaVencida(ev, hoy) && ['cv_recibido', 'entrevista'].includes(cById.get(ev.candidate_id)?.stage))
        .sort((a, b) => diasEnEspera(b, hoy) - diasEnEspera(a, hoy));
      return xs.length ? html`<section class="card"><h2 class="card-title">En espera hace más de ${ESPERA_DIAS} días <small class="muted">${xs.length}</small></h2>
        <ul class="user-list">${xs.map((ev) => { const c = cById.get(ev.candidate_id); return html`<li>
          <span><button type="button" class="link-btn" data-cc-cand="${ev.candidate_id}"><b>${c?.nombre || 'Candidato'}</b></button>
            <small class="muted block">${[c?.posicion, c?.subsector || c?.servicio, c?.area].filter(Boolean).join(' · ')} · ${ev.evaluador_nombre || 'Entrevistador'}</small></span>
          <span class="ev-espera-dias is-vencida">hace ${diasEnEspera(ev, hoy)} días</span></li>`; })}</ul></section>` : ''; })()}
    <section class="card"><h2 class="card-title">Desempeño por entrevistador</h2>
      ${filas.length ? html`<div class="table-wrap"><table class="tbl">
        <thead><tr><th>Entrevistador</th><th class="num">Entrevistados</th><th class="num">Devoluciones</th><th class="num">Sin devolución</th><th class="num" title="Evaluaciones con las 4 habilidades, categoría y comentario">Calidad</th><th>Puntaje promedio</th><th class="num">Días de devolución</th><th class="num">Para revisar</th><th class="num hide-sm">Confirmadas</th><th class="num hide-sm">No confirmadas</th></tr></thead>
        <tbody>${filas.map((f) => html`<tr>
          <td><strong>${f.nombre}</strong><small class="muted block">${f.rol}${f.alcance ? ` · ${f.alcance}` : ''}</small></td>
          <td class="num">${f.entrevistados ?? '—'}</td><td class="num">${f.devoluciones}</td><td class="num">${f.sinDevolucion ?? '—'}</td>
          <td class="num">${f.calidad == null ? '—' : f.calidad + '%'}</td><td>${barraPuntaje(f.p, { chica: true })}</td>
          <td class="num">${f.dias ?? '—'}</td><td class="num">${f.pendientes}</td><td class="num hide-sm">${f.confirmadas}</td><td class="num hide-sm">${f.noConfirmadas}</td>
        </tr>`)}</tbody></table></div>`
      : mascot('empty', { compact: true, size: 110, text: 'Todavía no hay entrevistadores ni evaluaciones.' })}
    </section>
    ${tablaSalarialCard()}
  </div>`);

  if (!el._ccBound) {
    el._ccBound = true;
    el.addEventListener('submit', async (e) => {
      const f = e.target.closest('[data-ts-form]');
      if (!f) return;
      e.preventDefault();
      await guardarTabla(f);
      renderControl(el, tab, tabs);
    });
    el.addEventListener('change', (e) => {
      if (e.target.matches('[data-ts-vig]')) { vigSel = e.target.value; renderControl(el, tab, tabs); }
    });
    el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ts-addcat]')) {
        const f = e.target.closest('form'); const t = f.ts_tit.value; const c = String(f.ts_cat.value || '').trim().toUpperCase();
        if (!c) { toast('Escribí la categoría (letra para el Título II, número romano para el III).', 'error'); return; }
        extraCats.push([t, c]); renderControl(el, tab, tabs); return;
      }
      if (e.target.closest('[data-ts-nueva]')) { await nuevaVigencia(e.target.closest('form')); renderControl(el, tab, tabs); }
    });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-cc-cand]');
      if (b) (await import('./candidatos.js')).openCandidate(b.dataset.ccCand, { pane: 'evaluacion' });
    });
  }
}


// ---------------------------------------------------------------------------
// Tabla salarial (convenio 644/12): bruto mensual por categoría y diagrama, por vigencia (paritaria)
// ---------------------------------------------------------------------------
let vigSel = null;
const extraCats = [];
const numero = (v) => { const n = Number(String(v || '').replace(/[^\d]/g, '')); return n > 0 ? n : null; };

function categoriasDe(titulo, vig) {
  const set = new Set([...(state.puestosConvenio || []).filter((p) => p.titulo === titulo).map((p) => p.categoria),
    ...(state.tablaSalarial || []).filter((r) => r.titulo === titulo && r.vigencia === vig).map((r) => r.categoria),
    ...extraCats.filter(([t]) => t === titulo).map(([, c]) => c)]);
  return [...set].sort(ordenCategoria);
}

function tablaSalarialCard() {
  const tabla = state.tablaSalarial || [];
  const vigs = [...new Set(tabla.map((r) => r.vigencia))].sort().reverse();
  const actual = vigenciaDe(tabla, todayISO());
  const vig = vigs.includes(vigSel) ? vigSel : actual;
  const valor = (t, c, d) => tabla.find((r) => r.vigencia === vig && r.titulo === t && r.categoria === c && r.diagrama === d)?.bruto;
  const bloque = (t, nombre) => html`<tbody><tr class="ts-tit"><th colspan="${DIAGRAMAS.length + 1}">${nombre}</th></tr>
    ${categoriasDe(t, vig).map((c) => html`<tr><th scope="row">${c}</th>${DIAGRAMAS.map(([d]) => { const v = valor(t, c, d); return html`<td><input name="${t}|${c}|${d}" inputmode="numeric" value="${v ? fmtMoney(v) : ''}" aria-label="${c} ${d}" autocomplete="off"></td>`; })}</tr>`)}</tbody>`;
  return html`<section class="card"><h2 class="card-title">Tabla salarial · convenio 644/12 <small class="muted">bruto mensual por diagrama · referencia ±${TOLERANCIA * 100}%</small></h2>
    <form data-ts-form class="ts-form">
      <div class="ts-barra">
        <label class="me-filtro"><span>Vigencia</span><select data-ts-vig>${vigs.length ? vigs.map((v) => html`<option value="${v}" ${v === vig ? html`selected` : ''}>${fmtDate(v)}${v === actual ? ' (vigente)' : ''}</option>`) : html`<option>Sin cargar</option>`}</select></label>
        <label class="me-filtro"><span>Nueva vigencia (paritaria)</span><input type="date" name="ts_nueva"></label>
        <button type="button" class="btn btn--sm" data-ts-nueva>Crear con los valores actuales</button>
        <span class="spacer"></span>
        <label class="me-filtro"><span>Título</span><select name="ts_tit"><option value="II">II · letras</option><option value="III">III · romanos</option></select></label>
        <label class="me-filtro"><span>Categoría</span><input name="ts_cat" size="5" autocomplete="off"></label>
        <button type="button" class="btn btn--sm" data-ts-addcat>Agregar categoría</button>
      </div>
      <div class="table-wrap"><table class="ts-tabla">
        <thead><tr><th>Categoría</th>${DIAGRAMAS.map(([, l]) => html`<th>${l}</th>`)}</tr></thead>
        ${bloque('II', 'Título II · Mantenimiento y Producción (letras)')}
        ${bloque('III', 'Título III · Servicios Especiales (números romanos)')}
      </table></div>
      <input type="hidden" name="ts_vig" value="${vig || ''}">
      <div class="form-actions"><span class="spacer"></span><button type="submit" class="btn btn--primary btn--sm" ${vig ? '' : html`disabled`}>Guardar tabla</button></div>
    </form></section>`;
}

async function guardarTabla(f) {
  const vig = f.ts_vig.value;
  if (!vig) return;
  const filas = []; const borrar = [];
  for (const el of f.querySelectorAll('input[name*="|"]')) {
    const [titulo, categoria, diagrama] = el.name.split('|');
    const bruto = numero(el.value);
    const existe = (state.tablaSalarial || []).some((r) => r.vigencia === vig && r.titulo === titulo && r.categoria === categoria && r.diagrama === diagrama);
    if (bruto) filas.push({ vigencia: vig, titulo, categoria, diagrama, bruto });
    else if (existe) borrar.push({ titulo, categoria, diagrama });
  }
  if (filas.length) { const { error } = await sb.from('tabla_salarial').upsert(filas, { onConflict: 'vigencia,titulo,categoria,diagrama' }); if (error) { toast(error.message, 'error'); return; } }
  for (const b of borrar) { const { error } = await sb.from('tabla_salarial').delete().match({ vigencia: vig, ...b }); if (error) { toast(error.message, 'error'); return; } }
  toast('Tabla salarial guardada', 'ok');
  await loadAll({ silent: true });
}

async function nuevaVigencia(f) {
  const nueva = f.ts_nueva.value; const desde = f.ts_vig.value;
  if (!nueva) { toast('Elegí la fecha desde la que rige la nueva tabla.', 'error'); return; }
  if ((state.tablaSalarial || []).some((r) => r.vigencia === nueva)) { toast('Ya existe una tabla con esa vigencia.', 'error'); return; }
  const filas = (state.tablaSalarial || []).filter((r) => r.vigencia === desde).map(({ titulo, categoria, diagrama, bruto }) => ({ vigencia: nueva, titulo, categoria, diagrama, bruto }));
  if (!filas.length) { toast('No hay valores para copiar.', 'error'); return; }
  const { error } = await sb.from('tabla_salarial').insert(filas);
  if (error) { toast(error.message, 'error'); return; }
  vigSel = nueva;
  toast(`Vigencia ${fmtDate(nueva)} creada: actualizá los valores y guardá`, 'ok');
  await loadAll({ silent: true });
}
