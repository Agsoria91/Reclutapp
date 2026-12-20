// Logo EFiS animado (intro de la app y apertura del modo reunión). Estilos en src/styles/intro.css.
import { LOGO, LOGO_VIEWBOX } from '../data/logoEfis.js';

const p = (d, fill = '#FFFFFF') => `<path fill="${fill}" d="${d}"/>`;

// SVG con cada letra en su grupo: E, F, i (verde), S y la bajada "Energy Field Services"
export function logoAnimadoSVG(clase = '') {
  return `<svg class="lga ${clase}" viewBox="${LOGO_VIEWBOX}" role="img" aria-label="EFiS Energy Field Services">`
    + `<g class="lga-l lga-1">${p(LOGO.e)}</g>`
    + `<g class="lga-l lga-2">${p(LOGO.f)}</g>`
    + `<g class="lga-l lga-3 lga-verde">${LOGO.i.map((d) => p(d, '#50B737')).join('')}</g>`
    + `<g class="lga-l lga-4">${p(LOGO.s)}</g>`
    + `<g class="lga-tag">${LOGO.tag.map((d) => p(d)).join('')}</g>`
    + '</svg>';
}

export const sinMovimiento = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export function mostrarIntro() {
  if (document.querySelector('.intro-efis')) return;
  const capa = document.createElement('div');
  capa.className = 'intro-efis';
  capa.setAttribute('role', 'presentation');
  capa.innerHTML = `<div class="intro-glow"></div><div class="intro-logo">${logoAnimadoSVG()}<div class="intro-brillo"></div></div>`
    + '<div class="intro-txt">Recursos Humanos</div>';
  document.body.appendChild(capa);
  let fin = null;
  const salir = () => {
    if (capa.classList.contains('sale')) return;
    clearTimeout(fin);
    capa.classList.add('sale');
    document.removeEventListener('keydown', salir, true);
    setTimeout(() => capa.remove(), 650);
  };
  capa.addEventListener('click', salir);
  document.addEventListener('keydown', salir, true);
  requestAnimationFrame(() => capa.classList.add('play'));
  fin = setTimeout(salir, 2700);
}

// Cuenta de 0 al valor final (números de la portada de la reunión)
export function contar(el, ms = 900) {
  const fin = Number(el.dataset.cuenta);
  if (!Number.isFinite(fin)) return;
  const suf = el.dataset.sufijo || '';
  if (sinMovimiento()) { el.textContent = fin.toLocaleString('es-AR') + suf; return; }
  const t0 = performance.now();
  const paso = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    el.textContent = Math.round(fin * (1 - Math.pow(1 - k, 3))).toLocaleString('es-AR') + suf;
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}
