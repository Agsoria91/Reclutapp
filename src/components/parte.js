// Grilla del parte diario (persona × día) y editor de un día. La usan el Facilitador (Parte diario)
// y RRHH (Novedades). Nunca muestra importes.
import '../views/novedades.css';
import { html, raw } from '../lib/html.js';
import { sb } from '../lib/supabase.js';
import { openDrawer, closeDrawer, toast } from './ui.js';
import { aHoras, fmtHora, calcularDia, tipoCodigo, alertaDia, totalHoras, FT } from '../lib/horas.js';
import { proyectar } from '../lib/parteSector.js';
import { diasDelPeriodo } from '../lib/periodoNov.js';
import { feriado } from '../data/feriados.js';

const SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
// Días del período de novedades (mes calendario anterior al de liquidación). Se mantiene el nombre por compatibilidad.
export const diasDelMes = (periodo) => diasDelPeriodo(periodo);
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
// feriado (rojo) o no laborable (ámbar); 24/12 y 31/12 son no laborables todos los años
const tipoDia = (f) => { const x = feriado(f); if (x) return { tipo: x.tipo, nombre: x.nombre }; const md = f.slice(5); return md === '12-24' ? { tipo: 'no_laborable', nombre: 'Nochebuena' } : md === '12-31' ? { tipo: 'no_laborable', nombre: 'Fin de año' } : null; };
export const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const CLASE = { dia: 'D', noche: 'N', tarde: 'T', franco: 'F', ft: 'FT', vac: 'V', lic: 'X', relevo: 'D', vacio: '0' };
// horas trabajadas según el horario (ingreso/egreso y 2.º tramo)
const tramoH = (a, b) => (a == null || b == null || a === '' || b === '' ? 0 : ((Number(b) - Number(a)) % 24 + 24) % 24);
const duracion = (d) => Math.round((tramoH(d.ing, d.egr) + tramoH(d.ing2, d.egr2)) * 10) / 10;
const fechaDM = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const fmtN = (n) => (n ? String(r1(n)).replace('.', ',') : '');

export const leyenda = () => raw(`<div class="nv-ley">${[['D', 'Día'], ['N', 'Noche'], ['T', 'Tarde'], ['F', 'Franco'], ['FT', 'Franco trabajado'], ['V', 'Vacaciones'], ['X', 'Licencia / ausencia']].map(([k, t]) => `<span><i class="nv-k-${k}"></i>${t}</span>`).join('')}<span><i class="nv-al"></i>Alerta</span></div>`);

export function totalesPersona(p) {
  let trab = 0; let h50 = 0; let h100 = 0; let noc = 0;
  for (const d of p.dias || []) { if (d.ing != null) trab++; h50 += Number(d.h50) || 0; h100 += Number(d.h100) || 0; noc += (Number(d.noc) || 0) + (Number(d.noc50) || 0) + (Number(d.noc100) || 0); }
  return { trab, h50: r1(h50), h100: r1(h100), noc: r1(noc) };
}

