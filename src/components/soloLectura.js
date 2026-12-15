// Solo lectura (OT): recorre las mismas pantallas que RRHH, sin poder editar.
// Oculta los botones que graban y deshabilita los campos de los paneles. Es una ayuda
// visual: la base rechaza cualquier cambio igual (OT solo tiene permisos de lectura).
import { esBotonQueGraba } from '../lib/soloLectura.js';

const CAMPOS = 'input:not([type="search"]):not([data-filtro]), select, textarea';

function aplicar(raiz) {
  if (!raiz.querySelectorAll) return;
  for (const b of raiz.querySelectorAll('button, a.btn, label.btn')) {
    if (b.closest('[data-ot]') || b.hasAttribute('data-close') || b.hasAttribute('data-lectura')) continue;
    if ((b.type === 'submit' && b.form) || esBotonQueGraba(b.textContent)) b.hidden = true;
  }
  // campos dentro de los paneles laterales: se ven, no se tocan
  for (const f of raiz.querySelectorAll('.drawer form, .drawer .cp-form, .drawer .mv-form')) {
    if (f.closest('[data-ot]')) continue;
    for (const el of f.querySelectorAll(CAMPOS)) el.disabled = true;
  }
  for (const el of raiz.querySelectorAll('input[type="file"]')) if (!el.closest('[data-ot]')) el.disabled = true;
}

let obs = null;
export function activarSoloLectura(on) {
  document.documentElement.classList.toggle('solo-lectura', !!on);
  if (!on) { obs?.disconnect(); obs = null; return; }
  if (obs) return;
  aplicar(document.body);
  let pend = false;
  obs = new MutationObserver(() => {
    if (pend) return;
    pend = true;
    queueMicrotask(() => { pend = false; aplicar(document.body); });
  });
  obs.observe(document.body, { childList: true, subtree: true });
}
