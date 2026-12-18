// Capacitaciones: lectura de las planillas (asistencia y notas que mandan los capacitadores)
// y cálculos para la pantalla.
// Lectura de las planillas de capacitación (asistencia y notas que mandan los capacitadores).
// Cada archivo trae una o varias hojas con una fila de encabezado que tiene la columna DNI;
// arriba, filas de título con el programa, el nivel y la edición. Se juntan las hojas por DNI
// y se toma, por persona: asistencia (%), nota final (0 a 100) y estado. No se guardan los
// nombres de los capacitadores ni teléfonos o mails que pueda traer la planilla.
import { serialAISO } from './xlsxRead.js';

// Regla de aprobación de cada programa (de las planillas): nota mínima y asistencia mínima en %.
export const PROGRAMAS = [
  { re: /recorr?ed?o?d?or|recorreodr/i, programa: 'Recorredor de Producción', area: 'Producción', notaMin: 60 },
  { re: /operador\s+integral|\boip\b/i, programa: 'Operador Integral de Planta Pre-PEM', area: 'Operaciones', notaMin: 70, asisMin: 100 },
  { re: /instrumentos|\biysc\b|\bisc\b/i, programa: 'Instrumentos y Sistemas de Control', area: 'Mantenimiento' },
  { re: /mec[aá]nic/i, programa: 'Mantenimiento Mecánico', area: 'Mantenimiento' },
  { re: /el[eé]ctric|\belec\b/i, programa: 'Mantenimiento Eléctrico', area: 'Mantenimiento', notaMin: 70, asisMin: 100 },
];
export const reglaDe = (programa) => { const p = PROGRAMAS.find((x) => x.programa === programa); return { notaMin: p?.notaMin ?? null, asisMin: p?.asisMin ?? null }; };

const txt = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const clave = (v) => sinTildes(txt(v)).toLowerCase();

export function dniDe(v) {
  if (v == null || v === '') return null;
  const s = typeof v === 'number' ? String(Math.trunc(v)) : String(v).replace(/[.\s]/g, '');
  const d = s.replace(/\D/g, '');
  return /^\d{7,8}$/.test(d) && /^[\d.\s-]+$/.test(String(v).trim()) ? d : null;
}

const esDni = (c) => /^d\.?\s*n\.?\s*i\.?$/.test(clave(c));
const COLS = {
  nombre: [/^(apellido y nombres?|nombres? y apellidos?|apellido, nombres?)$/],
  apellido: [/^apellidos?$/],
  nombreSolo: [/^nombres?$/],
  asistencia: [/^% de asistencias?$/, /^total de asistencias$/, /^ai?sistencia( total)?$/],
  nota: [/^nota final/, /^efi$/, /^promedio( final)?$/],
  estado: [/^estado$/, /^condicion$/],
};
const rango = (k, c) => {
  const h = clave(c);
  const i = COLS[k].findIndex((re) => re.test(h));
  return i < 0 ? null : i;
};
const num = (v) => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace('%', '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
};
const ESTADOS = { aprobado: 'aprobado', aprobada: 'aprobado', desaprobado: 'desaprobado', desaprobada: 'desaprobado', 'no aprobado': 'desaprobado', libre: 'desaprobado', 'en curso': 'en curso', regular: 'en curso', ausente: 'ausente', baja: 'baja' };
export const estadoDe = (v) => { const k = clave(v); return k ? ESTADOS[k] || k : null; };

// Programa, nivel y edición a partir de los títulos de las hojas y el nombre del archivo.
export function detectarCurso(titulos, archivo = '') {
  const t = [...titulos, archivo.replace(/\.xlsx$/i, '').replace(/[_]+/g, ' ')].join(' \n ');
  const p = PROGRAMAS.find((x) => x.re.test(t));
  const nivel = Number(/nivel\s*(\d)/i.exec(t)?.[1] || /\bn\s?(\d)\b/i.exec(t)?.[1] || 1);
  const edicion = Number(/\bed(?:ici[oó]n)?\.?\s*(\d+)/i.exec(t)?.[1] || 1);
  return { programa: p?.programa || '', area: p?.area || '', nivel, edicion };
}