// personas: [{ id, nombre, cuadrilla, diagrama, ingresante, fecha_ingreso, dias: [{ fecha, codigo, ing, egr, ... }] }]
// proyectar: los días sin cargar muestran, atenuado, el código esperado según el diagrama
// quincena: 0 = todo el período, 1 = del 1 al 15, 2 = del 16 a fin de mes
export function grilla(personas, periodo, { edit = false, quincena = 0, proyectar: proy = false } = {}) {
  const hoy = hoyISO();
  const dias = diasDelPeriodo(periodo).filter((x) => !quincena || x.quincena === quincena);
  // encabezado por mes: "Febrero 2025 · 1 al 28" (si el período abarca dos meses, un tramo por mes)
  const tramos = [];
  for (const x of dias) { const k = x.fecha.slice(0, 7); const t = tramos.at(-1); if (t?.k === k) { t.n++; t.hasta = x.d; } else tramos.push({ k, n: 1, desde: x.d, hasta: x.d }); }
  const cls = (x) => { const f = tipoDia(x.fecha); return [x.fecha === hoy && 'is-hoy', (x.sem === 'Dom' || x.sem === 'Sáb') && 'is-finde', f?.tipo === 'feriado' && 'is-feriado', f?.tipo === 'no_laborable' && 'is-nolab', x.primeroDelMes && x !== dias[0] && 'is-corte'].filter(Boolean).join(' '); };
  return html`<div class="nv-scroll"><table class="nv-g"><thead><tr class="nv-meses"><th class="nv-pers"></th>${tramos.map((t, i) => html`<th colspan="${t.n}" class="nv-mes ${i ? 'is-corte' : ''}">${MESES[Number(t.k.slice(5)) - 1]} ${t.k.slice(0, 4)} · ${t.desde} al ${t.hasta}</th>`)}<th colspan="4"></th></tr>
    <tr><th class="nv-pers">Persona</th>${dias.map((x) => html`<th class="${cls(x)}" title="${tipoDia(x.fecha)?.nombre || ''}">${x.d}<small>${x.sem}</small></th>`)}<th class="num">Días</th><th class="num">Hs 50 %</th><th class="num">Hs 100 %</th><th class="num">Hs noc.</th></tr></thead>
    <tbody>${personas.map((p) => {
      const porFecha = new Map((p.dias || []).map((d) => [d.fecha, d]));
      const t = totalesPersona(p);
      return html`<tr><th class="nv-pers" title="${p.nombre}"><b>${p.nombre}</b>${p.ingresante ? html`<span class="tag nv-ing">Ingresante</span>` : ''}${p.movido ? html`<span class="tag nv-mov" title="Movido el ${fechaDM(p.movido.desde)} desde ${p.movido.de}">movido ${fechaDM(p.movido.desde)}</span>` : ''}<small>${[p.cuadrilla, p.diagrama].filter(Boolean).join(' · ') || 'Sin cuadrilla'}</small></th>
        ${dias.map((x) => {
          const d = porFecha.get(x.fecha) || {};
          const al = alertaDia(d);
          const hs = duracion(d);
          const pr = proy && !d.codigo ? proyectar(p, x.fecha) : null;
          if (pr) return html`<td class="${x.primeroDelMes && x !== dias[0] ? 'is-corte' : ''}"><button type="button" class="nv-cel nv-k-${CLASE[tipoCodigo(pr)]} is-proy ${x.fecha === hoy ? 'is-hoy' : ''}" ${edit ? raw(`data-nv-dia="${p.id}|${x.fecha}"`) : raw('tabindex="-1"')} title="Sin cargar · según diagrama: ${pr}">${pr}</button></td>`;
          const tit = [d.codigo || 'Sin código', d.ing != null ? `${fmtHora(Number(d.ing))} a ${fmtHora(Number(d.egr))}` : '', d.ing2 != null ? `${fmtHora(Number(d.ing2))} a ${fmtHora(Number(d.egr2))}` : '', al].filter(Boolean).join(' · ');
          return html`<td class="${x.primeroDelMes && x !== dias[0] ? 'is-corte' : ''}"><button type="button" class="nv-cel nv-k-${CLASE[tipoCodigo(d.codigo)]} ${al ? 'is-al' : ''} ${x.fecha > hoy ? 'is-fut' : ''} ${x.fecha === hoy ? 'is-hoy' : ''}" ${edit ? raw(`data-nv-dia="${p.id}|${x.fecha}"`) : raw('tabindex="-1"')} title="${tit}">${d.codigo || ''}${hs ? html`<small>${fmtN(hs)}</small>` : ''}</button></td>`;
        })}
        <td class="num">${t.trab}</td><td class="num">${fmtN(t.h50)}</td><td class="num">${fmtN(t.h100)}</td><td class="num">${fmtN(t.noc)}</td></tr>`;
    })}</tbody></table></div>`;
}

