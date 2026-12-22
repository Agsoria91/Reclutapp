// Estado global mínimo + carga de datos.
// La decisión de QUÉ datos viajan al navegador se toma acá y en la base:
//   - sin login de RRHH se leen SOLO las vistas *_public (sin campos sensibles);
//   - con login de RRHH se leen las tablas completas (RLS lo permite solo a staff).
import { sb, fetchAll } from './supabase.js';

const listeners = new Set();
export const state = {
  session: null,
  isStaff: false,
  canRead: false,  // RRHH o lector corporativo habilitado (sin esto no se carga ningún dato)
  authChecked: false,
  loading: true,
  error: null,
  stages: [],
  stageMap: {},
  positions: [],
  candidates: [],
  hires: [],
  nomina: [],
  historial: [],   // solo RRHH: quién pasó por cada silla
  sap: [],         // solo RRHH: maestro de posiciones ocupadas de SAP
  avisos: [],      // solo RRHH: avisos enviados a candidatos
  plantillas: [],  // solo RRHH: textos de los avisos
  evaluaciones: [], // solo RRHH: evaluaciones de entrevista (todas)
  misEntrevistas: [], // entrevistador: su lista (la base la recorta a su alcance)
  misSillas: [],   // entrevistador: sus sillas (datos generales, sin básico)
  misCumples: [],  // entrevistador: cumpleaños (día y mes) del personal de sus sillas
  tablaSalarial: [], // solo RRHH: bruto por vigencia, título, categoría y diagrama (convenio 644/12)
  puestosConvenio: [], // solo RRHH: puesto de convenio → categoría y título
  entrevistadores: [], // solo RRHH: supervisores con rol entrevistador y su alcance
  isEntrevistador: false,
  isFacilitador: false, // carga el parte diario de sus cuadrillas (solo por funciones de la base)
  isLiquidador: false,  // RRHH con permiso para la liquidación estimada
  isSeguimiento: false, // lector que abre el caso de cada persona (solo lectura, sin datos sensibles)
  isDotacion: false,    // lector que ve la Nómina y la Evolución con nombres (sin DNI, contacto ni sueldo)
  isOT: false,          // OT: ve todo lo de RRHH en solo lectura y pide abrir/cerrar sillas y movimientos
  isLaborales: false,   // Relaciones Laborales (Legales): ve candidatos, entrevistas y motivos de caída en solo lectura; valida con el sindicato en Validación RRLL (ve DNI, categoría y básico; marca "Validado")
  soloLectura: false,   // pantallas de RRHH sin edición (OT); la base igual rechaza cualquier cambio
  solicitudesOT: [],    // RRHH y OT: pedidos de abrir/cerrar sillas y movimientos internos
  loadedAt: null,
};

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { listeners.forEach((fn) => fn(state)); }
export function set(patch) { Object.assign(state, patch); emit(); }

export async function refreshAuth() {
  const { data } = await sb.auth.getSession();
  const session = data.session;
  let isStaff = false;
  let canRead = false;
  let isEntrevistador = false;
  let isFacilitador = false;
  let isLiquidador = false;
  let isSeguimiento = false;
  let isDotacion = false;
  let isOT = false;
  let isLaborales = false;
  if (session) {
    const [st, rd, en, fa, li, sg, dt, ot, lab] = await Promise.all([sb.rpc('is_staff'), sb.rpc('puede_leer'), sb.rpc('es_entrevistador'), sb.rpc('es_facilitador'), sb.rpc('is_liquidador'), sb.rpc('es_seguimiento'), sb.rpc('es_dotacion'), sb.rpc('es_ot'), sb.rpc('es_laborales')]);
    isOT = !ot.error && ot.data === true;
    isStaff = !st.error && st.data === true;
    canRead = isStaff || (!rd.error && rd.data === true);
    isEntrevistador = !isStaff && !en.error && en.data === true;
    isFacilitador = !isStaff && !fa.error && fa.data === true;
    isLiquidador = isStaff && !li.error && li.data === true;
    isSeguimiento = !isStaff && canRead && !sg.error && sg.data === true;
    isDotacion = !isStaff && canRead && !dt.error && dt.data === true;
    isLaborales = !isStaff && canRead && !lab.error && lab.data === true;
  }
  state.session = session;
  // OT recorre las mismas pantallas que RRHH (lee lo mismo), pero en solo lectura
  state.isStaff = isStaff || isOT;
  state.isOT = isOT;
  state.isLaborales = isLaborales;
  // OT y Laborales recorren pantallas de solo lectura (la base igual rechaza cualquier cambio)
  state.soloLectura = isOT || isLaborales;
  state.canRead = canRead;
  state.isEntrevistador = isEntrevistador;
  state.isFacilitador = isFacilitador;
  state.isLiquidador = isLiquidador;
  state.isSeguimiento = isSeguimiento || isOT;
  state.isDotacion = isDotacion || isOT;
  state.authChecked = true;
}