export function leerCapacitacion(hojas, archivo = '') {
  const titulos = []; const fechas = [];
  const datos = new Map(); // dni -> { nombre, asistencia: [prio, v], nota, estado }
  const quedar = (o, k, prio, v) => { if (v != null && v !== '' && (!o[k] || prio < o[k][0])) o[k] = [prio, v]; };
  for (const h of hojas) {
    const filas = h.filas || [];
    const iEnc = filas.findIndex((r) => (r || []).some(esDni));
    if (iEnc < 0) continue;
    for (const r of filas.slice(0, iEnc)) for (const c of r || []) if (typeof c === 'string' && c.trim()) titulos.push(c);
    const enc = filas[iEnc];
    const nh = clave(h.nombre);
    const rankHoja = /reporte|final/.test(nh) ? 0 : /aprobad/.test(nh) ? 1 : 2;
    const col = { dni: enc.findIndex(esDni) };
    const mejor = (k) => {
      let best = null;
      enc.forEach((c, i) => { const r = rango(k, c); if (r != null && (!best || r < best[0])) best = [r, i]; });
      return best;
    };
    for (const k of Object.keys(COLS)) col[k] = mejor(k);
    // días de clase: encabezados con fecha de Excel
    enc.forEach((c) => { if (typeof c === 'number' && c > 40000 && c < 60000) fechas.push(serialAISO(c)); });
    for (const r of filas.slice(iEnc + 1)) {
      const dni = dniDe(r?.[col.dni]);
      if (!dni) continue;
      const o = datos.get(dni) || {};
      const nombre = col.nombre ? txt(r[col.nombre[1]])
        : [col.apellido && txt(r[col.apellido[1]]), col.nombreSolo && txt(r[col.nombreSolo[1]])].filter(Boolean).join(', ');
      if (nombre && !o.nombre) o.nombre = nombre;
      if (col.asistencia) quedar(o, 'asistencia', rankHoja * 10 + col.asistencia[0], num(r[col.asistencia[1]]));
      if (col.nota) quedar(o, 'nota', rankHoja * 10 + col.nota[0], num(r[col.nota[1]]));
      if (col.estado) quedar(o, 'estado', rankHoja * 10 + col.estado[0], estadoDe(r[col.estado[1]]));
      datos.set(dni, o);
    }
  }
  if (!datos.size) throw new Error(`${archivo || 'El archivo'}: no tiene cursantes con DNI.`);
  const notas = [...datos.values()].map((o) => o.nota?.[1]).filter((v) => v != null);
  const escala = notas.length && Math.max(...notas) <= 10 ? 10 : 1; // notas de 1 a 10 → 0 a 100
  const cursantes = [...datos.entries()].map(([dni, o]) => {
    const a = o.asistencia?.[1];
    return {
      dni,
      nombre: o.nombre || '',
      asistencia: a == null ? null : Math.round((a <= 1 ? a * 100 : a) * 10) / 10,
      nota: o.nota ? Math.round(o.nota[1] * escala * 10) / 10 : null,
      estado: o.estado?.[1] || null,
    };
  }).sort((x, y) => x.nombre.localeCompare(y.nombre));
  const f = fechas.filter(Boolean).sort();
  return { ...detectarCurso(titulos, archivo), fecha_inicio: f[0] || null, fecha_fin: f.at(-1) || null, archivo, cursantes };
}

// Resumen de un curso o de un grupo de cursantes.
export function resumenCursantes(cs) {
  const n = cs.length;
  const con = (k) => cs.map((c) => c[k]).filter((v) => v != null);
  const prom = (xs) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  const aprob = cs.filter((c) => c.estado === 'aprobado').length;
  const desap = cs.filter((c) => c.estado === 'desaprobado').length;
  return { n, aprobados: aprob, desaprobados: desap, sinResultado: n - aprob - desap, asistencia: prom(con('asistencia')), nota: prom(con('nota')) };
}

export const nombreCurso = (c) => `${c.programa}${c.nivel && !(c.tipo === 'otros' && c.nivel === 1) ? ` · Nivel ${c.nivel}` : ''}${c.edicion > 1 ? ` · Ed. ${c.edicion}` : ''}`;

