// Botones "ocupados": al guardar (botón de envío de un formulario o botón principal), el botón se
// bloquea y muestra que está trabajando hasta que terminan los pedidos a la base. Evita el doble clic.
import { pedidosEnCurso, cuandoTermine } from '../lib/ocupado.js';

const ESPERA_INICIO = 60;   // ms: si en este tiempo no salió ningún pedido (p. ej. faltan datos o se abrió una pregunta), se libera
const TOPE = 20000;         // ms: nunca queda bloqueado más que esto

function ocupar(b) {
  if (!b || b.classList.contains('is-ocupado')) return;
  b.classList.add('is-ocupado'); b.setAttribute('aria-busy', 'true');
  const soltar = () => { b.classList.remove('is-ocupado', 'is-girando'); b.removeAttribute('aria-busy'); };
  setTimeout(() => {
    if (!pedidosEnCurso()) { soltar(); return; }
    b.classList.add('is-girando'); // la ruedita solo aparece si de verdad se está guardando
    Promise.race([cuandoTermine(), new Promise((r) => setTimeout(r, TOPE))]).then(() => setTimeout(soltar, 120));
  }, ESPERA_INICIO);
}

export function initOcupado() {
  // fase de captura: corre antes que los manejadores de cada pantalla
  document.addEventListener('submit', (e) => {
    const b = e.submitter || e.target.querySelector('button[type="submit"], button:not([type])');
    if (b?.classList.contains('is-ocupado')) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    ocupar(b);
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button.btn--primary');
    if (!b || b.type === 'submit' && b.form) return; // los de envío los toma el submit
    if (b.classList.contains('is-ocupado')) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    ocupar(b);
  }, true);
}