export async function loadAll({ silent = false } = {}) {
  // Sin cuenta habilitada no se pide NADA a la base (y la base tampoco lo daría).
  if (!state.canRead && !state.isEntrevistador && !state.isFacilitador) {
    set({ stages: [], stageMap: {}, positions: [], candidates: [], hires: [], nomina: [], historial: [], avisos: [], plantillas: [], sap: [], evaluaciones: [], misEntrevistas: [], loading: false, error: null });
    return;
  }
  // Facilitador: el parte lo pide su pantalla (mi_parte); acá solo las sillas de su alcance (Posiciones)
  if (!state.canRead && !state.isEntrevistador) {
    if (!silent) set({ loading: true, error: null });
    try {
      const [stages, sillas] = await Promise.all([fetchAll('stages', '*', 'orden'), sb.rpc('mis_sillas_facilitador')]);
      if (sillas.error) throw sillas.error;
      set({ stages, stageMap: Object.fromEntries(stages.map((s) => [s.code, s])), misSillas: sillas.data || [], positions: [], candidates: [], hires: [], nomina: [], loading: false, error: null, loadedAt: new Date() });
    } catch (e) { console.error(e); set({ loading: false, error: e.message || String(e) }); }
    return;
  }
  // Entrevistador (supervisor): solo su lista, ya recortada por la base a su alcance
  if (!state.canRead) {
    if (!silent) set({ loading: true, error: null });
    try {
      const [stages, mis, sillas, cumples] = await Promise.all([fetchAll('stages', '*', 'orden'), sb.rpc('mis_entrevistas'), sb.rpc('mis_sillas'), sb.rpc('mis_cumples')]);
      if (mis.error) throw mis.error;
      set({ stages, stageMap: Object.fromEntries(stages.map((s) => [s.code, s])), misEntrevistas: mis.data || [], misSillas: sillas.data || [], misCumples: cumples.data || [], positions: [], candidates: [], loading: false, error: null, loadedAt: new Date() });
    } catch (e) { console.error(e); set({ loading: false, error: e.message || String(e) }); }
    return;
  }
  if (!silent) set({ loading: true, error: null });
  try {
    const staff = state.isStaff;
    // Laborales (Relaciones Laborales): lector que ve el detalle de reclutamiento
    // (candidatos con nombre, entrevistas y motivos de caída), sin datos personales ni sueldos.
    const lab = state.isLaborales;
    const [stages, positions, candidates, terna, nomina, historial, avisos, plantillas, sap, evaluaciones, misEntrevistas, entrevistadores, tablaSalarial, puestosConvenio, resumenPost, movPendientes, sapPendientes, solicitudesOT] = await Promise.all([
      fetchAll('stages', '*', 'orden'),
      fetchAll(staff ? 'positions' : lab ? 'positions_laborales' : 'positions_public'),
      // OT: todo menos las observaciones médicas; Laborales: nombre y proceso, sin datos personales
      fetchAll(state.isOT ? 'candidates_ot' : lab ? 'candidates_laborales' : staff ? 'candidates' : 'candidates_public'),
      staff ? fetchAll('position_candidates', '*', 'added_at') : Promise.resolve([]),
      // lector con permiso Dotación: la nómina sin datos personales (vista nomina_dotacion)
      staff ? fetchAll('nomina', '*', 'nombre') : state.isDotacion ? fetchAll('nomina_dotacion', '*', 'nombre').catch(() => []) : Promise.resolve([]),
      // historial de sillas (motivos de caída): RRHH, OT y Laborales
      (staff || lab) ? fetchAll('position_history', '*', 'desde').catch((e) => { console.warn('historial', e); return []; }) : Promise.resolve([]),
      staff ? fetchAll('avisos', '*', 'enviado_at').catch(() => []) : Promise.resolve([]),
      staff ? fetchAll('plantillas_aviso', '*', 'orden').catch(() => []) : Promise.resolve([]),
      // maestro de posiciones ocupadas de SAP (solo RRHH)
      staff ? fetchAll('sap_posiciones', 'pos,dni,nombre,puesto,ceco', 'pos').catch(() => []) : Promise.resolve([]),
      // evaluaciones de entrevista: Laborales las ve por una vista sin la remuneración pretendida
      staff ? fetchAll('evaluaciones', '*', 'fecha').catch(() => []) : lab ? fetchAll('evaluaciones_laborales', '*', 'fecha').catch(() => []) : Promise.resolve([]),
      state.isEntrevistador ? sb.rpc('mis_entrevistas').then((r) => r.data || []) : Promise.resolve([]),
      staff ? fetchAll('entrevistadores', '*', 'email').catch(() => []) : Promise.resolve([]),
      staff ? fetchAll('tabla_salarial', '*', 'vigencia').catch(() => []) : Promise.resolve([]),
      staff ? fetchAll('puestos_convenio', '*', 'puesto').catch(() => []) : Promise.resolve([]),
      // postulaciones web nuevas y espacio de archivos usado (para la campanita)
      staff ? sb.rpc('resumen_postulaciones').then((r) => r.data || null, () => null) : Promise.resolve(null),
      // movimientos de personal entre sectores o yacimientos que informaron los facilitadores (sin ver)
      staff ? sb.from('nov_movimientos').select('id', { count: 'exact', head: true }).eq('avisar', true).is('visto_at', null).then((r) => r.count || 0, () => 0) : Promise.resolve(0),
      // cambios de la nómina SAP que esperan el OK de RRHH
      staff ? sb.from('nomina_sap_cambios').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente').then((r) => r.count || 0, () => 0) : Promise.resolve(0),
      // pedidos de OT (pendientes y últimos resueltos)
      staff ? sb.from('solicitudes_ot').select('*').order('created_at', { ascending: false }).limit(200).then((r) => r.data || [], () => []) : Promise.resolve([]),
    ]);
    const stageMap = Object.fromEntries(stages.map((s) => [s.code, s]));
    // Legajos = la nómina filtrada a quienes ingresaron por una silla (mismo registro)
    const hires = nomina.filter((n) => n.position_id || n.candidate_id);
    if (staff || lab) {
      const seat = new Map(positions.filter((p) => p.candidate_id).map((p) => [p.candidate_id, p]));
      candidates.forEach((c) => { c._silla = seat.get(c.id) || null; c._ternas = []; });
      // terna: candidatos en proceso para cada silla (el principal incluido)
      const cById = new Map(candidates.map((c) => [c.id, c]));
      const pById = new Map(positions.map((p) => [p.id, p]));
      positions.forEach((p) => { p._terna = []; });
      for (const t of terna) {
        const p = pById.get(t.position_id);
        const c = cById.get(t.candidate_id);
        if (!p || !c) continue;
        p._terna.push(c);
        c._ternas.push(p);
      }
    }
    if (staff || lab) {
      const porCand = new Map();
      for (const ev of evaluaciones) { if (!porCand.has(ev.candidate_id)) porCand.set(ev.candidate_id, []); porCand.get(ev.candidate_id).push(ev); }
      candidates.forEach((c) => { c._evals = porCand.get(c.id) || []; });
    }
    set({ stages, stageMap, positions, candidates, hires, nomina, historial, avisos, plantillas, sap, evaluaciones, misEntrevistas, entrevistadores, tablaSalarial, puestosConvenio, resumenPost, movPendientes, sapPendientes, solicitudesOT, loading: false, error: null, loadedAt: new Date() });
  } catch (e) {
    console.error(e);
    set({ loading: false, error: e.message || String(e) });
  }
}

export const stageOrder = (code) => state.stageMap[code]?.orden ?? -1;
export const stageLabel = (code) => state.stageMap[code]?.label ?? code;
