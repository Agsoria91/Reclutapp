// Lectura de la planilla de novedades ("Novedades Privados"): hoja UNIFICADO (un renglón por persona y día)
// y hojas de historial (Vacaciones, Mayor función, Guardias, Nómina Manejo, Reclamos, sanciones).
// Columnas por nombre de encabezado: los archivos de cada mes cambian el orden.
import { aHoras, alertaDia } from './horas.js';
import { serialAISO } from './xlsxRead.js';

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const sinTilde = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const num = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(',', '.');
  if (!s || s === '-' || s.startsWith('#')) return null;
  const n = Number(s); return Number.isFinite(n) ? n : null;
};
const txt = (v) => (v == null ? '' : String(v).trim());
const pers = (v) => { const s = txt(v).replace(/\.0$/, ''); return /^\d+$/.test(s) ? s : ''; };
const dniTxt = (v) => txt(v).replace(/\D/g, '');

// Columnas de conceptos de la hoja UNIFICADO → campos de nov_dias
const CONCEPTOS = {
  'DIA 50%': 'h50', 'DIA 100%': 'h100', FERIADO: 'fer', 'FERIADO NOC': 'fer_noc', NOC: 'noc', 'NOC 50%': 'noc50', 'NOC 100%': 'noc100', PASIVA: 'pasiva',
  VIAJE: 'viaje', VIANDA: 'vianda', 'VIANDA EXTRA': 'vianda_extra', 'DESAYUNO / MERIENDA': 'desayuno', 'MAYOR FUNCION': 'mayor_funcion',
  'DESARRAIGO AL 20%': 'desarraigo20', 'DESARRAIGO AL 10%': 'desarraigo10', 'AUSENCIA C/A': 'aus_ca', 'AUSENCIA S/A': 'aus_sa',
  'ENFERMEDAD /ART': 'enfermedad', VACACIONES: 'vacaciones', 'ARTICULO 8': 'art8', 'HS MANEJO 50%': 'manejo50', 'HORAS MANEJO 100%': 'manejo100',
  'ESPERA DIAG 8': 'espera8', 'ESPERA DIAG. 8': 'espera8', 'ESPERA DIAG 12': 'espera12', 'ESPERA DIAG. 12': 'espera12', CAMPAMENTO: 'campamento',
  'LIDER DE BUS': 'lider_bus', 'VIANDA ACUERDO 1,4': 'vianda_acuerdo', 'VIANDA ACUERDO': 'vianda_acuerdo', 'VIANDA PARO PLANTA': 'vianda_paro', 'VIANDA ACUERDO (PP)': 'vianda_acuerdo_pp',
};

function columnas(cab) {
  const H = cab.map(sinTilde);
  const idx = (n, desde = 0) => H.indexOf(n, desde);
  const ing = idx('INGRESO'); const egr = idx('EGRESO');
  const c = {
    id: idx('ID'), nombre: idx('APELLIDO Y NOMBRE'), apellido: idx('APELLIDO'), nombres: idx('NOMBRE') >= 0 ? idx('NOMBRE') : idx('NOMBRES'), dni: idx('DNI'), fac: idx('FACILITADOR'), yac: idx('YAC') >= 0 ? idx('YAC') : idx('YACIMIENTO'),
    cua: idx('CUADRILLA'), sec: idx('SEC') >= 0 ? idx('SEC') : idx('SECTOR'), diag: idx('DIAG'), loc: idx('LOC') >= 0 ? idx('LOC') : idx('LOCALIDAD'), obs: idx('OBSERVACION'),
    codigo: idx('B'), dia: idx('DIA M'), mes: idx('MES'), ing, egr, ing2: idx('INGRESO', ing + 1), egr2: idx('EGRESO', egr + 1),
  };
  // la primera columna "DIA" después de "DIA M" es el día de la semana; la segunda, las horas comunes
  c.semana = H.indexOf('DIA', c.dia + 1);
  c.h_dia = H.indexOf('DIA', c.semana + 1);
  c.conceptos = Object.entries(CONCEPTOS).map(([n, k]) => [idx(n), k]).filter(([i]) => i >= 0);
  // planillas 2025: sin columna "B"; el código del día viene en "DIAGRAMA"
  if (c.codigo < 0 && c.diag < 0) c.codigo = idx('DIAGRAMA');
  return c;
}

