// Caso de una silla en solo lectura para lectores (buscador y Posiciones).
// Todos los lectores ven la silla con su POS SAP; con el permiso Seguimiento se suma el proceso
// de la persona (caso_seguimiento: fechas, turno médico, ingreso y cuántos datos de pre-ingreso faltan).
// Nunca llegan DNI, teléfono, mail, sueldo, CV, evaluaciones ni el resultado médico.
import { html } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { fmtDate, fmtMonth } from '../lib/format.js';
import { hasPerson } from '../lib/kpis.js';
import { openDrawer, closeDrawer, stagePill, toast } from './ui.js';
import { lineaTiempoHtml } from './lineaTiempo.js';
import { mensajeError } from '../lib/errores.js';
import './caso.css';

const dato = (label, valor) => (valor ? html`<div class="cs-dato"><dt>${label}</dt><dd>${valor}</dd></div>` : '');

function silla(p) {
  return html`<dl class="cs-datos">
    ${dato('Etapa de la silla', stagePill(p.stage, { small: true }))}
    ${dato('Diagrama', [p.diagrama, p.turno].filter(Boolean).join(' · '))}
    ${dato('Encuadre', p.encuadre)}
    ${dato('Jefe directo', p.jefe_directo)}
    ${dato('Cobertura', p.tipo_cobertura)}
    ${dato('Procedencia', p.procedencia)}
    ${dato('Localidad', p.localidad)}
    ${dato('Mes objetivo', p.fecha_objetivo ? fmtMonth(p.fecha_objetivo) : '')}
    ${dato('Ingreso', p.fecha_ingreso ? fmtDate(p.fecha_ingreso) : p.ingreso_previsto ? `${fmtDate(p.ingreso_previsto)} · previsto` : '')}
  </dl>`;
}

function proceso(c) {
  if (!c) return html`<p class="muted small vacio">La persona no tiene ficha de candidato cargada.</p>`;
  const turno = c.epo ? [fmtDate(c.epo), c.turno_hora, [c.clinica, c.clinica_localidad].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : '';
  const falta = c.preingreso_faltan || 0;
  return html`${lineaTiempoHtml(c, { inicio: [c.en_entrevista, c.inicio_silla].filter(Boolean).sort()[0] || null })}
    <dl class="cs-datos">
      ${dato('Etapa del candidato', stagePill(c.stage, { small: true }))}
      ${dato('Turno médico', turno)}
      ${dato('Aptitud recibida', c.aptitud_recibida ? fmtDate(c.aptitud_recibida) : '')}
      ${dato('Datos de pre-ingreso', falta ? html`<span class="cs-falta">Faltan ${falta} de ${c.preingreso_total}</span>` : 'Completos')}
      ${dato('Baja', c.fecha_baja ? fmtDate(c.fecha_baja) : '')}
    </dl>`;
}

export async function abrirCaso(id) {
  const p = state.positions.find((x) => x.id === id);
  if (!p) return;
  const persona = hasPerson(p);
  const seguir = state.isSeguimiento && persona;
  const root = openDrawer(html`<div class="caso">
      <div class="cs-pos">
        <div><span class="cs-pos-l">POS SAP</span><strong class="cs-pos-n">${p.pos_sap || 'Sin POS'}</strong></div>
        ${p.pos_sap ? html`<button type="button" class="btn btn--ghost btn--sm" data-cs-copiar>Copiar</button>` : ''}
      </div>
      <section><h3 class="cs-tit">Silla</h3>${silla(p)}</section>
      ${seguir ? html`<section><h3 class="cs-tit">Proceso</h3><div data-cs-proceso><p class="muted small">Cargando…</p></div></section>` : ''}
      <div class="form-actions"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-cs-ver>Ver en Posiciones</button></div>
    </div>`,
  { wide: seguir, title: persona ? p.candidato_nombre : 'Silla vacante', sub: [p.puesto, p.sector, p.yacimiento].filter(Boolean).join(' · ') });

  root.querySelector('[data-cs-copiar]')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(p.pos_sap); toast('POS copiada', 'ok'); } catch { toast('No se pudo copiar', 'error'); }
  });
  root.querySelector('[data-cs-ver]').addEventListener('click', async () => {
    (await import('../views/posiciones.js')).buscarEnPosiciones(p.pos_sap || p.puesto);
    closeDrawer();
    if (location.hash === '#/posiciones') window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = '#/posiciones';
  });

  if (!seguir) return;
  const box = root.querySelector('[data-cs-proceso]');
  const { data, error } = await sb.rpc('caso_seguimiento', { p_position: id });
  if (!box.isConnected) return;
  box.innerHTML = String(error ? html`<p class="note">${mensajeError(error)}</p>` : proceso(data));
}