// Estado de quien no trae resultado en la planilla, con la regla del programa; solo si el curso terminó.
export function aplicarRegla(cursantes, { notaMin = null, asisMin = null } = {}, terminado = true) {
  if (!terminado || notaMin == null) return cursantes;
  return cursantes.map((c) => {
    if (c.estado || c.nota == null || (asisMin != null && c.asistencia == null)) return c;
    const ok = c.nota >= notaMin && (asisMin == null || c.asistencia >= asisMin);
    return { ...c, estado: ok ? 'aprobado' : 'desaprobado' };
  });
}

// Estado para mostrar: el de la planilla o, sin resultado, "en curso" si el curso no terminó.
export function estadoVisible(c, curso, hoy = new Date().toISOString().slice(0, 10)) {
  if (c.estado) return c.estado;
  return curso?.fecha_fin && curso.fecha_fin >= hoy ? 'en curso' : 'sin resultado';
}
export const ESTADO_TXT = { asistio: 'Asistió', aprobado: 'Aprobado', desaprobado: 'Desaprobado', 'en curso': 'En curso', 'sin resultado': 'Sin resultado', ausente: 'Ausente', baja: 'Baja' };

// Personas (una fila por persona) con sus cursos, a partir de cursantes y cursos. key = DNI o clave.
export function personasCapacitadas(cursantes, cursos, keyDe = (c) => c.dni) {
  const porId = new Map(cursos.map((c) => [c.id, c]));
  const m = new Map();
  for (const c of cursantes) {
    const curso = porId.get(c.capacitacion_id);
    if (!curso) continue;
    const k = keyDe(c);
    const p = m.get(k) || { key: k, nombre: c.nombre, cursos: [] };
    p.cursos.push({ ...c, curso, visible: estadoVisible(c, curso) });
    m.set(k, p);
  }
  return [...m.values()].map((p) => ({ ...p, aprobados: p.cursos.filter((x) => x.visible === 'aprobado').length, horas: horasDe(p.cursos) }))
    .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
}

// Horas de capacitación: las del curso para cada cursante, salvo baja o ausente; separa los cursos
// del adicional de competencias de las demás capacitaciones. xs: [{ curso, visible|estado }].
export const esAdicional = (curso) => curso?.tipo === 'competencias';

// Budget: ejercicio del 1 de julio al 30 de junio (Budget 25/26 = 01/07/2025 a 30/06/2026).
export function budgetDe(fecha) {
  const m = String(fecha || '').match(/^(\d{4})-(\d{2})/);
  if (!m) return 'Sin fecha';
  const ini = +m[2] >= 7 ? +m[1] : +m[1] - 1;
  const yy = (n) => String(n % 100).padStart(2, '0');
  return `Budget ${yy(ini)}/${yy(ini + 1)}`;
}
/** Rango del budget en texto: "jul-25 a jun-26". */
export function rangoBudget(b) {
  const m = String(b).match(/(\d{2})\/(\d{2})$/);
  return m ? `jul-${m[1]} a jun-${m[2]}` : '';
}
export function horasDe(xs) {
  const r = { capacitaciones: 0, adicional: 0, total: 0, sinHoras: 0 };
  for (const x of xs) {
    if (['baja', 'ausente'].includes(x.visible ?? x.estado) || !x.curso) continue;
    if (x.curso.horas == null || x.curso.horas === '') { r.sinHoras++; continue; }
    const h = Number(x.curso.horas) || 0;
    r[esAdicional(x.curso) ? 'adicional' : 'capacitaciones'] += h; r.total += h;
  }
  return r;
}
// Horas y personas por yacimiento (o el agrupador que se pase), de mayor a menor.
export function horasPorGrupo(xs, grupoDe = (x) => x.yacimiento || 'Sin dato', keyDe = (x) => x.dni) {
  const m = new Map();
  for (const x of xs) {
    const g = grupoDe(x);
    if (!m.has(g)) m.set(g, { grupo: g, filas: [], personas: new Set() });
    const e = m.get(g); e.filas.push(x); e.personas.add(keyDe(x));
  }
  return [...m.values()].map((e) => ({ grupo: e.grupo, personas: e.personas.size, ...horasDe(e.filas) }))
    .sort((a, b) => b.total - a.total || b.personas - a.personas);
}
