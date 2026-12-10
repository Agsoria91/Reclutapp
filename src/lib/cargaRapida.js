// Reglas de Candidatos › Carga rápida de CVs (cálculo puro, con pruebas en tests/cargaRapida.test.js).
import { norm } from './format.js';
import { hasPerson, sectorMatches } from './kpis.js';

export const ESTADOS = {
  listo: 'Listo',
  revisar: 'Revisar nombre',
  sin_dni: 'Falta DNI',
  existe: 'Ya cargado',
  sin_texto: 'Sin texto',
  repetido: 'Repetido',
};
export const TIPOS_OK = /\.(pdf|docx)$/i;
export const ACEPTA = '.pdf,.docx,.doc,.jpg,.jpeg,.png';
export const MAX_MB = 10;

const soloDni = (d) => String(d || '').replace(/\D/g, '');

// fila: { nombre, dni, sinTexto, confianza, editadoNombre, quitada }
// existe(dni) → ficha existente o null. Devuelve el estado de cada fila (mismo orden).
export function estados(filas, existe) {
  const vistos = new Set();
  return filas.map((f) => {
    if (f.quitada) return 'quitada';
    const dni = soloDni(f.dni);
    if (dni && vistos.has(dni)) return 'repetido';
    if (dni) vistos.add(dni);
    if (f.sinTexto && !String(f.nombre || '').trim()) return 'sin_texto';
    if (dni && existe(dni)) return 'existe';
    if (!String(f.nombre || '').trim() || (f.confianza === 'baja' && !f.editadoNombre)) return 'revisar';
    if (!dni) return 'sin_dni';
    return 'listo';
  });
}

// Se guarda todo lo que tiene nombre y no está repetido ni quitado.
export const seGuarda = (f, est) => !['quitada', 'repetido', 'sin_texto'].includes(est) && !!String(f.nombre || '').trim();

// Sillas libres para una búsqueda: sin persona, de búsqueda externa (no movimiento interno),
// del área, sector y puesto elegidos; primero las de fecha objetivo más próxima.
export function sillasLibres(positions, { area, servicio, posicion } = {}) {
  if (!area) return [];
  const pos = norm(posicion);
  return positions
    .filter((p) => !hasPerson(p) && p.stage !== 'ingresado' && p.yacimiento === area)
    .filter((p) => !/interno/i.test(p.tipo_cobertura || ''))
    .filter((p) => !servicio || sectorMatches(servicio, p.sector))
    .filter((p) => !pos || norm(p.puesto).includes(pos) || pos.includes(norm(p.puesto)))
    .sort((a, b) => String(a.fecha_objetivo || '9999').localeCompare(String(b.fecha_objetivo || '9999')));
}

// Destino de cada fila: las fichas nuevas que se guardan toman las sillas libres en orden; el resto queda en stock.
export function destinos(filas, ests, sillas, { sentar }) {
  let i = 0;
  return filas.map((f, k) => {
    const e = ests[k];
    if (e === 'repetido') return { tipo: 'no', txt: 'No se guarda' };
    if (e === 'quitada') return { tipo: 'no', txt: 'Quitado' };
    if (!seGuarda(f, e)) return { tipo: 'no', txt: 'Falta el nombre' };
    if (e === 'existe') return { tipo: 'existe', txt: 'Completa ficha' };
    if (sentar && i < sillas.length) { const s = sillas[i++]; return { tipo: 'silla', silla: s, txt: `Silla ${s.yacimiento} · ${i}` }; }
    return { tipo: 'stock', txt: 'Stock' };
  });
}

export function resumen(filas, ests, dests) {
  const r = { archivos: 0, listos: 0, revisar: 0, sinTexto: 0, existe: 0, repetidos: 0, nuevas: 0, completa: 0, sillas: 0, stock: 0, guardar: 0 };
  filas.forEach((f, k) => {
    const e = ests[k];
    if (e === 'quitada') return;
    r.archivos++;
    if (e === 'listo') r.listos++;
    if (e === 'revisar' || e === 'sin_dni') r.revisar++;
    if (e === 'sin_texto') r.sinTexto++;
    if (e === 'existe') r.existe++;
    if (e === 'repetido') r.repetidos++;
    const d = dests[k];
    if (d.tipo === 'silla') { r.sillas++; r.nuevas++; }
    if (d.tipo === 'stock') { r.stock++; r.nuevas++; }
    if (d.tipo === 'existe') r.completa++;
  });
  r.guardar = r.nuevas + r.completa;
  return r;
}

// Ficha existente: solo se completan los datos vacíos (nunca se pisa lo cargado).
export function completarVacios(ref, f) {
  const out = {};
  for (const k of ['telefono', 'mail', 'localidad']) if (!String(ref[k] || '').trim() && String(f[k] || '').trim()) out[k] = f[k].trim();
  return out;
}

// Ficha nueva a partir de la fila y los datos comunes.
export function fichaNueva(f, comun, hoy) {
  const t = (x) => (String(x ?? '').trim() || null);
  return {
    nombre: t(f.nombre), dni: soloDni(f.dni) || null, telefono: t(f.telefono), mail: t(f.mail), localidad: t(f.localidad),
    area: t(comun.area), servicio: t(comun.servicio), posicion: t(comun.posicion), procedencia: t(comun.procedencia),
    stage: 'cv_recibido', cv_recibido: comun.cv_recibido || hoy, motivos_baja: [],
    cancelado: false, entrevista_ok: false, listo_ingreso: false,
  };
}
