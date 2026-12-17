// Novedades › Control de recibos: se suben recibos de sueldo en PDF, se leen en el navegador (no se guardan)
// y se comparan las cantidades de los conceptos que salen del parte con las novedades del período del recibo.
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { toast } from './ui.js';
import { mKpis } from './moderno.js';
import { mascot } from './mascot.js';
import { alertaDia } from '../lib/horas.js';
import { renglones, leerRecibos, compararRecibo, personaDeRecibo, fmtN } from '../lib/recibo.js';
import { nombreMesMay, cargarPeriodo } from '../lib/novedadesDatos.js';
import { textoRango } from '../lib/periodoNov.js';
import { downloadXlsx } from '../lib/xlsx.js';
import '../views/recibos.css';

let items = []; // { id, archivo, recibo, periodo, persona, nom, comp, sin, error }
let abierto = null;
let leyendo = 0;
let sec = 0;
const dmyPunto = (s) => String(s || '').replace(/\./g, '/');
const dmy = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const dm = (f) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
const normDni = (v) => String(v || '').replace(/\D/g, '').replace(/^0+/, '');

async function procesar(files, lista, redibujar) {
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
  if (!pdfs.length) { toast('Elegí recibos en PDF', 'error'); return; }
  leyendo += pdfs.length; redibujar();
  const { fragmentosPdf } = await import('./leerArchivo.js');
  for (const f of pdfs) {
    try {
      const recibos = leerRecibos((await fragmentosPdf(f)).map((p) => renglones(p)));
      if (!recibos.length) items.push({ id: ++sec, archivo: f.name, error: 'No se reconoce el formato del recibo' });
      for (const r of recibos) {
        const it = { id: ++sec, archivo: f.name, recibo: r, periodo: r.periodo };
        it.nom = state.nomina.find((n) => r.dni && normDni(n.dni) === r.dni) || null;
        if (!r.periodo) it.error = 'No se pudo leer el mes del recibo';
        else if (!lista.some((x) => x.periodo === r.periodo)) it.sin = `${nombreMesMay(r.periodo)} no está cargado en Novedades`;
        else {
          const d = await cargarPeriodo(r.periodo);
          it.persona = personaDeRecibo(r, d.personal);
          if (!it.persona) it.sin = `No figura en el parte de ${nombreMesMay(r.periodo)}${it.nom?.fecha_ingreso ? ` · ingresó el ${dmy(it.nom.fecha_ingreso)}` : ''}`;
          else it.comp = compararRecibo(r, it.persona.dias, { encuadre: (it.nom || state.nomina.find((n) => n.id === it.persona.nomina_id))?.encuadre || 'PP' });
        }
        items = items.filter((x) => !(x.recibo && x.recibo.cuil === r.cuil && x.periodo === r.periodo)); // volver a subir el mismo recibo lo reemplaza
        items.push(it);
      }
    } catch (e) { console.error(e); items.push({ id: ++sec, archivo: f.name, error: 'No se pudo leer el PDF' }); }
    leyendo--; redibujar();
  }
  const orden = (x) => (x.error ? 3 : x.sin ? 2 : x.comp.veredicto === 'dif' ? 0 : x.comp.veredicto === 'revisar' ? 1 : 1.5);
  items.sort((a, b) => orden(a) - orden(b) || nombreDe(a).localeCompare(nombreDe(b), 'es'));
  if (abierto == null) abierto = items.find((x) => x.comp?.veredicto === 'dif')?.id ?? null;
  redibujar();
}

const nombreDe = (it) => it.persona?.nombre || it.nom?.nombre || it.recibo?.nombre || it.archivo;
const lugarDe = (it) => [it.persona?.yacimiento || it.nom?.yacimiento, it.persona?.sector || it.nom?.sector].filter(Boolean).join(' · ') || '—';
const mesRecibo = (it) => (it.recibo?.mes ? `${String(it.recibo.mes).padStart(2, '0')}/${it.recibo.anio}` : '—');
function resultado(it) {
  if (it.error) return html`<span class="pill pill--sm pill--neutral">No leído</span>`;
  if (it.sin) return html`<span class="pill pill--sm pill--orange">Sin comparar</span>`;
  const c = it.comp;
  if (c.veredicto === 'dif') return html`<span class="pill pill--sm pill--red">Con diferencias · ${c.difs}</span>`;
  if (c.veredicto === 'revisar') return html`<span class="pill pill--sm pill--orange">Para revisar · ${c.revisar}</span>`;
  return html`<span class="pill pill--sm pill--green">Bien liquidado</span>`;
}
const ESTADO = { ok: '✓ Coincide', mas: 'Paga de más', menos: 'Paga de menos', falta: 'Falta en el recibo', revisar: 'Revisar' };

