// Propuesta laboral en PDF (solo RRHH). Diseño de la carta EFiS, contenido de la carta oferta
// de convenio. El PDF se arma en el navegador (pdf-lib, se carga solo al usarlo) y se descarga
// o se comparte desde el celular (menú de compartir del teléfono: WhatsApp, mail…).
// Firma y contactos de RR.HH. se guardan en la base (plantillas "carta_*"), no en el código.
import { html } from '../lib/html.js';
import { state, loadAll } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { fmtDate } from '../lib/format.js';
import { openDrawer, closeDrawer, toast, field } from './ui.js';
import { YACIMIENTOS } from '../data/yacimientos.js';
import { tieneGimnasio, datosPropuesta, faltantesPropuesta, textoBasico, fmtPesos, numero, nombreArchivo, MODALIDADES } from '../lib/propuesta.js';
import { plantillas, armarTexto } from './avisos.js';

// ---------------------------------------------------------------------------
// Datos editables de la carta (firma y contactos): en la base, solo RRHH
// ---------------------------------------------------------------------------
const cartaTxt = (tipo) => (state.plantillas || []).find((p) => p.tipo === tipo)?.cuerpo || '';
const lineas = (t) => String(t || '').split('\n').map((s) => s.trim()).filter(Boolean);

export function silladeCand(c) { return c._silla || state.positions.find((p) => p.candidate_id === c.id) || null; }
export const puedePropuesta = (c) => !!c && (c.stage === 'proximo_ingreso' || silladeCand(c)?.stage === 'proximo_ingreso');

// ---------------------------------------------------------------------------
// Íconos (24×24, trazo) que se rasterizan a PNG blanco para el PDF
// ---------------------------------------------------------------------------
const ICONOS = {
  persona: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c.7-4 3.7-6.2 7.5-6.2s6.8 2.2 7.5 6.2"/>',
  dni: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2.3"/><path d="M5.3 16.2c.5-1.6 1.7-2.5 3.2-2.5s2.7.9 3.2 2.5M14.5 10h4.5M14.5 13.5h3"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4M7.5 13.5h3M13.5 13.5h3M7.5 17h3"/>',
  maletin: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18M11 12.5v2h2v-2"/>',
  convenio: '<path d="M7 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.5V8h5M8.5 12.5h7M8.5 16h5"/>',
  medalla: '<circle cx="12" cy="9" r="5.5"/><path d="M9 13.8 7.5 21l4.5-2.5 4.5 2.5-1.5-7.2"/><path d="m12 6.5.8 1.6 1.7.2-1.3 1.2.3 1.7-1.5-.8-1.5.8.3-1.7-1.3-1.2 1.7-.2z"/>',
  billetera: '<path d="M4 7.5h15a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5V6A2 2 0 0 1 5.5 4H17v3.5"/><path d="M20.5 11.5H16a2 2 0 0 0 0 4h4.5"/><circle cx="16.3" cy="13.5" r=".6"/>',
  contrato: '<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3.5V8h4.5M8.5 11h7M8.5 14h4"/><path d="M9 18c1-1.4 1.8-1.6 2.3-.6s1.2.9 2.2-.2 1.6-.6 2 .3"/>',
  lugar: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.5"/>',
  bus: '<rect x="4" y="3.5" width="16" height="14" rx="2.5"/><path d="M4 11h16M8 17.5V20M16 17.5V20M4 7h16"/><circle cx="8" cy="14.3" r=".9"/><circle cx="16" cy="14.3" r=".9"/>',
  comedor: '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 10v11M16 21V3c-2 1.2-3 3.6-3 6.5V13h3"/>',
  bienestar: '<path d="M12 20s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/><path d="M7.5 12h2.5l1.2-2 1.8 4 1.2-2h2.3"/>',
  pesa: '<path d="M6.5 7.5v9M17.5 7.5v9M3.5 10v4M20.5 10v4M6.5 12h11"/>',
  etiqueta: '<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.5"/>',
  apoyo: '<path d="M4 5.5h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M9.5 12s-2.5-1.4-2.5-3a1.3 1.3 0 0 1 2.5-.5A1.3 1.3 0 0 1 12 9c0 1.6-2.5 3-2.5 3z"/><path d="M19 9.5h1a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-1V20l-3-2.5h-4"/>',
  revisar: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 13l2.5 2.5 4.5-5"/>',
  responder: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
  bienvenida: '<path d="M2.5 11 6 7.5l3 1.2L12 7l5 2.5 4.5 1.5"/><path d="M9 8.7 6.5 12a1.3 1.3 0 0 0 2 1.6l2-2 4 3.6a1.2 1.2 0 0 0 1.7-1.7M13 13.4l1.5 1.4M11 14.8l1.2 1.2M2.5 11l3 3.5M21.5 11l-3.5 4"/>',
  contacto: '<path d="M5 4h3l1.5 4-2 1.3a10 10 0 0 0 5.2 5.2l1.3-2 4 1.5v3a1.5 1.5 0 0 1-1.6 1.5C10 18 6 14 4.5 5.6A1.5 1.5 0 0 1 5 4z"/>',
};

