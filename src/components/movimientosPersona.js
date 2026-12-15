// Movimientos de una persona cargados por RRHH: cambio de yacimiento, sector o encuadre desde un mes.
// Impacta en la Nómina, la Evolución (gana sobre SAP), el parte desde ese mes y el historial de novedades.
// Se usa en la ficha de la Nómina, en el panel de la Evolución y en la ficha del candidato que ingresó.
import './historialDotacion.css';
import { html, raw } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { state, loadAll } from '../lib/store.js';
import { toast, confirmDialog } from './ui.js';
import { etiquetaMes } from '../lib/dotacion.js';
import { mesesCargados, olvidarMeses } from './historialDotacion.js';

export const CAMPOS_MOV = [['yacimiento', 'Yacimiento'], ['sector', 'Sector'], ['encuadre', 'Encuadre']];
const ORIGEN = { manual: 'Cargado a mano', nomina: 'Cambio en la Nómina', sap: 'Cambio de CECO en SAP' };
const dig = (v) => String(v || '').replace(/\D/g, '');
const mesHoy = () => `${new Date().toISOString().slice(0, 7)}-01`;

// Meses para elegir "desde": los cargados de SAP y hasta el mes en curso, del más nuevo al más viejo.
function mesesElegibles(cargados) {
  const s = new Set(cargados);
  const hoy = mesHoy();
  if (cargados.length) {
    let d = new Date(`${cargados.at(-1)}T00:00:00Z`);
    while (d.toISOString().slice(0, 10) < hoy) { d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); s.add(d.toISOString().slice(0, 10)); }
  } else s.add(hoy);
  return [...s].sort().reverse();
}

const valoresDe = (campo) => [...new Set((state.nomina || []).map((n) => n[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export async function montarMovimientos(box, dni, { alCambiar } = {}) {
  if (!box) return;
  const d = dig(dni);
  if (!d) { box.innerHTML = String(html`<p class="vacio">Sin DNI: no se pueden registrar movimientos.</p>`); return; }
  let editando = null; let abierto = false;
  const [{ data, error }, cargados] = await Promise.all([
    sb.from('dotacion_ajustes').select('id, campo, desde, valor, nota, origen').eq('dni', d).order('desde', { ascending: false }),
    mesesCargados().catch(() => []),
  ]);
  if (error) { box.textContent = error.message; return; }
  const lista = data || [];
  const meses = mesesElegibles(cargados);
  const pintar = () => {
    const e = editando;
    box.innerHTML = String(html`
      ${lista.length ? html`<ul class="mv-lista">${lista.map((a) => html`<li>
          <span><b>${CAMPOS_MOV.find(([k]) => k === a.campo)?.[1]}: ${a.valor}</b> desde ${etiquetaMes(a.desde)}
            <small class="muted">${[ORIGEN[a.origen], a.nota].filter(Boolean).join(' · ')}</small></span>
          <span class="mv-acc"><button type="button" class="btn btn--ghost btn--sm" data-mv-editar="${a.id}">Editar</button>
            <button type="button" class="btn btn--ghost btn--sm" data-mv-quitar="${a.id}">Quitar</button></span></li>`)}</ul>`
        : html`<p class="muted small">Sin movimientos cargados a mano.</p>`}
      ${abierto ? html`<form class="mv-form">
          <label>Dato<select name="campo">${CAMPOS_MOV.map(([k, l]) => html`<option value="${k}" ${raw(e?.campo === k ? 'selected' : '')}>${l}</option>`)}</select></label>
          <label>Nuevo valor<input name="valor" list="mv-valores" required value="${e?.valor || ''}" autocomplete="off"></label>
          <label>Desde<select name="desde">${meses.map((m) => html`<option value="${m}" ${raw(e && e.desde.slice(0, 10) === m ? 'selected' : '')}>${etiquetaMes(m)}</option>`)}</select></label>
          <label class="mv-nota">Motivo<input name="nota" value="${e?.nota || ''}" autocomplete="off"></label>
          <datalist id="mv-valores">${valoresDe(e?.campo || 'yacimiento').map((v) => html`<option value="${v}"></option>`)}</datalist>
          <div class="mv-botones"><button type="button" class="btn btn--ghost btn--sm" data-mv="cancelar">Cancelar</button>
            <button type="submit" class="btn btn--primary btn--sm">${e ? 'Guardar' : 'Registrar'}</button></div>
        </form>` : html`<button type="button" class="btn btn--ghost btn--sm" data-mv="nuevo">Registrar movimiento</button>`}`);
    const form = box.querySelector('.mv-form');
    if (!form) return;
    form.campo.addEventListener('change', () => {
      const dl = box.querySelector('#mv-valores');
      dl.replaceChildren(...valoresDe(form.campo.value).map((v) => Object.assign(document.createElement('option'), { value: v })));
    });
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = form.querySelector('button[type=submit]'); b.disabled = true;
      // si cambió el dato o el mes, el movimiento anterior se reemplaza
      if (e && (e.campo !== form.campo.value || e.desde.slice(0, 10) !== form.desde.value)) {
        const q = await sb.rpc('quitar_ajuste_dotacion', { p_id: e.id });
        if (q.error) { b.disabled = false; toast(q.error, 'error'); return; }
      }
      const { error: e2 } = await sb.rpc('ajustar_dotacion', { p_dni: d, p_campo: form.campo.value, p_valor: form.valor.value, p_desde: form.desde.value, p_nota: form.nota.value || null });
      b.disabled = false;
      if (e2) { toast(e2, 'error'); return; }
      toast(e ? 'Movimiento actualizado.' : 'Movimiento registrado.', 'ok');
      listo();
    });
  };
  const listo = () => { olvidarMeses(); loadAll({ silent: true }); alCambiar?.(); montarMovimientos(box, d, { alCambiar }); };
  box.onclick = async (ev) => {
    const t = ev.target.closest('[data-mv],[data-mv-editar],[data-mv-quitar]'); if (!t) return;
    if (t.dataset.mv === 'nuevo') { abierto = true; editando = null; pintar(); box.querySelector('input[name=valor]')?.focus(); return; }
    if (t.dataset.mv === 'cancelar') { abierto = false; editando = null; pintar(); return; }
    if (t.dataset.mvEditar) { editando = lista.find((a) => String(a.id) === t.dataset.mvEditar); abierto = true; pintar(); return; }
    if (t.dataset.mvQuitar) {
      if (!(await confirmDialog('¿Quitar este movimiento? La Evolución vuelve a tomar el dato de SAP; la Nómina queda como está.', { ok: 'Quitar', danger: true }))) return;
      const { error: e3 } = await sb.rpc('quitar_ajuste_dotacion', { p_id: Number(t.dataset.mvQuitar) });
      if (e3) { toast(e3, 'error'); return; }
      toast('Movimiento quitado.', 'ok'); listo();
    }
  };
  pintar();
}
