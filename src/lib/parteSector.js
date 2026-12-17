// Parte diario por sector (Facilitador): proyección de días según el diagrama, estado de hoy,
// resumen del sector, agrupación por cuadrilla y pendientes del día. Cálculos puros (con pruebas).
import { largoCiclo, tipoCodigo, alertaDia } from './horas.js';

const sumar = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Código esperado de un día sin cargar: el mismo día de un ciclo anterior ya cargado (hasta 4 ciclos atrás).
export function proyectar(persona, fecha) {
  const porFecha = new Map((persona.dias || []).filter((d) => d.codigo).map((d) => [d.fecha, d.codigo]));
  if (porFecha.has(fecha)) return null;
  const L = largoCiclo(persona.diagrama);
  for (let k = 1; k <= 4; k++) {
    const c = porFecha.get(sumar(fecha, -L * k));
    if (c) return c;
  }
  return null;
}

// Estado de una persona en una fecha: trabaja | franco | novedad | sin (sin cargar ni proyección)
export function estadoDia(persona, fecha) {
  const d = (persona.dias || []).find((x) => x.fecha === fecha && x.codigo);
  const codigo = d?.codigo || proyectar(persona, fecha);
  const t = tipoCodigo(codigo);
  const estado = t === 'vacio' ? 'sin' : t === 'franco' ? 'franco' : t === 'lic' || t === 'vac' ? 'novedad' : 'trabaja';
  return { estado, codigo: codigo || '', cargado: !!d };
}

export function resumenSector(personas, fecha) {
  const r = { total: personas.length, trabaja: 0, franco: 0, novedad: 0, sin: 0, sinCargar: 0, horasExtra: 0 };
  for (const p of personas) {
    const e = estadoDia(p, fecha);
    r[e.estado]++;
    if (!e.cargado) r.sinCargar++;
    for (const d of p.dias || []) r.horasExtra += (Number(d.h50) || 0) + (Number(d.h100) || 0);
  }
  r.horasExtra = Math.round(r.horasExtra * 10) / 10;
  return r;
}

// [{ cuadrilla, personas, trabajando }] ordenado por nombre; "Sin cuadrilla" al final
export function porCuadrilla(personas, fecha) {
  const g = new Map();
  for (const p of personas) { const k = p.cuadrilla || ''; if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  return [...g.entries()].sort((a, b) => (!a[0]) - (!b[0]) || a[0].localeCompare(b[0], 'es', { numeric: true }))
    .map(([cuadrilla, ps]) => ({ cuadrilla, personas: ps, trabajando: ps.filter((p) => estadoDia(p, fecha).estado === 'trabaja').length }));
}

// Lo que el facilitador tiene que resolver hoy: alertas de carga del mes y personal sin cargar hoy
export function paraResolver(personas, fecha) {
  const xs = [];
  for (const p of personas) {
    for (const d of p.dias || []) { const al = d.fecha <= fecha && alertaDia(d); if (al) xs.push({ tipo: 'alerta', persona: p, fecha: d.fecha, texto: al }); }
  }
  xs.sort((a, b) => b.fecha.localeCompare(a.fecha));
  const sin = personas.filter((p) => !(p.dias || []).some((d) => d.fecha === fecha && d.codigo));
  if (sin.length) xs.unshift({ tipo: 'sincargar', personas: sin, fecha, texto: `${sin.length} ${sin.length === 1 ? 'persona' : 'personas'} sin cargar hoy` });
  return xs;
}

// Días que faltan para el cierre de la quincena (15 o fin de mes)
export function diasParaQuincena(fecha) {
  const d = Number(fecha.slice(8, 10));
  if (d <= 15) return 15 - d;
  const [y, m] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate() - d;
}

// Sector de cada persona del parte: el del parte, si no el de la Nómina; si falta, el de su misma cuadrilla en el mismo
// yacimiento (cuando al menos el 75 % es de un sector) y, por último, por palabras de la cuadrilla (mantenimiento).
const MANT = /mant|mtto|mec[aá]n|el[eé]ctr|instrum|generaci|soldad|i&c|engrase|compresi[oó]n mec|valvul/i;
export function sectoresDe(personal = [], nominaPorId = new Map()) {
  const out = new Map();
  const cuenta = new Map();
  const clave = (p) => `${p.yacimiento || ''}|${String(p.cuadrilla || '').trim().toLowerCase()}`;
  for (const p of personal) {
    const s = String(p.sector || nominaPorId.get(p.nomina_id)?.sector || '').trim();
    if (!s) continue;
    out.set(p.id, s);
    const m = cuenta.get(clave(p)) || new Map(); m.set(s, (m.get(s) || 0) + 1); cuenta.set(clave(p), m);
  }
  for (const p of personal) {
    if (out.has(p.id)) continue;
    const m = cuenta.get(clave(p));
    const orden = m ? [...m].sort((a, b) => b[1] - a[1]) : [];
    const total = orden.reduce((a, x) => a + x[1], 0);
    if (orden.length && orden[0][1] / total >= 0.75) out.set(p.id, orden[0][0]); // solo si la cuadrilla es claramente de un sector
    else if (MANT.test(p.cuadrilla || '')) out.set(p.id, 'Mantenimiento');
  }
  return out;
}