const CODIGOS = [['D', 'Día'], ['N', 'Noche'], ['T', 'Tarde'], ['F', 'Franco'], ['FT', 'Franco trabajado'], ['V', 'Vacaciones'], ['LM', 'Lic. médica'], ['ART', 'ART'], ['AU', 'Ausente']];
const aTime = (v) => (v == null || v === '' ? '' : fmtHora(Number(v)));

// Editor de un día. persona: { id, nombre, cuadrilla, diagrama }; dia: fila existente o {}; onGuardado(diaNuevo)
export function abrirDia(persona, fecha, dia = {}, { onGuardado, soloLectura = false } = {}) {
  const sem = SEM[new Date(fecha + 'T12:00:00Z').getUTCDay()];
  const codigo = dia.codigo || '';
  const enLista = CODIGOS.some(([c]) => c === codigo);
  const root = openDrawer(html`<form class="form-grid nv-dia" id="nv-dia-form">
    <div class="field field--wide"><span>Código del día</span><div class="nv-codes">${CODIGOS.map(([c, t]) => html`<button type="button" class="nv-code ${c === codigo ? 'is-on' : ''}" data-cod="${c}" title="${t}">${t}${c !== t ? html`<small>${c}</small>` : ''}</button>`)}
      <input class="nv-cod-otro" name="codigo" value="${codigo}" maxlength="8" aria-label="Código" placeholder="Otro" ${enLista ? '' : raw('data-otro')}></div></div>
    <div class="field field--wide nv-ftpago" ${FT.has(codigo.toUpperCase()) ? '' : raw('hidden')}><span>Franco trabajado se paga</span><div class="nv-codes">
      <label class="nv-code-r"><input type="radio" name="ft_pago" value="100" ${dia.ft_pago !== '50' ? raw('checked') : ''}> Horas al 100 %</label>
      <label class="nv-code-r"><input type="radio" name="ft_pago" value="50" ${dia.ft_pago === '50' ? raw('checked') : ''}> Horas al 50 %</label></div></div>
    <label class="field"><span>Ingreso</span><input type="time" name="ing" value="${aTime(dia.ing)}"></label>
    <label class="field"><span>Egreso</span><input type="time" name="egr" value="${aTime(dia.egr)}"></label>
    <label class="field"><span>2.º tramo · ingreso</span><input type="time" name="ing2" value="${aTime(dia.ing2)}"></label>
    <label class="field"><span>2.º tramo · egreso</span><input type="time" name="egr2" value="${aTime(dia.egr2)}"></label>
    <div class="field field--wide nv-calc"><span>Horas</span><div id="nv-calc"></div></div>
    <label class="field"><span>Viandas</span><input type="number" name="vianda" min="0" max="5" step="1" value="${dia.vianda ?? ''}"></label>
    <label class="field"><span>Horas de viaje</span><input type="number" name="viaje" min="0" max="24" step="0.5" value="${dia.viaje ?? ''}"></label>
    <label class="field field--wide"><span>Observación</span><input name="observacion" value="${dia.observacion || ''}" maxlength="200"></label>
    ${soloLectura ? html`<p class="note field--wide">El período está cerrado.</p>` : ''}
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button>${soloLectura ? '' : html`<button class="btn btn--primary" type="submit">Guardar día</button>`}</div>
  </form>`, { title: persona.nombre, sub: `${sem} ${fecha.slice(8, 10)}/${fecha.slice(5, 7)} · ${persona.cuadrilla || 'Sin cuadrilla'} · ${persona.diagrama || 'sin diagrama'}` });
  const f = root.querySelector('#nv-dia-form');
  const leer = () => {
    const v = (n) => f[n].value;
    return { codigo: v('codigo').trim().toUpperCase(), ing: aHoras(v('ing')), egr: aHoras(v('egr')), ing2: aHoras(v('ing2')), egr2: aHoras(v('egr2')),
      ft_pago: FT.has(v('codigo').trim().toUpperCase()) ? (f.querySelector('[name=ft_pago]:checked')?.value || '100') : null,
      vianda: v('vianda') === '' ? null : Number(v('vianda')), viaje: v('viaje') === '' ? null : Number(v('viaje')), observacion: v('observacion').trim() };
  };
  const recalcular = () => {
    const d = leer();
    const h = calcularDia(d, { diagrama: persona.diagrama || '', diaSemana: sem });
    const tot = r1(totalHoras(h));
    const al = alertaDia(d);
    root.querySelector('#nv-calc').innerHTML = String(html`${tot ? html`<b>${fmtN(tot)} h</b> · comunes ${fmtN(h.h_dia) || 0} · al 50 % ${fmtN(h.h50) || 0} · al 100 % ${fmtN(h.h100) || 0} · nocturnas ${fmtN(h.noc + h.noc50 + h.noc100) || 0}` : 'Sin horario'}${al ? html`<em class="nv-rojo"> · ${al}</em>` : ''}`);
    root.querySelector('.nv-ftpago').hidden = !FT.has(d.codigo);
    root.querySelectorAll('[data-cod]').forEach((b) => b.classList.toggle('is-on', b.dataset.cod === d.codigo));
    return { ...d, ...h };
  };
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cod]'); if (!b) return;
    f.codigo.value = b.dataset.cod;
    if (['F', 'V', 'LM', 'ART', 'AU'].includes(b.dataset.cod)) { f.ing.value = ''; f.egr.value = ''; f.ing2.value = ''; f.egr2.value = ''; }
    f.codigo.dispatchEvent(new Event('input', { bubbles: true }));
  });
  f.addEventListener('input', recalcular);
  recalcular();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = recalcular();
    if ((d.ing == null) !== (d.egr == null) || (d.ing2 == null) !== (d.egr2 == null)) { toast('Completá ingreso y egreso de cada tramo', 'error'); return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    const p = { codigo: d.codigo, ing: d.ing, egr: d.egr, ing2: d.ing2, egr2: d.egr2, h_dia: d.h_dia || null, h50: d.h50 || null, h100: d.h100 || null, noc: d.noc || null, noc50: d.noc50 || null, noc100: d.noc100 || null,
      vianda: d.vianda, viaje: d.viaje, ft_pago: d.ft_pago, observacion: d.observacion };
    const { error } = await sb.rpc('guardar_dia', { p_personal: persona.id, p_fecha: fecha, p });
    btn.disabled = false;
    if (error) { toast(error.message, 'error'); return; }
    toast('Día guardado', 'ok', 1500);
    closeDrawer();
    onGuardado?.({ ...dia, ...p, personal_id: persona.id, fecha });
  });
  return root;
}

// Guarda varios días de una vez (Según ciclo / Copiar ayer). items: [{ persona, fecha, base }]
export async function guardarVarios(items) {
  let ok = 0;
  for (const { persona, fecha, base } of items) {
    const sem = SEM[new Date(fecha + 'T12:00:00Z').getUTCDay()];
    const h = calcularDia(base, { diagrama: persona.diagrama || '', diaSemana: sem });
    const p = { codigo: base.codigo, ing: base.ing, egr: base.egr, ing2: base.ing2, egr2: base.egr2, h_dia: h.h_dia || null, h50: h.h50 || null, h100: h.h100 || null, noc: h.noc || null, noc50: h.noc50 || null, noc100: h.noc100 || null,
      vianda: base.vianda ?? null, viaje: null, ft_pago: base.ft_pago || null, observacion: null };
    const { error } = await sb.rpc('guardar_dia', { p_personal: persona.id, p_fecha: fecha, p });
    if (error) throw error;
    const i = persona.dias.findIndex((x) => x.fecha === fecha);
    const nuevo = { ...p, personal_id: persona.id, fecha };
    if (i >= 0) persona.dias[i] = { ...persona.dias[i], ...nuevo }; else persona.dias.push(nuevo);
    ok++;
  }
  return ok;
}
