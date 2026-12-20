// Inicio en el celular: las secciones como íconos de aplicaciones, agrupadas,
// con el resumen del día arriba y los pendientes de la campanita en cada ícono.
import { html } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { state } from '../lib/store.js';
import { todayISO } from '../lib/format.js';
import { saludo, fechaLarga, nombreCorto, resumenRRHH, resumenSupervisor } from '../lib/resumenDia.js';
import { gruposInicio, numeritos, seccionesMenu } from '../lib/menu.js';
import { pendientesInicio } from '../components/paraHoy.js';
import { preingresoProgress } from '../components/ingreso.js';
import { clinicaCanon } from '../components/examen.js';
import { icono } from '../components/iconos.js';
import '../components/resumenDia.js'; // destinos de las tarjetas del resumen (data-resumen)
import '../styles/inicio.css';

const COLOR = { Cobertura: 'cob', Proceso: 'pro', Dotación: 'dot', Novedades: 'nov', Administración: 'adm' };
const NOMBRE = { dashboardpj: 'PJ', capacitaciones: 'Capacitación', revisar: 'Revisar' };

function resumen() {
  const hoy = todayISO();
  const xs = state.isStaff
    ? resumenRRHH({ candidates: state.candidates, positions: state.positions, evaluaciones: state.evaluaciones || [], hoy,
      faltaPre: (c) => preingresoProgress(c).missing.length > 0, clinica: clinicaCanon })
    : state.isEntrevistador && !state.canRead ? resumenSupervisor({ mis: state.misEntrevistas || [], sillas: state.misSillas || [], hoy }) : [];
  if (!xs.length) return '';
  const dia = fechaLarga(hoy);
  return html`<section class="ini-hoy" aria-label="Resumen del día"><span class="ini-hoy-tit">Hoy · ${dia}</span>
    <div class="ini-hoy-fila">${xs.map((it) => html`<button type="button" class="ini-hoy-it ${it.tono ? `ini-hoy-it--${it.tono}` : ''}" data-resumen="${it.k}"><b>${it.n}</b><span>${it.titulo}</span></button>`)}</div></section>`;
}

export function render(el) {
  const grupos = gruposInicio(seccionesMenu());
  const total = grupos.reduce((s, [, xs]) => s + xs.length, 0);
  const pocos = total <= 4; // supervisor o facilitador: pocos accesos, íconos grandes
  const nums = numeritos(pendientesInicio());
  const nombre = nombreCorto(state.session?.user?.email);
  const icn = (g, k, label) => html`<a class="ini-app" href="#/${k}">
    <span class="ini-tile ini-tile--${COLOR[g] || 'cob'}">${icono(k)}${nums[k] ? html`<b class="ini-n" aria-label="${nums[k]} pendientes">${nums[k] > 99 ? '99+' : nums[k]}</b>` : ''}</span>
    <span class="ini-lbl">${NOMBRE[k] || label}</span></a>`;
  el.innerHTML = String(html`<div class="ini">
    <header class="ini-cab"><small>Reclutamiento EFiS</small><h1>${saludo(new Date().getHours())}${nombre ? `, ${nombre}` : ''}</h1></header>
    ${resumen()}
    ${pocos
      ? html`<h2 class="ini-grupo">Mis accesos</h2><nav class="ini-grilla ini-grilla--grande">${grupos.flatMap(([g, xs]) => xs.map(([k, l]) => icn(g, k, l)))}</nav>`
      : grupos.map(([g, xs]) => html`<h2 class="ini-grupo">${g}</h2><nav class="ini-grilla" aria-label="${g}">${xs.map(([k, l]) => icn(g, k, l))}</nav>`)}
    <div class="ini-pie">
      <button type="button" class="btn btn--ghost btn--sm" data-act="pass">${icono('llave')} Mi contraseña</button>
      <button type="button" class="btn btn--ghost btn--sm" data-act="salir">${icono('salir')} Salir</button>
    </div>
  </div>`);
  el.querySelector('.ini-pie [data-act="salir"]')?.addEventListener('click', async () => { await sb.auth.signOut(); });
  el.querySelector('.ini-pie [data-act="pass"]')?.addEventListener('click', async () => (await import('./usuarios.js')).openChangePassword());
}
