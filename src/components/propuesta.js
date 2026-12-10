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
import { tituloDe } from '../lib/salarial.js';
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
  web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.7 5.4 3.7 8.5s-1.2 5.9-3.7 8.5c-2.5-2.6-3.7-5.4-3.7-8.5s1.2-5.9 3.7-8.5z"/>',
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
export async function generarPdf(d, { firma = [], contactos = [], hoy = new Date().toISOString().slice(0, 10) } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
  const C = { verde: hex('#008750'), osc: hex('#00573A'), texto: hex('#23302A'), gris: hex('#5B6168'), gris2: hex('#7F8082'), gris3: hex('#9AA09C'),
    linea: hex('#DADADA'), linea2: hex('#ECECEC'), suave: hex('#E6F3EC'), suave2: hex('#F3F8F5'), cebra: hex('#F6F7F5'), borde2: hex('#CFE6D9'), blanco: rgb(1, 1, 1) };
  const pdf = await PDFDocument.create();
  pdf.setTitle(limpio(`Propuesta laboral · ${d.nombre}`));
  pdf.setAuthor('Energy Field Services · Recursos Humanos');
  const F = await pdf.embedFont(StandardFonts.Helvetica);
  const FB = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 42, AN = W - 2 * M;

  const logoSvg = await (await fetch('./brand/efis-isologo.svg')).text();
  const logo = await pdf.embedPng(await rasterizar(logoSvg, 808, 400));
  const cache = new Map();
  const img = async (k, color) => {
    const key = `${k}|${color}`;
    if (!cache.has(key)) cache.set(key, await pdf.embedPng(await rasterizar(iconoSvg(k, color), 96, 96)));
    return cache.get(key);
  };

  // utilidades (coordenadas desde arriba)
  const Y = (t) => H - t;
  const ancho = (s, f, z) => f.widthOfTextAtSize(limpio(s), z);
  const partir = (txt, f, z, max) => {
    const out = [];
    for (const par of limpio(txt).split('\n')) {
      let lin = '';
      for (const w of par.split(/\s+/).filter(Boolean)) {
        const prueba = lin ? `${lin} ${w}` : w;
        if (ancho(prueba, f, z) > max && lin) { out.push(lin); lin = w; } else lin = prueba;
      }
      out.push(lin);
    }
    return out;
  };
  const texto = (pg, s, x, t, z, f = F, color = C.gris) => pg.drawText(limpio(s), { x, y: Y(t), size: z, font: f, color });
  const derecha = (pg, s, xd, t, z, f, color) => texto(pg, s, xd - ancho(s, f, z), t, z, f, color);
  const centrado = (pg, s, cx, t, z, f, color) => texto(pg, s, cx - ancho(s, f, z) / 2, t, z, f, color);
  const rr = (pg, x, t, w, h, r, o) => {
    const p = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
    pg.drawSvgPath(p, { x, y: Y(t), ...o });
  };
  const linea = (pg, x1, t, x2, color = C.linea, grosor = 0.75) => pg.drawLine({ start: { x: x1, y: Y(t) }, end: { x: x2, y: Y(t) }, thickness: grosor, color });
  const icono = async (pg, k, x, t, s, color) => pg.drawImage(await img(k, color), { x, y: Y(t + s), width: s, height: s });
  const fecha = (iso) => iso.split('-').reverse().join('/');

  const cabecera = (pg) => {
    const lh = 34, lw = lh * (808 / 400);
    pg.drawImage(logo, { x: M - 2, y: Y(30 + lh), width: lw, height: lh });
    derecha(pg, 'PROPUESTA LABORAL', W - M, 46, 8, FB, C.osc);
    derecha(pg, `RECURSOS HUMANOS · ${fecha(hoy)}`, W - M, 59, 8, F, C.gris2);
    linea(pg, M, 78, W - M, C.verde, 1.5);
  };
  const pie = (pg, n) => {
    linea(pg, M, H - 34, W - M, C.linea2);
    texto(pg, 'EFiS · Energy Field Services — Recursos Humanos', M, H - 21, 7, F, C.gris3);
    derecha(pg, `Página ${n} de 2`, W - M, H - 21, 7, F, C.gris3);
  };
  const seccion = (pg, s, t, z = 13) => {
    texto(pg, s, M, t, z, FB, C.osc);
    linea(pg, M + ancho(s, FB, z) + 8, t - z * 0.32, W - M);
  };

  // ---------- Página 1: saludo, datos destacados y condiciones ----------
  const p1 = pdf.addPage([W, H]);
  cabecera(p1);
  const tag = '¡FELICIDADES!';
  rr(p1, M, 100, ancho(tag, FB, 7.5) + 16, 16, 8, { color: C.suave });
  texto(p1, tag, M + 8, 110.8, 7.5, FB, C.verde);
  let z = 30;
  const saludo = d.saludo || d.nombre;
  while (z > 18 && ancho(`¡Hola ${saludo}!`, FB, z) > AN) z -= 1;
  let x = M;
  texto(p1, '¡Hola ', x, 150, z, FB, C.osc); x += ancho('¡Hola ', FB, z);
  texto(p1, saludo, x, 150, z, FB, C.verde); x += ancho(saludo, FB, z);
  texto(p1, '!', x, 150, z, FB, C.osc);
  const lead1 = 'En Energy Field Services, la energía nos conecta.';
  const resto = 'Te confirmamos la finalización del proceso de incorporación y te compartimos el detalle de las condiciones ofrecidas. Esperamos tu respuesta; desde ya quedamos en contacto ante cualquier inquietud.';
  texto(p1, lead1, M, 176, 10, FB, C.verde);
  const lineasLead = partir(resto, F, 10, 450);
  lineasLead.forEach((l, i) => texto(p1, l, M, 191 + i * 15, 10, F, C.gris));
  // tira de datos destacados
  const tk = 191 + lineasLead.length * 15 + 8, hk = 70;
  const cols = [AN * 1.5 / 3.5, AN / 3.5, AN / 3.5];
  const tit = d.titulo || tituloDe(d.categoria);
  const kpis = [
    ['billetera', 'SUELDO BÁSICO (*)', d.basico ? fmtPesos(d.basico) : '-', '+ Adicionales de Convenio'],
    ['medalla', 'CATEGORÍA', d.categoria || '-', tit ? `Título ${tit}` : ''],
    ['calendario', 'FECHA DE INGRESO', d.fecha_ingreso ? fecha(d.fecha_ingreso).slice(0, 5) : 'A confirmar', d.fecha_ingreso ? d.fecha_ingreso.slice(0, 4) : ''],
  ];
  rr(p1, M, tk, AN, hk, 8, { color: C.blanco, borderColor: C.linea, borderWidth: 0.75 });
  p1.drawRectangle({ x: M + 0.6, y: Y(tk + hk - 0.6), width: cols[0] - 0.6, height: hk - 1.2, color: C.suave2 });
  rr(p1, M, tk, AN, hk, 8, { borderColor: C.linea, borderWidth: 0.75 });
  let xk = M;
  for (let i = 0; i < 3; i++) {
    const [k, et, val, sub] = kpis[i];
    if (i) p1.drawLine({ start: { x: xk, y: Y(tk) }, end: { x: xk, y: Y(tk + hk) }, thickness: 0.75, color: C.linea });
    await icono(p1, k, xk + 14, tk + 12, 10, '#7F8082');
    texto(p1, et, xk + 28, tk + 20, 7, FB, C.gris2);
    let zv = 19; while (zv > 12 && ancho(val, FB, zv) > cols[i] - 28) zv -= 1;
    texto(p1, val, xk + 14, tk + 45, zv, FB, C.osc);
    texto(p1, sub, xk + 14, tk + 59, 8, F, C.gris2);
    xk += cols[i];
  }
  // tabla de condiciones
  const ts = tk + hk + 30;
  seccion(p1, 'Condiciones de la propuesta', ts);
  const filas = [['persona', 'APELLIDO Y NOMBRE', d.nombre], ['dni', 'DNI', d.dni], ['maletin', 'FUNCIÓN', d.funcion || '-'],
    ['convenio', 'CONVENIO', d.convenio], ['contrato', 'MODALIDAD DE CONTRATO', d.modalidad], ['lugar', 'LUGAR DE TRABAJO', d.lugar || '-']];
  const c1 = AN * 0.38, anchoValor = AN - c1 - 24;
  const alturas = filas.map(([, , v]) => Math.max(27, 14 + partir(v, FB, 9.5, anchoValor).length * 12.5));
  const tt = ts + 12, hHead = 22, hTabla = hHead + alturas.reduce((a, b) => a + b, 0);
  rr(p1, M, tt, AN, hTabla, 8, { color: C.blanco });
  // encabezado verde con esquinas redondeadas arriba (las filas tapan la parte de abajo)
  rr(p1, M, tt, AN, hHead + 8, 8, { color: C.osc });
  texto(p1, 'DETALLE', M + 12, tt + 14.5, 7.5, FB, C.blanco);
  let tf = tt + hHead;
  for (let i = 0; i < filas.length; i++) {
    const [k, et, v] = filas[i];
    p1.drawRectangle({ x: M + 0.5, y: Y(tf + alturas[i]), width: AN - 1, height: alturas[i] - (i === filas.length - 1 ? 8 : 0), color: i % 2 === 0 ? C.cebra : C.blanco });
    if (i) linea(p1, M, tf, W - M, C.linea2);
    await icono(p1, k, M + 11, tf + 7.5, 13, '#008750');
    texto(p1, et, M + 30, tf + 17.5, 8, FB, C.gris2);
    partir(v, FB, 9.5, anchoValor).forEach((l, j) => texto(p1, l, M + c1, tf + 17.5 + j * 12.5, 9.5, FB, C.texto));
    tf += alturas[i];
  }
  rr(p1, M, tt, AN, hTabla, 8, { borderColor: C.linea, borderWidth: 0.75 });
  texto(p1, '(*) El sueldo básico se complementa con los adicionales que establece el convenio colectivo de trabajo aplicable.', M, tt + hTabla + 15, 7, F, C.gris3);
  pie(p1, 1);

  // ---------- Página 2: beneficios, próximos pasos, contactos y firma ----------
  const p2 = pdf.addPage([W, H]);
  cabecera(p2);
  seccion(p2, 'Beneficios', 108);
  texto(p2, 'Además de las condiciones de la propuesta, contás con estos beneficios.', M, 126, 9.4, F, C.gris);
  const BEN = [
    ['bus', 'Transporte de personal', 'Servicio de traslado desde y hacia el yacimiento.'],
    ['bienestar', 'Wellhub', 'Acceso a gimnasios del plan que elijas, clases online, nutricionistas, psicólogos y apps de bienestar.'],
    ...(tieneGimnasio(d.lugar) ? [['pesa', 'Gimnasio en campamento', 'En el campamento del yacimiento tenés acceso a un gimnasio disponible todos los días.']] : []),
    ['etiqueta', 'Mis descuentos', 'Promociones y descuentos en compras, gastronomía, indumentaria y más.', ['web', 'misdescuentos.com.ar']],
  ];
  const EAP = ['apoyo', 'Programa de Asistencia al Empleado (EAP)', 'Asesoría profesional gratuita, confidencial y voluntaria para vos y tu familia directa: asistencia psicológica, nutricional, legal y financiera/contable. Servicio prestado por EAP Latina, organización especializada externa a EFiS.', ['responder', 'eapconsultas@eaplatina.com']];
  const filasBen = [];
  for (let i = 0; i < BEN.length; i += 2) filasBen.push(BEN.slice(i, i + 2));
  filasBen.push([EAP]);
  const gap = 7.5, colW = (AN - gap) / 2;
  const medir = (b, w) => {
    const tl = partir(b[1], FB, 9.8, w - 61), dl = partir(b[2], F, 8.5, w - 61);
    return { tl, dl, h: 22 + tl.length * 12 + dl.length * 11.5 + (b[3] ? 20 : 0) };
  };
  let tb = 136;
  for (const fila of filasBen) {
    const w = fila.length === 1 ? AN : colW;
    const med = fila.map((b) => medir(b, w));
    const h = Math.max(...med.map((m) => m.h), 50);
    for (let j = 0; j < fila.length; j++) {
      const b = fila[j], m = med[j], xb = M + j * (colW + gap);
      rr(p2, xb, tb, w, h, 7, { color: C.blanco, borderColor: C.linea, borderWidth: 0.75 });
      rr(p2, xb + 10, tb + 10, 27, 27, 6, { color: C.suave });
      await icono(p2, b[0], xb + 15.5, tb + 15.5, 16, '#008750');
      let ty = tb + 20;
      m.tl.forEach((l) => { texto(p2, l, xb + 46, ty, 9.8, FB, C.osc); ty += 12; });
      m.dl.forEach((l) => { texto(p2, l, xb + 46, ty + 1, 8.5, F, C.gris); ty += 11.5; });
      if (b[3]) {
        const cw = ancho(b[3][1], FB, 8) + 28;
        rr(p2, xb + 46, ty - 3, cw, 16, 8, { color: C.suave2, borderColor: C.borde2, borderWidth: 0.75 });
        await icono(p2, b[3][0], xb + 53, ty + 0.5, 9, '#00573A');
        texto(p2, b[3][1], xb + 66, ty + 8.5, 8, FB, C.osc);
      }
    }
    tb += h + gap;
  }
  // próximos pasos
  const tp = tb + 22;
  seccion(p2, 'Tus próximos pasos', tp);
  const PASOS = [['Revisá la propuesta', 'Leé con atención las condiciones y los beneficios que preparamos para vos.'],
    ['Confirmá tu respuesta', 'Respondé este mensaje indicándonos si aceptás la posición ofrecida.'],
    ['¡Te damos la bienvenida!', 'Coordinamos las últimas etapas del ingreso y tu incorporación al equipo.']];
  const pw = (AN - 15) / 3;
  const medPasos = PASOS.map(([t, s]) => ({ tl: partir(t, FB, 9.4, pw - 48), dl: partir(s, F, 8.1, pw - 48) }));
  const hp = Math.max(...medPasos.map((m) => 20 + m.tl.length * 11.5 + m.dl.length * 10.5), 52);
  PASOS.forEach((_, i) => {
    const xp = M + i * (pw + 7.5), tt0 = tp + 12, m = medPasos[i];
    rr(p2, xp, tt0, pw, hp, 7, { color: C.blanco, borderColor: C.linea, borderWidth: 0.75 });
    p2.drawCircle({ x: xp + 20, y: Y(tt0 + 20), size: 11.25, color: C.verde });
    centrado(p2, String(i + 1), xp + 20, tt0 + 23.5, 10, FB, C.blanco);
    let ty = tt0 + 17;
    m.tl.forEach((l) => { texto(p2, l, xp + 38, ty, 9.4, FB, C.osc); ty += 11.5; });
    m.dl.forEach((l) => { texto(p2, l, xp + 38, ty + 1, 8.1, F, C.gris); ty += 10.5; });
  });
  // franja de bienvenida
  const tbn = tp + 12 + hp + 11;
  const bl = partir('Esperamos darte la bienvenida muy pronto para que sumes tu energía y tu talento a nuestro equipo.', F, 10, AN - 70);
  const hb = Math.max(42, 18 + bl.length * 13.5);
  rr(p2, M, tbn, AN, hb, 9, { color: C.osc });
  await icono(p2, 'bienvenida', M + 15, tbn + hb / 2 - 12, 24, '#ffffff');
  bl.forEach((l, i) => texto(p2, l, M + 52, tbn + hb / 2 + 3.5 - ((bl.length - 1) * 13.5) / 2 + i * 13.5, 10, F, C.blanco));
  // contactos y firma
  const tc = tbn + hb + 11;
  const cw1 = (AN - 9) * 1.4 / 2.4, cw2 = AN - 9 - cw1;
  const cont = contactos.length ? contactos : ['Recursos Humanos · EFiS'];
  const firm = firma.length ? firma : ['Recursos Humanos'];
  const hc = Math.max(20 + cont.length * 21, 20 + 30 + firm.length * 12 + 10);
  for (const [xc, wc, et] of [[M, cw1, 'CONTACTOS RR.HH.'], [M + cw1 + 9, cw2, 'FIRMA']]) {
    rr(p2, xc, tc, wc, hc, 7, { color: C.blanco });
    rr(p2, xc, tc, wc, 20 + 7, 7, { color: C.suave2 });
    p2.drawRectangle({ x: xc + 0.5, y: Y(tc + 20 + 7), width: wc - 1, height: 8, color: C.blanco });
    linea(p2, xc, tc + 20, xc + wc, C.linea);
    rr(p2, xc, tc, wc, hc, 7, { borderColor: C.linea, borderWidth: 0.75 });
    texto(p2, et, xc + 11, tc + 13.5, 7, FB, C.osc);
  }
  cont.forEach((l, i) => {
    const ty = tc + 20 + i * 21;
    if (i) linea(p2, M, ty, M + cw1, C.linea2);
    const k = l.lastIndexOf(':');
    texto(p2, k > 0 ? l.slice(0, k) : l, M + 11, ty + 14, 8.6, F, C.gris);
    if (k > 0) derecha(p2, l.slice(k + 1).trim(), M + cw1 - 11, ty + 14, 8.6, FB, C.texto);
  });
  const xf = M + cw1 + 20;
  texto(p2, 'ATTE.', xf, tc + 38, 7, F, C.gris2);
  firm.forEach((l, i) => texto(p2, l, xf, tc + 55 + i * 13, i === 0 ? 10 : 8.2, i === 0 ? FB : F, i === 0 ? C.texto : C.gris2));
  pie(p2, 2);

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
  const d = datosPropuesta(c, p, { yacimientos: YACIMIENTOS, puestos: state.puestosConvenio || [] });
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
    ${field('Título del convenio', 'titulo', d.titulo, { options: [['', '—'], ['II', 'Título II · Mantenimiento y Producción'], ['III', 'Título III · Servicios Especiales']] })}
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
