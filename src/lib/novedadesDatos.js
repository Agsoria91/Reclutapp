// Lectura y grabación de novedades (parte diario) en la base. Solo RRHH lee las tablas directo;
// el facilitador usa las funciones mi_parte / guardar_dia.
import { sb } from './supabase.js';
import { vincularNomina, vincularPorNombre } from './novedadesImport.js';

const cache = new Map();
export const limpiarCache = (periodo) => (periodo ? cache.delete(periodo) : cache.clear());
export const mesSiguiente = (p) => { const [y, m] = p.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; };
export const mesAnterior = (p) => { const [y, m] = p.split('-').map(Number); return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`; };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombreMes = (p) => (p ? `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}` : '');
export const nombreMesMay = (p) => { const s = nombreMes(p); return s.charAt(0).toUpperCase() + s.slice(1); };

async function paginado(armar, size = 1000) {
  const out = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await armar().range(from, from + size - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < size) break;
  }
  return out;
}

export async function periodos() {
  const { data, error } = await sb.from('nov_periodos').select('*').order('periodo', { ascending: false });
  if (error) throw error;
  return data;
}

// Personal y días de un período (RRHH)
export async function cargarPeriodo(periodo, { forzar = false } = {}) {
  if (!forzar && cache.has(periodo)) return cache.get(periodo);
  const fin = mesSiguiente(periodo);
  const [personal, dias, envios, historial] = await Promise.all([
    paginado(() => sb.from('nov_personal').select('*').eq('periodo', periodo).order('id')),
    paginado(() => sb.from('nov_dias').select('*').gte('fecha', periodo).lt('fecha', fin).order('personal_id').order('fecha')),
    sb.from('nov_envios').select('*').eq('periodo', periodo).then((r) => r.data || []),
    paginado(() => sb.from('nov_historial').select('*').eq('periodo', periodo).order('id')),
  ]);
  const porPersona = new Map(personal.map((p) => [p.id, []]));
  for (const d of dias) porPersona.get(d.personal_id)?.push(d);
  for (const p of personal) p.dias = porPersona.get(p.id) || [];
  personal.sort((a, b) => `${a.cuadrilla || ''} ${a.nombre}`.localeCompare(`${b.cuadrilla || ''} ${b.nombre}`, 'es'));
  const r = { periodo, personal, envios, historial };
  cache.set(periodo, r);
  return r;
}

const CAMPOS_DIA = ['codigo', 'ing', 'egr', 'ing2', 'egr2', 'h_dia', 'h50', 'h100', 'noc', 'noc50', 'noc100', 'fer', 'fer_noc', 'pasiva', 'viaje', 'vianda', 'vianda_extra', 'desayuno',
  'mayor_funcion', 'desarraigo20', 'desarraigo10', 'aus_ca', 'aus_sa', 'enfermedad', 'vacaciones', 'art8', 'manejo50', 'manejo100', 'ft_pago', 'observacion'];
const enTandas = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

// Graba una planilla leída con leerNovedades: reemplaza el personal y los días del período que vienen en el archivo,
// cruza con la Nómina y guarda el historial (vacaciones, mayor función, guardias, manejo, reclamos, sanciones).
export async function grabarPlanilla(leida, { archivo, nomina, completarNro = true, progreso = () => {} }) {
  const { periodo } = leida;
  const cruce = vincularNomina(leida.personal, nomina);
  progreso('Período');
  let r = await sb.from('nov_periodos').upsert({ periodo, archivo, importado_at: new Date().toISOString() }, { onConflict: 'periodo' });
  if (r.error) throw r.error;
  progreso('Personal');
  const filasP = leida.personal.map((p) => ({ periodo, nro_pers: p.nro_pers, nomina_id: p.nomina_id, dni: p.dni || null, nombre: p.nombre, yacimiento: p.yacimiento || null,
    cuadrilla: p.cuadrilla || null, diagrama: p.diagrama || null, turno: p.turno || null, facilitador: p.facilitador || null, localidad: p.localidad || null, observacion: p.observacion || null }));
  const ids = new Map();
  for (const t of enTandas(filasP, 300)) {
    r = await sb.from('nov_personal').upsert(t, { onConflict: 'periodo,nro_pers' }).select('id,nro_pers');
    if (r.error) throw r.error;
    r.data.forEach((x) => ids.set(x.nro_pers, x.id));
  }
  const idList = [...ids.values()];
  progreso('Días');
  for (const t of enTandas(idList, 150)) {
    r = await sb.from('nov_dias').delete().in('personal_id', t);
    if (r.error) throw r.error;
  }
  const filasD = leida.personal.flatMap((p) => p.dias.map((d) => {
    const o = { personal_id: ids.get(p.nro_pers), fecha: d.fecha };
    for (const k of CAMPOS_DIA) if (d[k] != null && d[k] !== '') o[k] = d[k];
    return o;
  }));
  let hechos = 0;
  for (const t of enTandas(filasD, 1000)) {
    r = await sb.from('nov_dias').insert(t);
    if (r.error) throw r.error;
    hechos += t.length; progreso(`Días ${hechos} de ${filasD.length}`);
  }
  progreso('Historial');
  r = await sb.from('nov_historial').delete().eq('periodo', periodo).eq('origen', 'planilla');
  if (r.error) throw r.error;
  const nomPorNro = new Map(leida.personal.map((p) => [p.nro_pers, p.nomina_id]));
  const hist = vincularPorNombre(leida.historial, leida.personal).map((h) => ({ nro_pers: h.nro_pers || null, nomina_id: nomPorNro.get(h.nro_pers) || null, nombre: h.nombre || null,
    periodo, fecha: h.fecha || periodo, tipo: h.tipo, detalle: h.detalle, origen: 'planilla' }));
  for (const t of enTandas(hist, 500)) { r = await sb.from('nov_historial').insert(t); if (r.error) throw r.error; }
  let completados = 0;
  if (completarNro) {
    for (const c of cruce.completarNro) {
      r = await sb.from('nomina').update({ nro_pers: c.nro_pers }).eq('id', c.id).is('nro_pers', null);
      if (!r.error) completados++;
    }
  }
  limpiarCache(periodo);
  return { personas: filasP.length, dias: filasD.length, historial: hist.length, cruce, completados };
}

// Resumen por mes de una persona (vista nov_resumen) + historial cargado
export async function historialPersona({ nominaId, nroPers }) {
  const filtro = (q) => (nominaId && nroPers ? q.or(`nomina_id.eq.${nominaId},nro_pers.eq.${nroPers}`) : nominaId ? q.eq('nomina_id', nominaId) : q.eq('nro_pers', nroPers));
  const [res, hist] = await Promise.all([
    filtro(sb.from('nov_resumen').select('*')).order('periodo', { ascending: false }),
    filtro(sb.from('nov_historial').select('*')).order('fecha', { ascending: false }),
  ]);
  if (res.error) throw res.error;
  if (hist.error) throw hist.error;
  return { meses: res.data, historial: hist.data };
}

export async function parametrosLiq(periodo) {
  const { data, error } = await sb.from('liq_parametros').select('*').order('vigencia');
  if (error) throw error;
  if (!data.length) return null;
  return [...data].reverse().find((x) => x.vigencia <= periodo) || data[0];
}
