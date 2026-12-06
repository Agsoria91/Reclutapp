// Ordenar tablas tocando el título de la columna (ascendente → descendente → orden original).
// Se aplica solo a las tablas de la app (table.tbl) y se recuerda por pantalla y tabla.
// Las filas de detalle (una sola celda que ocupa toda la fila) viajan pegadas a su fila.
import { valorOrden, comparar } from '../lib/orden.js';
import { loadLocal, saveLocal } from './ui.js';

const INTERACTIVO = 'a, button, input, select, textarea, label, [data-act], [data-filter]';
const cabecera = (t) => [...t.tHead.rows[0].cells];
const clave = (t) => `reclutapp.orden.${(location.hash || '#/').split('?')[0]}:${cabecera(t).map((th) => th.textContent.trim()).join('|')}`;

function celda(fila, col) {
  let i = 0;
  for (const c of fila.cells) { if (i === col) return c; i += c.colSpan || 1; if (i > col) return null; }
  return null;
}
function grupos(tbody) {
  const gs = [];
  for (const tr of tbody.rows) {
    const detalle = tr.cells.length === 1 && tr.cells[0].colSpan > 1;
    if (detalle && gs.length) gs[gs.length - 1].push(tr); else gs.push([tr]);
  }
  return gs;
}

function apta(t) {
  if (!t.tHead || t.tHead.rows.length !== 1 || t.tBodies.length !== 1) return false;
  const n = t.tHead.rows[0].cells.length;
  return n >= 2 && n <= 16 && t.tBodies[0].rows.length >= 2 && !t.closest('[data-no-ordenar]');
}

function ordenar(t, col, dir) {
  const tb = t.tBodies[0];
  const gs = grupos(tb);
  gs.forEach((g, i) => { if (g[0].dataset.ordI == null) g[0].dataset.ordI = String(i); });
  const val = (g) => { const c = celda(g[0], col); return c ? valorOrden(c.dataset.orden ?? c.textContent) : null; };
  const conValor = gs.map((g) => ({ g, v: dir ? val(g) : null, i: Number(g[0].dataset.ordI) }));
  const fijo = (x) => (x.g[0].hasAttribute('data-ord-fijo') || /\btotal/i.test(x.g[0].className) ? 1 : 0); // "Otros" y totales quedan al final
  conValor.sort((a, b) => fijo(a) - fijo(b) || (dir ? comparar(a.v, b.v, dir) : 0) || a.i - b.i);
  const frag = document.createDocumentFragment();
  conValor.forEach(({ g }) => g.forEach((tr) => frag.appendChild(tr)));
  tb.appendChild(frag);
  cabecera(t).forEach((th, i) => {
    if (!th.classList.contains('ordenable')) return;
    const s = i === col && dir ? (dir > 0 ? 'ascending' : 'descending') : 'none';
    th.setAttribute('aria-sort', s);
    th.classList.toggle('is-asc', s === 'ascending'); th.classList.toggle('is-desc', s === 'descending');
  });
}

function preparar(t) {
  t.dataset.ord = '1';
  if (!apta(t)) return;
  cabecera(t).forEach((th) => {
    if (th.querySelector(INTERACTIVO) || th.matches('[data-act], [data-filter]') || !th.textContent.trim()) return;
    th.classList.add('ordenable'); th.tabIndex = 0; th.setAttribute('aria-sort', 'none');
    th.title = th.title || 'Ordenar';
  });
  const guardado = loadLocal(clave(t), null);
  if (guardado && cabecera(t)[guardado.col]?.classList.contains('ordenable')) ordenar(t, guardado.col, guardado.dir);
}

function alternar(th) {
  const t = th.closest('table'); const col = cabecera(t).indexOf(th);
  const dir = th.classList.contains('is-asc') ? -1 : th.classList.contains('is-desc') ? 0 : 1;
  ordenar(t, col, dir);
  saveLocal(clave(t), dir ? { col, dir } : null);
}

let pendiente = false;
const revisar = () => { pendiente = false; document.querySelectorAll('table.tbl:not([data-ord])').forEach(preparar); };

export function initOrdenar() {
  new MutationObserver(() => { if (!pendiente) { pendiente = true; requestAnimationFrame(revisar); } }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', (e) => { const th = e.target.closest?.('th.ordenable'); if (th && !e.target.closest(INTERACTIVO)) alternar(th); });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('th.ordenable')) { e.preventDefault(); alternar(e.target); } });
  revisar();
}