async function rasterizar(svg, ancho, alto) {
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const img = new Image();
  await new Promise((ok, mal) => { img.onload = ok; img.onerror = mal; img.src = url; });
  const cv = document.createElement('canvas');
  cv.width = ancho; cv.height = alto;
  cv.getContext('2d').drawImage(img, 0, 0, ancho, alto);
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
const iconoSvg = (k, color = '#ffffff') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONOS[k]}</svg>`;

// Solo caracteres que admite la fuente estándar del PDF (latín básico + acentos)
const limpio = (s) => String(s ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF•·\n]/g, '');

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
export async function generarPdf(d, { firma = [], contactos = [] } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
  const C = { verde: hex('#008750'), verdeOsc: hex('#0B5E38'), lima: hex('#78B548'), gris: hex('#4A5056'), grisPanel: hex('#5E6062'), texto: hex('#5B6168'),
    blanco: rgb(1, 1, 1), arco: hex('#C9E3D2'), borde: hex('#E3E6E8'), fondoIco: hex('#F1F5F3'), sombra: hex('#000000') };
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpio(`Propuesta laboral · ${d.nombre}`));
  pdf.setAuthor('Energy Field Services · Recursos Humanos');
  const F = await pdf.embedFont(StandardFonts.Helvetica);
  const FB = await pdf.embedFont(StandardFonts.HelveticaBold);
  const FI = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89;

  const logoSvg = await (await fetch('./brand/efis-isologo.svg')).text();
  const logo = await pdf.embedPng(await rasterizar(logoSvg, 808, 400));
  const ico = {};
  for (const k of Object.keys(ICONOS)) ico[k] = await pdf.embedPng(await rasterizar(iconoSvg(k), 96, 96));

  // utilidades con coordenadas desde arriba
  const Y = (t) => H - t;
  const ancho = (s, f, z) => f.widthOfTextAtSize(limpio(s), z);
  const partir = (texto, f, z, max) => {
    const out = [];
    for (const parrafo of limpio(texto).split('\n')) {
      let lin = '';
      for (const w of parrafo.split(/\s+/).filter(Boolean)) {
        const prueba = lin ? `${lin} ${w}` : w;
        if (ancho(prueba, f, z) > max && lin) { out.push(lin); lin = w; } else lin = prueba;
      }
      out.push(lin);
    }
    return out;
  };
  const rect = (pg, x, t, w, h, o) => pg.drawRectangle({ x, y: Y(t + h), width: w, height: h, ...o });
  // rectángulo redondeado (como trazo SVG)
  const rr = (pg, x, t, w, h, r, o) => {
    const d = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
    pg.drawSvgPath(d, { x, y: Y(t), ...o });
  };
  const sombra = (pg, x, t, w, h, r) => rr(pg, x + 1.5, t + 2.5, w, h, r, { color: C.sombra, opacity: 0.12 });
  const texto = (pg, s, x, t, z, f = F, color = C.texto, o = {}) => pg.drawText(limpio(s), { x, y: Y(t), size: z, font: f, color, ...o });
  const centrado = (pg, s, cx, t, z, f, color) => texto(pg, s, cx - ancho(s, f, z) / 2, t, z, f, color);
  const arcos = (pg, cx, ct, desde, hasta, paso) => { for (let r = desde; r <= hasta; r += paso) pg.drawCircle({ x: cx, y: Y(ct), size: r, borderColor: C.arco, borderWidth: 0.6, opacity: 0, borderOpacity: 0.9 }); };
  const icono = (pg, k, cx, ct, rCirc, colorCirc) => {
    pg.drawCircle({ x: cx, y: Y(ct), size: rCirc, color: colorCirc });
    const s = rCirc * 1.05;
    pg.drawImage(ico[k], { x: cx - s / 2, y: Y(ct) - s / 2, width: s, height: s });
  };
  const cabecera = (pg) => {
    // logo limpio, sin recuadro, alineado al margen y centrado con la etiqueta de la derecha
    const lw = 122, lh = lw * (400 / 808);
    pg.drawImage(logo, { x: 36, y: Y(55 + lh / 2), width: lw, height: lh });
    sombra(pg, 418, 40, 126, 30, 15);
    rr(pg, 418, 40, 126, 30, 15, { color: C.verde });
    centrado(pg, '¡Felicidades!', 481, 59, 11, FB, C.blanco);
  };

  // ---------- Página 1: saludo y propuesta laboral ----------
  const p1 = pdf.addPage([W, H]);
  arcos(p1, 610, 120, 40, 230, 19);
  arcos(p1, -20, 760, 40, 200, 19);
  cabecera(p1);
  let z = 27;
  const saludo = d.saludo || d.nombre;
  while (z > 16 && ancho(`¡Hola ${saludo}!`, FB, z) > 510) z -= 1;
  let x = 40;
  texto(p1, '¡Hola ', x, 165, z, FB, C.gris); x += ancho('¡Hola ', FB, z);
  texto(p1, saludo, x, 165, z, FB, C.verde); x += ancho(saludo, FB, z);
  texto(p1, '!', x, 165, z, FB, C.gris);
  const lead = 'En Energy Field Services, la energía nos conecta.';
  texto(p1, lead, 40, 205, 10.5, F, C.verde);
  const intro = partir(`Te confirmamos la finalización del proceso de incorporación a Energy Field Services y te compartimos el detalle de las condiciones ofrecidas. Esperamos tu respuesta; desde ya quedamos en contacto ante cualquier inquietud.`, F, 10.5, 505);
  intro.forEach((l, i) => texto(p1, l, 40, 222 + i * 15, 10.5, F, C.texto));
  sombra(p1, 36, 262, 212, 36, 7);
  rr(p1, 36, 262, 212, 36, 7, { color: C.verde });
  texto(p1, 'Propuesta Laboral', 50, 285, 14, FB, C.blanco);
  rr(p1, 36, 310, 508, 470, 10, { color: C.verde });
  const fecha = d.fecha_ingreso ? fmtDate(d.fecha_ingreso) : 'A confirmar';
  const celdas = [
    ['persona', 'APELLIDO Y NOMBRE', d.nombre], ['dni', 'DNI', d.dni], ['calendario', 'FECHA DE INGRESO', fecha],
    ['maletin', 'FUNCIÓN', d.funcion || '-'], ['convenio', 'CONVENIO', d.convenio], ['medalla', 'CATEGORÍA', d.categoria],
    ['billetera', 'SUELDO BÁSICO (*)', d.basico ? `${fmtPesos(d.basico)}\n+ Adicionales de Convenio` : '-'], ['contrato', 'MODALIDAD DE CONTRATO', d.modalidad], ['lugar', 'LUGAR DE TRABAJO', d.lugar || '-'],
  ];
  celdas.forEach(([k, et, val], i) => {
    const cx = 36 + 508 * ((i % 3) * 2 + 1) / 6;
    const ct = 372 + Math.floor(i / 3) * 145;
    icono(p1, k, cx, ct, 34, C.verdeOsc);
    centrado(p1, et, cx, ct + 52, 8.2, FB, C.blanco);
    partir(val, F, 9.5, 150).slice(0, 4).forEach((l, j) => centrado(p1, l, cx, ct + 69 + j * 12.5, 9.5, F, C.blanco));
  });

  // ---------- Página 2: beneficios ----------
  const p2 = pdf.addPage([W, H]);
  arcos(p2, 610, 120, 40, 230, 19);
  arcos(p2, -20, 760, 40, 200, 19);
  cabecera(p2);
  const BEN = [
    ['bus', 'Transporte de Personal', 'Se cuenta con servicio de traslado desde y hacia yacimiento.'],
    ['comedor', 'Servicio de Comedor', 'Se cuenta con servicio de comedor tanto en oficinas como en yacimientos, donde diariamente se ofrecen varias alternativas de menú.'],
    ['bienestar', 'Wellhub', 'Con esta aplicación podés acceder a todos los gimnasios del plan que elijas, clases online, nutricionistas, psicólogos, apps de bienestar y mucho más.'],
    ...(tieneGimnasio(d.lugar) ? [['pesa', 'Gimnasio en campamento', 'En el campamento del yacimiento tenés acceso a un gimnasio disponible todos los días para ir cuando lo desees.']] : []),
    ['etiqueta', 'Mis descuentos', 'Portal con promociones y descuentos en compras, gastronomía, indumentaria y más.'],
    ['apoyo', 'Programa de Asistencia al Empleado (EAP)', 'Asesoría profesional especializada para prevenir, en colaboradores y familiares directos, las dificultades cotidianas que influyen en su calidad de vida. Servicio gratuito, confidencial y voluntario: asistencia psicológica, nutricional, legal y financiera/contable, prestado por EAP Latina, organización especializada externa a EFiS.'],
  ];
  const filas = BEN.map(([k, t, desc]) => ({ k, tl: partir(t, FB, 9.6, 112), dl: partir(desc, F, 9.5, 288) }));
  const altoFila = (f) => Math.max(66 + f.tl.length * 11.5, 22 + f.dl.length * 13.5);
  const panelH = 92 + filas.reduce((s, f) => s + altoFila(f) + 10, 0) + 8;
  rr(p2, 36, 125, 508, panelH, 10, { color: C.lima });
  texto(p2, 'Beneficios', 66, 162, 19, FB, C.blanco);
  texto(p2, 'Además de las condiciones de la propuesta, contás con estos beneficios:', 66, 186, 10, FI, C.blanco);
  let t2 = 207;
  for (const f of filas) {
    const h = altoFila(f);
    sombra(p2, 62, t2, 456, h, 7);
    rr(p2, 62, t2, 456, h, 7, { color: C.blanco });
    rect(p2, 62.5, t2 + 0.5, 128, h - 1, { color: C.fondoIco });
    icono(p2, f.k, 126, t2 + 28, 17, C.verde);
    f.tl.forEach((l, j) => centrado(p2, l, 126, t2 + 59 + j * 11.5, 9.6, FB, C.verde));
    const tTexto = t2 + h / 2 - (f.dl.length * 13.5) / 2 + 10;
    f.dl.forEach((l, j) => {
      if (j === 0) p2.drawCircle({ x: 206, y: Y(tTexto - 3.3), size: 1.6, color: C.texto });
      texto(p2, l, 214, tTexto + j * 13.5, 9.5, F, C.texto);
    });
    t2 += h + 10;
  }

  // ---------- Página 3: próximos pasos, contactos y firma ----------
  const p3 = pdf.addPage([W, H]);
  arcos(p3, 610, 120, 40, 230, 19);
  arcos(p3, -20, 760, 40, 200, 19);
  cabecera(p3);
  rr(p3, 36, 125, 508, 345, 10, { color: C.grisPanel });
  texto(p3, 'Tus próximos pasos', 66, 165, 19, FB, C.blanco);
  const PASOS = [
    ['revisar', 'Revisá la propuesta', 'Leé con atención las condiciones de la propuesta y los beneficios que preparamos para vos.'],
    ['responder', 'Confirmá tu respuesta', 'Respondé este mensaje a la brevedad indicándonos si aceptás la posición ofrecida, así avanzamos con los próximos pasos.'],
    ['bienvenida', '¡Te damos la bienvenida!', 'Coordinamos las últimas etapas del proceso de ingreso y tu incorporación al equipo.'],
  ];
  PASOS.forEach(([k, t, desc], i) => {
    const tt = 188 + i * 92;
    rr(p3, 66, tt, 448, 78, 7, { color: C.blanco });
    icono(p3, k, 108, tt + 39, 22, C.grisPanel);
    texto(p3, t, 146, tt + 30, 12, FB, C.verde);
    partir(desc, F, 9.5, 352).forEach((l, j) => texto(p3, l, 146, tt + 46 + j * 12.5, 9.5, F, C.texto));
  });
  rr(p3, 36, 482, 508, 64, 10, { color: C.grisPanel });
  partir('Esperamos darte la bienvenida muy pronto para que sumes tu energía y tu talento a nuestro equipo', F, 13, 440)
    .forEach((l, j, a) => centrado(p3, l, 290, 510 + j * 17 - (a.length - 1) * 8.5 + 4, 13, F, C.blanco));
  // contactos y firma
  sombra(p3, 36, 566, 212, 34, 7);
  rr(p3, 36, 566, 212, 34, 7, { color: C.verde });
  texto(p3, 'Contactos RR.HH.', 50, 588, 13, FB, C.blanco);
  const cont = contactos.length ? contactos : ['Recursos Humanos · EFiS'];
  const altoCards = Math.max(96, 34 + cont.length * 15, 34 + (firma.length + 1) * 15);
  rr(p3, 36, 612, 250, altoCards, 8, { color: C.blanco, borderColor: C.borde, borderWidth: 0.8 });
  texto(p3, 'EFiS', 52, 634, 11, FB, C.verde);
  cont.forEach((l, j) => { icono(p3, 'contacto', 58, 650 + j * 15 - 3.5, 5.2, C.verde); texto(p3, l, 68, 650 + j * 15, 9.2, F, C.texto); });
  rr(p3, 294, 612, 250, altoCards, 8, { color: C.blanco, borderColor: C.borde, borderWidth: 0.8 });
  texto(p3, 'Atte.', 310, 634, 11, FB, C.verde);
  (firma.length ? firma : ['Recursos Humanos', 'Energy Field Services']).forEach((l, j) => texto(p3, l, 310, 652 + j * 15, j === 0 ? 10.5 : 9.5, j === 0 ? FB : F, j === 0 ? C.gris : C.texto));
  texto(p3, '(*) El sueldo básico se complementa con los adicionales que establece el convenio colectivo de trabajo aplicable.', 40, 800, 7.5, F, C.texto);

  return pdf.save();
}

// ---------------------------------------------------------------------------
// Panel "Propuesta laboral"
// ---------------------------------------------------------------------------
let archivoTest = null;
function puedeCompartirArchivos() {
  try {
    archivoTest ||= new File([new Uint8Array([37])], 'p.pdf', { type: 'application/pdf' });
    return !!navigator.canShare?.({ files: [archivoTest] });
  } catch { return false; }
}

export function abrirPropuesta(cid) {
  const c = state.candidates.find((x) => x.id === cid);
  if (!c) return;
  const p = silladeCand(c);
  const d = datosPropuesta(c, p, { yacimientos: YACIMIENTOS });
  const pl = plantillas().find((x) => x.tipo === 'propuesta');
  const ya = (state.avisos || []).filter((a) => a.candidate_id === c.id && a.tipo === 'propuesta').sort((a, b) => b.enviado_at.localeCompare(a.enviado_at))[0];
  const root = openDrawer(html`<form id="prop-form" class="form-grid">
    ${ya ? html`<p class="field--wide small muted">Última propuesta: ${ya.canal === 'compartido' ? 'compartida' : 'descargada'} el ${fmtDate(ya.enviado_at)}</p>` : ''}
    ${field('Saludo', 'saludo', d.saludo, { required: true })}
    ${field('Apellido y nombre', 'nombre', d.nombre, { required: true })}
    ${field('DNI', 'dni', d.dni, { required: true })}
    ${field('Fecha de ingreso', 'fecha_ingreso', d.fecha_ingreso, { type: 'date' })}
    ${field('Convenio', 'convenio', d.convenio, { required: true, span: 2 })}
    ${field('Función', 'funcion', d.funcion)}
    ${field('Categoría', 'categoria', d.categoria, { required: true })}
    ${field('Sueldo básico', 'basico', d.basico ? String(d.basico).replace('.', ',') : '', { required: true, hint: d.basico ? textoBasico(d.basico) : '' })}
    ${field('Modalidad de contrato', 'modalidad', d.modalidad, { required: true, options: MODALIDADES })}
    ${field('Lugar de trabajo', 'lugar', d.lugar, { span: 2 })}
    ${field('Mensaje que acompaña', 'mensaje', armarTexto(pl?.cuerpo || '', c), { type: 'textarea', span: 2 })}
    <div class="form-actions field--wide">
      <button type="button" class="btn btn--ghost btn--sm" data-prop-config>Firma y contactos</button>
      <span class="spacer"></span>
      <button type="submit" class="btn" data-prop="descargar">Descargar PDF</button>
      ${puedeCompartirArchivos() ? html`<button type="submit" class="btn btn--primary" data-prop="compartir">Compartir</button>` : ''}
    </div>
  </form>`, { title: `Propuesta laboral · ${c.nombre}`, wide: true });
  const form = root.querySelector('#prop-form');
  let accion = 'descargar';
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-prop]'); if (b) accion = b.dataset.prop;
    if (e.target.closest('[data-prop-config]')) configCarta(() => abrirPropuesta(cid));
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const datos = { ...f, basico: numero(f.basico) };
    const falta = faltantesPropuesta(datos);
    if (falta.length) { toast(`Falta: ${falta.join(', ')}`, 'error'); return; }
    const botones = form.querySelectorAll('[data-prop]'); botones.forEach((b) => { b.disabled = true; });
    try {
      const bytes = await generarPdf(datos, { firma: lineas(cartaTxt('carta_firma')), contactos: lineas(cartaTxt('carta_contactos')) });
      const nombre = nombreArchivo(datos.nombre);
      const archivo = new File([bytes], nombre, { type: 'application/pdf' });
      if (accion === 'compartir') {
        try { await navigator.share({ files: [archivo], text: f.mensaje, title: 'Propuesta laboral · EFiS' }); }
        catch (err) { if (err?.name === 'AbortError') return; throw err; }
      } else {
        const url = URL.createObjectURL(archivo);
        const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      const { error } = await sb.from('avisos').insert({ candidate_id: c.id, tipo: 'propuesta', canal: accion === 'compartir' ? 'compartido' : 'descargado' });
      toast(error ? 'PDF generado, pero no se pudo registrar el envío.' : accion === 'compartir' ? 'Propuesta compartida' : 'Propuesta descargada', error ? 'error' : 'ok');
      if (!error) loadAll({ silent: true });
    } catch (err) { console.error(err); toast('No se pudo generar el PDF.', 'error'); }
    finally { botones.forEach((b) => { b.disabled = false; }); }
  });
}

// Firma y contactos de RR.HH. que figuran en la carta (se guardan en la base)
function configCarta(volver) {
  const root = openDrawer(html`<form id="carta-form" class="form-grid">
    ${field('Firma (una línea por renglón: nombre, cargo…)', 'firma', cartaTxt('carta_firma'), { type: 'textarea', span: 2 })}
    ${field('Contactos RR.HH. (uno por renglón)', 'contactos', cartaTxt('carta_contactos'), { type: 'textarea', span: 2 })}
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button type="submit" class="btn btn--primary">Guardar</button></div>
  </form>`, { title: 'Propuesta laboral · firma y contactos' });
  root.querySelector('#carta-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const rows = [['carta_firma', 'Carta · firma', 90, f.firma.value], ['carta_contactos', 'Carta · contactos RR.HH.', 91, f.contactos.value]]
      .map(([tipo, titulo, orden, cuerpo]) => ({ tipo, titulo, orden, asunto: '', cuerpo, updated_at: new Date().toISOString() }));
    const { error } = await sb.from('plantillas_aviso').upsert(rows);
    if (error) { toast(error.message, 'error'); return; }
    toast('Firma y contactos guardados', 'ok');
    closeDrawer();
    await loadAll({ silent: true });
    volver?.();
  });
}

if (typeof document !== 'undefined' && !document._propBound) {
  document._propBound = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-propuesta]');
    if (b && state.isStaff) abrirPropuesta(b.dataset.propuesta);
  });
}