function detalle(it) {
  const { comp: c, persona: p, recibo: r } = it;
  const cargados = p.dias.filter((d) => d.codigo).length;
  const al = p.dias.filter((d) => alertaDia(d)).length;
  return html`<tr class="rc-det"><td colspan="6">
    <div class="rc-cab">${r.categoria ? html`<span>Categoría <b>${r.categoria}</b></span>` : ''}${p.diagrama ? html`<span>Diagrama <b>${p.diagrama}</b></span>` : ''}${r.ceco ? html`<span>CECO <b>${r.ceco}</b></span>` : ''}
      <span>Parte: <b>${cargados} ${cargados === 1 ? 'día cargado' : 'días cargados'}</b>${al ? html`, <b class="nv-rojo">${al} ${al === 1 ? 'alerta' : 'alertas'}</b>` : ', sin alertas'}</span><span class="muted">${it.archivo}</span></div>
    <div class="rc-ver rc-ver--${c.veredicto}"><i>${c.veredicto === 'ok' ? '✓' : '!'}</i><div><b>${c.resumen.titulo}</b><p>${c.resumen.texto}</p></div></div>
    ${c.filas.length ? html`<div class="table-wrap"><table class="tbl tbl--compact rc-cmp" data-no-ordenar><thead><tr><th>Código</th><th>Concepto</th><th class="num">Recibo</th><th class="num">Novedades</th><th class="num">Diferencia</th><th>Estado</th><th>Lectura</th></tr></thead><tbody>
      ${c.filas.map((f) => html`<tr class="rc-${f.estado}"><td class="mono">${f.codRecibo}</td><td>${f.nombre}</td>
        <td class="num">${typeof f.recibo === 'string' ? f.recibo : fmtN(f.recibo)}</td><td class="num">${typeof f.novedades === 'string' ? f.novedades : fmtN(f.novedades)}</td>
        <td class="num rc-dif">${f.dif ? `${f.dif > 0 ? '+' : '−'}${fmtN(Math.abs(f.dif))}` : f.dif === 0 ? '0' : '—'}</td><td class="rc-est">${ESTADO[f.estado]}</td>
        <td class="rc-lec">${f.lectura}${f.estado !== 'ok' && f.dias.length ? html`<div class="rc-dias">${f.dias.map((d) => html`<span class="chip ${f.estado === 'falta' ? 'chip--warn' : ''}">${dm(d.fecha)}${d.v != null ? ` · ${fmtN(d.v)}${f.u}` : ''}</span>`)}</div>` : ''}</td></tr>`)}
    </tbody></table></div>` : ''}
    ${c.fijos.length ? html`<details class="rc-fijos"><summary>No salen del parte · ${c.fijos.length} conceptos (básico, zona, turno, adicionales, S.A.C., aportes y descuentos)</summary>
      <p>${c.fijos.map((x, i) => html`${i ? ' · ' : ''}<span class="mono">${x.codigo}</span> ${x.concepto}${x.cantidad != null ? ` (${fmtN(x.cantidad)})` : ''}`)}</p></details>` : ''}
  </td></tr>`;
}

