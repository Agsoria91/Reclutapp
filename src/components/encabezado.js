// Encabezado compacto (vista de computadora, 15/12/2026): el título, la barra
// de búsqueda y filtros, el aviso de cumpleaños y los botones de acción van en
// una sola franja. Cada pantalla sigue dibujando sus piezas por separado
// (m-head, cumples, m-barra); acá se reacomodan apenas se dibujan, sin tocar
// cada vista. En celular el CSS las vuelve a apilar.
//
// Se mueve el nodo (no se copia), así conserva sus eventos. Si el foco estaba
// en el buscador, se devuelve con el cursor en el mismo lugar.

const CORTE = '.mk-grid, .m-tabs, .m-panel, table, .tabla-wrap';

function siguiente(head, selector) {
  for (let n = head.nextElementSibling; n; n = n.nextElementSibling) {
    if (n.matches(selector)) return n;
    if (n.matches(CORTE)) return null;
  }
  return null;
}

export function compactar(raiz) {
  const heads = raiz.querySelectorAll('.m-head:not(.m-head--compacta)');
  if (!heads.length) return;
  const act = document.activeElement;
  const sel = act && 'selectionStart' in act ? [act.selectionStart, act.selectionEnd] : null;
  let movido = false;
  heads.forEach((head) => {
    head.classList.add('m-head--compacta');
    const acciones = head.querySelector(':scope > .m-acciones');
    const titulo = head.firstElementChild;
    titulo?.classList.add('m-tit');
    const cumples = siguiente(head, '.cumples');
    const barra = siguiente(head, '.m-barra');
    if (cumples) { titulo?.after(cumples); movido = true; }
    if (barra) { head.insertBefore(barra, acciones || null); head.classList.add('m-head--barra'); movido = true; }
  });
  if (movido && act && act !== document.activeElement && act.isConnected) {
    act.focus({ preventScroll: true });
    try { if (sel) act.setSelectionRange(sel[0], sel[1]); } catch { /* campo sin selección */ }
  }
}

export function initEncabezado(raiz = document.body) {
  compactar(raiz);
  new MutationObserver(() => compactar(raiz)).observe(raiz, { childList: true, subtree: true });
}