// "WS" (Well Services) es un sector, no un yacimiento; "LTN 1" es LT1N.
// Un diagrama en la columna del yacimiento ("9x3", "5x2": pasa en la planilla de LBAS 2025) no es proyecto.
export function yacSector(yac) {
  const y = sinTilde(yac).replace(/\s+/g, ' ');
  if (/^#/.test(y)) return { yacimiento: '', sector: '' }; // #N/A, #REF! de Excel: se completa desde la Nómina
  if (/^\d+ ?X ?\d+$/.test(y)) return { yacimiento: '', sector: '', diagrama: y.replace(/ /g, '').toLowerCase() };
  if (y === 'WS' || y === 'WELL SERVICES') return { yacimiento: '', sector: 'Well Services' };
  if (/^LT ?N ?1$|^LT1 ?N$/.test(y)) return { yacimiento: 'LT1N', sector: '' };
  // La Jarilla y ADIS se agrupan en el proyecto ASAL (criterio del usuario, 16/12/2026).
  if (y === 'LA JARILLA' || y === 'JARILLA' || y === 'ADIS') return { yacimiento: 'ASAL', sector: '' };
  return { yacimiento: txt(yac), sector: '' };
}

const diagramaLimpio = (d) => txt(d).replace(/\s*\([A-Z]\)\s*$/, '').replace(/\s+/g, '').replace(/^#.*/, '');
const turnoLetra = (d) => /\(([ABS])\)/.exec(txt(d))?.[1] || null;

// hojas: [{ nombre, filas }] de leerXlsx. anio: año del período (la planilla solo trae el mes).
export function leerNovedades(hojas, { anio } = {}) {
  const hoja = (n) => hojas.find((h) => sinTilde(h.nombre) === sinTilde(n));
  const u = hoja('UNIFICADO');
  if (!u) throw new Error('El archivo no tiene la hoja UNIFICADO.');
  const cab = u.filas[0] || [];
  const c = columnas(cab);
  if (c.id < 0 || c.dia < 0 || c.mes < 0) throw new Error('No se encontraron las columnas ID, DIA M y MES en la hoja UNIFICADO.');
  const filas = u.filas.slice(1).filter((r) => pers(r[c.id]) && num(r[c.dia]));
  // Mes vencido: la planilla trae las novedades de un mes calendario (FEB) y el período es el mes siguiente,
  // en el que se liquidan (Marzo). Si trae DIC y ENE (formato anterior), el mes de las novedades es ENE y DIC es del año anterior.
  const mesDe = (r) => MESES[sinTilde(r[c.mes]).toLowerCase().slice(0, 3)];
  const mesesFila = [...new Set(filas.map(mesDe).filter(Boolean))];
  if (!mesesFila.length) throw new Error('No se pudo leer el mes de la planilla (columna MES).');
  const mes = mesesFila.includes(1) && mesesFila.includes(12) ? 1 : Math.max(...mesesFila);
  const y = anio || new Date().getFullYear();
  const periodo = mes === 12 ? `${y + 1}-01-01` : `${y}-${String(mes + 1).padStart(2, '0')}-01`;
  const fechaDe = (r) => {
    const m = mesDe(r) || mes;
    const yy = m > mes ? y - 1 : y;
    return `${yy}-${String(m).padStart(2, '0')}-${String(num(r[c.dia])).padStart(2, '0')}`;
  };
  const nombreDe = (r) => (c.nombre >= 0 ? txt(r[c.nombre]) : [txt(r[c.apellido]), txt(r[c.nombres])].filter(Boolean).join(', '));
  const personas = new Map();
  let conDatos = 0;
  for (const r of filas) {
    const id = pers(r[c.id]);
    if (!personas.has(id)) {
      const ys = yacSector(r[c.yac]);
      personas.set(id, { nro_pers: id, dni: dniTxt(r[c.dni]), nombre: nombreDe(r), facilitador: txt(r[c.fac]), yacimiento: ys.yacimiento, sector: txt(r[c.sec]) || ys.sector,
        cuadrilla: txt(r[c.cua]).replace(/^#.*/, '') || ys.sector, diagrama: diagramaLimpio(r[c.diag]) || ys.diagrama || '', turno: turnoLetra(r[c.diag]), localidad: txt(r[c.loc]), observacion: txt(r[c.obs]), dias: [] });
    }
    const p = personas.get(id);
    if (!p.turno && turnoLetra(r[c.diag])) p.turno = turnoLetra(r[c.diag]);
    if (!p.diagrama && diagramaLimpio(r[c.diag])) p.diagrama = diagramaLimpio(r[c.diag]);
    const dia = { fecha: fechaDe(r), semana: txt(r[c.semana]),
      codigo: c.codigo >= 0 ? txt(r[c.codigo]).replace(/^0$|^#.*/, '') || null : null,
      ing: aHoras(num(r[c.ing])), egr: aHoras(num(r[c.egr])), ing2: c.ing2 >= 0 ? aHoras(num(r[c.ing2])) : null, egr2: c.egr2 >= 0 ? aHoras(num(r[c.egr2])) : null,
      h_dia: c.h_dia >= 0 ? num(r[c.h_dia]) : null };
    for (const [i, k] of c.conceptos) { const v = num(r[i]); if (v) dia[k] = v; }
    if (dia.ing != null || dia.codigo || c.conceptos.some(([, k]) => dia[k])) conDatos++;
    dia.alerta = alertaDia(dia);
    p.dias.push(dia);
  }
  // el diagrama 5x2 no lleva letra de turno
  for (const p of personas.values()) if (/^5x2/i.test(p.diagrama)) p.turno = 'Y';
  return { periodo, personal: [...personas.values()], conDatos, historial: leerHistorial(hojas, periodo) };
}

// Hojas de historial → [{ nro_pers, nombre, fecha, tipo, detalle }]
export function leerHistorial(hojas, periodo) {
  const out = [];
  const tabla = (h) => { const cab = (h.filas[0] || []).map(sinTilde); return { cab, filas: h.filas.slice(1).filter((r) => r.some((x) => x != null && x !== '')) }; };
  const col = (cab, ...ns) => { for (const n of ns) { const i = cab.indexOf(sinTilde(n)); if (i >= 0) return i; } return -1; };
  const fecha = (v) => (typeof v === 'number' ? serialAISO(v) : /^\d{4}-\d{2}-\d{2}/.test(txt(v)) ? txt(v).slice(0, 10) : null);
  const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
  for (const h of hojas) {
    const n = sinTilde(h.nombre);
    const { cab, filas } = tabla(h);
    const iId = col(cab, 'ID LOC', 'ID'); const iNom = col(cab, 'APELLIDO Y NOMBRE', 'APELLIDO', 'PERSONA');
    if (n === 'VACACIONES') {
      const iD = col(cab, 'DESDE'); const iH = col(cab, 'HASTA'); const iC = col(cab, 'DIAS A LIQUIDAR', 'CANTIDAD');
      filas.forEach((r) => { const d = fecha(r[iD]); const hs = fecha(r[iH]); if (pers(r[iId])) out.push({ nro_pers: pers(r[iId]), nombre: txt(r[iNom]), fecha: d, tipo: 'vacaciones', detalle: `${ddmm(d)} al ${ddmm(hs)} · ${num(r[iC]) ?? '?'} días` }); });
    } else if (n === 'MAYOR FUNCION') {
      const iO = col(cab, 'OBSERVACION');
      filas.forEach((r) => { if (pers(r[iId]) && txt(r[iO])) out.push({ nro_pers: pers(r[iId]), nombre: txt(r[iNom]), fecha: periodo, tipo: 'mayor_funcion', detalle: txt(r[iO]) }); });
    } else if (n === 'GUARDIAS') {
      const meses = cab.map((x, i) => [x, i]).filter(([x]) => ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'].includes(x));
      const iO = col(cab, 'OBSERVACION');
      filas.forEach((r) => {
        const m = meses.filter(([, i]) => num(r[i]) != null).map(([x, i]) => `${x[0]}${x.slice(1).toLowerCase()}: ${num(r[i])}`);
        if (pers(r[iId]) && m.length) out.push({ nro_pers: pers(r[iId]), nombre: txt(r[iNom]), fecha: periodo, tipo: 'guardias', detalle: m.join(' · ') + (txt(r[iO]) ? ` (${txt(r[iO])})` : '') });
      });
    } else if (n === 'NOMINA MANEJO') {
      const iC = col(cab, 'CANTIDAD'); const iCon = col(cab, 'MANEJA CON');
      filas.forEach((r) => { if (pers(r[iId]) && num(r[iC])) out.push({ nro_pers: pers(r[iId]), nombre: txt(r[iNom]), fecha: periodo, tipo: 'manejo', detalle: `${num(r[iC])} h de manejo${txt(r[iCon]) && !txt(r[iCon]).startsWith('#') ? ` · con ${txt(r[iCon])}` : ''}` }); });
    } else if (col(cab, 'RECLAMO') >= 0 && iId >= 0) {
      const iR = col(cab, 'RECLAMO'); const iP = col(cab, 'PLANILLA', 'OBSERVACION');
      filas.forEach((r) => { if (pers(r[iId]) && txt(r[iR])) out.push({ nro_pers: pers(r[iId]), nombre: txt(r[iNom]), fecha: periodo, tipo: 'reclamo', detalle: txt(r[iR]) + (txt(r[iP]) ? ` · ${txt(r[iP])}` : '') }); });
    } else if (col(cab, 'SANCION') >= 0) {
      const iS = col(cab, 'SANCION'); const iM = col(cab, 'MOTIVO'); const iE = col(cab, 'EJECUCION');
      filas.forEach((r) => { if (txt(r[iNom]) && txt(r[iS])) out.push({ nro_pers: '', nombre: txt(r[iNom]), fecha: periodo, tipo: 'sancion', detalle: [txt(r[iS]), txt(r[iM]), txt(r[iE])].filter(Boolean).join(' · ') }); });
    }
  }
  return out;
}

// Sanciones vienen sin ID: se cruzan por apellido y primer nombre con el personal del período
export function vincularPorNombre(historial, personal) {
  const clave = (s) => sinTilde(s).split(/\s+/).slice(0, 2).join(' ');
  const mapa = new Map(personal.map((p) => [clave(p.nombre), p.nro_pers]));
  return historial.map((h) => (h.nro_pers ? h : { ...h, nro_pers: mapa.get(clave(h.nombre)) || '' }));
}

// Cruce con la Nómina: primero por número de personal (ID de la planilla), si no por DNI.
// Si el Nº de personal lleva a alguien con otro DNI (planillas 2025 con IDs propios), manda el DNI.
// Devuelve { porNro, porDni, sinCruce, completarNro: [{ id, nro_pers }] } y deja nomina_id en cada persona.
export function vincularNomina(personal, nomina) {
  const limpio = (v) => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const porNro = new Map(); const porDni = new Map();
  for (const n of nomina) {
    if (limpio(n.nro_pers)) porNro.set(limpio(n.nro_pers), n);
    if (limpio(n.dni)) porDni.set(limpio(n.dni), n);
  }
  const res = { porNro: 0, porDni: 0, sinCruce: [], completarNro: [] };
  for (const p of personal) {
    let n = porNro.get(limpio(p.nro_pers));
    if (n && limpio(p.dni) && limpio(n.dni) && limpio(n.dni) !== limpio(p.dni)) n = null;
    if (n) res.porNro++;
    else if ((n = porDni.get(limpio(p.dni)))) {
      res.porDni++;
      if (!limpio(n.nro_pers)) res.completarNro.push({ id: n.id, nro_pers: p.nro_pers });
    } else res.sinCruce.push(p);
    p.nomina_id = n?.id || null;
    // sin proyecto en la planilla (Well Services viene como sector): se toma el yacimiento de la Nómina
    if (n && !p.yacimiento && n.yacimiento) p.yacimiento = n.yacimiento;
  }
  return res;
}
