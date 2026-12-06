// Historial de novedades de una persona (todos los meses cargados): se ve en Novedades › Historial
// y en la ficha de la Nómina. Sin importes.
import '../views/novedades.css';
import { html } from '../lib/html.js';
import { nombreMesMay } from '../lib/novedadesDatos.js';

const TIPOS = { vacaciones: 'Vacaciones', mayor_funcion: 'Mayor función', guardias: 'Guardias', manejo: 'Horas de manejo', reclamo: 'Reclamo', sancion: 'Sanción' };
const n1 = (v) => { const x = Math.round((Number(v) || 0) * 10) / 10; return x ? String(x).replace('.', ',') : '0'; };
const suma = (ms, k) => ms.reduce((a, m) => a + (Number(m[k]) || 0), 0);

export function historialNovHtml({ meses = [], historial = [] }, { compacto = false } = {}) {
  if (!meses.length && !historial.length) return html`<p class="muted small vacio">Sin novedades cargadas.</p>`;
  const sanciones = historial.filter((h) => h.tipo === 'sancion').length;
  const bloques = [
    ['Meses con parte', meses.length, meses.length ? `${nombreMesMay(meses.at(-1).periodo)} a ${nombreMesMay(meses[0].periodo)}` : ''],
    ['Días trabajados', suma(meses, 'trabajados'), `${suma(meses, 'francos_trabajados')} francos trabajados`],
    ['Vacaciones', `${suma(meses, 'vacaciones')} días`, historial.filter((h) => h.tipo === 'vacaciones').map((h) => h.detalle).slice(0, 2).join(' · ')],
    ['Licencias', `${suma(meses, 'licencias')} días`, ''],
    ['Ausencias', suma(meses, 'ausencias'), suma(meses, 'ausencias') ? 'sin presentismo esos meses' : 'presentismo completo'],
    ['Horas extra', `${n1(suma(meses, 'h50') + suma(meses, 'h100'))} h`, `50 %: ${n1(suma(meses, 'h50'))} · 100 %: ${n1(suma(meses, 'h100'))} · noc.: ${n1(suma(meses, 'nocturnas'))}`],
    ['Guardias pasivas', `${n1(suma(meses, 'pasivas'))} días`, ''],
    ['Mayor función', `${n1(suma(meses, 'mayor_funcion'))} días`, historial.filter((h) => h.tipo === 'mayor_funcion').map((h) => h.detalle).slice(0, 1).join('')],
    ['Sanciones', sanciones, sanciones ? '' : 'sin registros'],
  ];
  return html`<div class="nv-bloques ${compacto ? 'nv-bloques--comp' : ''}">${bloques.map(([t, v, s]) => html`<div class="nv-bloque"><span>${t}</span><b>${v}</b>${s ? html`<small>${s}</small>` : ''}</div>`)}</div>
    ${meses.length ? html`<div class="table-wrap"><table class="tbl tbl--compact"><thead><tr><th>Mes</th><th>Cuadrilla</th><th>Diagrama</th><th class="num">Trab.</th><th class="num">Francos trab.</th><th class="num">Vac.</th><th class="num">Lic.</th><th class="num">Aus.</th><th class="num">Hs 50 %</th><th class="num">Hs 100 %</th><th class="num">Hs noc.</th><th class="num">Pasivas</th></tr></thead>
      <tbody>${meses.map((m) => html`<tr><td>${nombreMesMay(m.periodo)}</td><td>${m.cuadrilla || ''}</td><td>${[m.diagrama, m.turno].filter(Boolean).join(' · ')}</td><td class="num">${m.trabajados}</td><td class="num">${m.francos_trabajados || ''}</td>
        <td class="num">${m.vacaciones || ''}</td><td class="num">${m.licencias || ''}</td><td class="num">${m.ausencias ? html`<b class="nv-rojo">${m.ausencias}</b>` : ''}</td>
        <td class="num">${n1(m.h50)}</td><td class="num">${n1(m.h100)}</td><td class="num">${n1(m.nocturnas)}</td><td class="num">${Number(m.pasivas) ? n1(m.pasivas) : ''}</td></tr>`)}</tbody></table></div>` : ''}
    ${historial.length ? html`<h3 class="nv-sub">Registros</h3><ul class="nv-hist">${historial.map((h) => html`<li><span class="tag">${TIPOS[h.tipo] || h.tipo}</span> <b>${nombreMesMay(h.periodo)}</b> · ${h.detalle || ''}</li>`)}</ul>` : ''}`;
}