export function vistaRecibos() {
  const comp = items.filter((x) => x.comp);
  const bien = comp.filter((x) => x.comp.veredicto === 'ok').length;
  const dif = comp.filter((x) => x.comp.veredicto !== 'ok');
  const nDif = dif.reduce((a, x) => a + x.comp.difs + x.comp.revisar, 0);
  const ctrl = comp.reduce((a, x) => a + x.comp.filas.length, 0);
  const okC = comp.reduce((a, x) => a + x.comp.ok, 0);
  const sin = items.filter((x) => !x.comp).length;
  const pers = [...new Set(items.map((x) => x.periodo).filter(Boolean))];
  return html`<section class="rc-drop" id="rc-zona"><span class="rc-ico">PDF</span><div><b>Subir recibos (PDF)</b> <span class="muted">· uno o varios</span></div>
      ${leyendo ? html`<span class="muted small">Leyendo ${leyendo}…</span>` : ''}
      ${items.length ? html`<button class="btn btn--ghost btn--sm" id="rc-limpiar">Limpiar</button>` : ''}
      <label class="btn btn--primary">Elegir archivos<input type="file" id="rc-file" accept="application/pdf,.pdf" multiple hidden></label></section>
    ${!items.length ? (leyendo ? mascot('loading', { compact: true, size: 90 }) : html`<p class="muted small vacio">Todavía no se subieron recibos.</p>`) : html`
    ${mKpis([{ icono: 'documento', label: 'Recibos leídos', valor: items.length, sub: pers.map(nombreMesMay).join(' · ') || '—' },
      { icono: 'revisar', label: 'Bien liquidados', valor: bien, sub: 'coincide todo', tono: bien ? 'ok' : '' },
      { icono: 'revisar', label: 'Con diferencias', valor: dif.length, sub: `${nDif} ${nDif === 1 ? 'concepto' : 'conceptos'}`, tono: dif.length ? 'alerta' : '' },
      { icono: 'personas', label: 'Sin comparar', valor: sin, sub: 'no figura en el parte o no se leyó', tono: sin ? 'aviso' : '' },
      { icono: 'reloj', label: 'Conceptos controlados', valor: ctrl, sub: `${okC} coinciden` }])}
    <section class="card"><div class="nv-cardh"><h2 class="card-title">Recibos${pers.length === 1 ? ` · ${nombreMesMay(pers[0])}` : ''} <small class="muted">${pers.length === 1 ? `· novedades del ${textoRango(pers[0])}` : ''}</small></h2>
      ${dif.length ? html`<button class="btn btn--sm btn--ghost" id="rc-excel">Descargar diferencias (Excel)</button>` : ''}</div>
    <div class="table-wrap"><table class="tbl rc-lista" data-no-ordenar><thead><tr><th>Persona</th><th>Legajo</th><th>Proyecto · sector</th><th>Recibo</th><th>Resultado</th><th>Lectura</th></tr></thead><tbody>
      ${items.map((it) => html`<tr class="rc-fila ${it.comp ? '' : 'is-sin'} ${abierto === it.id ? 'is-abierta' : ''}" ${it.comp ? html`data-rec="${it.id}" tabindex="0"` : ''}>
        <td><b>${nombreDe(it)}</b></td><td class="mono">${it.recibo?.legajo || ''}</td><td>${lugarDe(it)}</td><td>${mesRecibo(it)}</td><td>${resultado(it)}</td>
        <td class="rc-corta">${it.error || it.sin || it.comp.resumen.corto}</td></tr>
        ${abierto === it.id && it.comp ? detalle(it) : ''}`)}
    </tbody></table></div></section>`}`;
}

export function enlazarRecibos(el, { lista, redibujar }) {
  el.querySelector('#rc-file')?.addEventListener('change', (e) => { procesar([...e.target.files], lista, redibujar); e.target.value = ''; });
  const zona = el.querySelector('#rc-zona');
  if (zona) {
    zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('is-sobre'); };
    zona.ondragleave = () => zona.classList.remove('is-sobre');
    zona.ondrop = (e) => { e.preventDefault(); zona.classList.remove('is-sobre'); procesar([...(e.dataTransfer?.files || [])], lista, redibujar); };
  }
  el.querySelector('#rc-limpiar')?.addEventListener('click', () => { items = []; abierto = null; redibujar(); });
  el.querySelector('#rc-excel')?.addEventListener('click', exportar);
  el.querySelectorAll('[data-rec]').forEach((tr) => {
    const abrir = () => { const id = Number(tr.dataset.rec); abierto = abierto === id ? null : id; redibujar(); };
    tr.addEventListener('click', abrir);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } });
  });
}

function exportar() {
  const rows = [];
  for (const it of items.filter((x) => x.comp && x.comp.veredicto !== 'ok')) {
    for (const f of it.comp.filas.filter((x) => x.estado !== 'ok')) {
      rows.push([nombreDe(it), it.recibo.legajo, lugarDe(it), mesRecibo(it), f.codRecibo, f.nombre,
        typeof f.recibo === 'string' ? f.recibo : f.recibo ?? '', typeof f.novedades === 'string' ? f.novedades : f.novedades, f.dif ?? '', ESTADO[f.estado], f.lectura,
        f.dias.map((d) => `${dm(d.fecha)}${d.v != null ? ` ${fmtN(d.v)}${f.u}` : ''}`).join(', ')]);
    }
  }
  const pers = [...new Set(items.map((x) => x.periodo).filter(Boolean))];
  const cab = ['Persona', 'Legajo', 'Proyecto · sector', 'Recibo', 'Código', 'Concepto', 'Recibo (cantidad)', 'Novedades', 'Diferencia', 'Estado', 'Lectura', 'Días del parte'];
  downloadXlsx(`Control_recibos_${pers.join('_').replace(/-01/g, '') || 'recibos'}.xlsx`, [{ name: 'Diferencias', title: `Control de recibos · ${pers.map(nombreMesMay).join(' · ')}`, columns: cab.map((header) => ({ header })), rows }]);
}

