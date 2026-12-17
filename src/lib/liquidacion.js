// Liquidación estimada CCT 644/12 con las fórmulas de la "Simulación PP" (hoja Simu PP LT2E).
// Los montos (básicos y adicionales) vienen de la tabla liq_parametros: no están en el código.
// Es una estimación: no incluye vacaciones ni licencias con su valor propio, SAC ni retenciones reales.

// Acuerdo LT2E (homologado 26/11/2026): adicional por nivel de competencia sobre básico + zona + adicional de turno.
// Es remunerativo y base de SAC y licencias, pero no de horas extra, presentismo ni desarraigo. Código SAP: a confirmar.
export const LT2E_DESDE = '2026-12-01';
export const LT2E_NIVELES = { 1: ['Básico', 0.15], 2: ['Intermedio', 0.35], 3: ['Avanzado', 0.6] };
export const TITULO_III = new Set(['IV', 'VI', 'VII', 'VIII', 'X']);
export const NETO = 0.76;
export const ADICIONALES = [
  ['antig', 'Antigüedad (por año)'], ['viaje', 'Hora de viaje'], ['vianda', 'Vianda'], ['vianda_extra', 'Vianda extra'], ['desayuno', 'Desayuno / merienda'],
  ['paz', 'Bono paz social'], ['yac', 'Adicional yacimiento / producción'], ['disp', 'Adicional disponibilidad'], ['gp', 'Guardia pasiva (día)'],
  ['lavado', 'Lavado de mameluco'], ['torre', 'Adicional torre'], ['nr1', 'Asignación no remunerativa CCT 644/12'], ['nr2', 'Asignación Vaca Muerta'],
];
const TOT = ['h50', 'h100', 'noc', 'noc50', 'noc100', 'fer', 'fer_noc', 'viaje', 'vianda', 'vianda_extra', 'desayuno', 'pasiva', 'desarraigo20', 'desarraigo10', 'mayor_funcion', 'aus_ca', 'aus_sa'];

// Suma los días del parte de una persona
export function totalesMes(dias = []) {
  const t = Object.fromEntries(TOT.map((k) => [k, 0]));
  t.ausencias = 0; t.licencias = 0; t.trabajados = 0;
  for (const d of dias) {
    for (const k of TOT) t[k] += Number(d[k]) || 0;
    const c = String(d.codigo || '').toUpperCase();
    if (c === 'AU') t.ausencias++;
    if (['V', 'VF', 'LM', 'LMF', 'ART', 'ARTF'].includes(c) || Number(d.vacaciones) || Number(d.enfermedad)) t.licencias++;
    if (d.ing != null && d.ing !== '') t.trabajados++;
  }
  return t;
}

export function basicoZona(cat, basicos) {
  const b = Number(basicos?.[cat]);
  if (!b) return null;
  return TITULO_III.has(cat) ? [b, b * 1.33 * 0.85] : [b, b * 0.85];
}

export function aniosAl(desde, hasta) {
  if (!desde) return 0;
  const [y1, m1, d1] = desde.slice(0, 10).split('-').map(Number); const [y2, m2, d2] = hasta.slice(0, 10).split('-').map(Number);
  return Math.max(0, y2 - y1 - ((m2 < m1 || (m2 === m1 && d2 < d1)) ? 1 : 0));
}
const finDeMes = (periodo) => { const [y, m] = periodo.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

// turno según la letra del diagrama (A, B, S) o 5x2; si no hay letra, A con noches y B solo de día
export function turnoDe({ turno, diagrama = '' }, conNoches = false) {
  if (/^5\s*x\s*2/i.test(diagrama) || turno === 'Y') return 'Y';
  if (['A', 'B', 'S'].includes(turno)) return turno;
  return conNoches ? 'A' : 'B';
}

// p: { categoria, desde, turno, diagrama, periodo ('AAAA-MM-01'), mayorFuncionCat }
export function liquidar(p, tot, params) {
  const obs = [];
  const cat = String(p.categoria || '').trim().toUpperCase();
  if (!cat) return { sin: 'Sin categoría en la Nómina' };
  const bzr = basicoZona(cat, params.basicos);
  if (!bzr) return { sin: `Categoría ${cat} sin valor en los parámetros` };
  const A = params.adicionales || {};
  const ad = (k) => Number(A[k]) || 0;
  const [y, m] = p.periodo.split('-').map(Number);
  const fin = finDeMes(p.periodo);
  const anios = aniosAl(p.desde, fin);
  let fac = 1;
  if (p.desde && Number(p.desde.slice(0, 4)) === y && Number(p.desde.slice(5, 7)) === m) {
    const dia = Number(p.desde.slice(8, 10)); fac = (30 - dia + 1) / 30;
    obs.push(`Ingresó el ${String(dia).padStart(2, '0')}/${String(m).padStart(2, '0')}: fijos proporcionales a ${30 - dia + 1} días`);
  }
  const turno = turnoDe(p, (tot.noc || 0) + (tot.noc50 || 0) + (tot.noc100 || 0) > 0);
  const t3 = TITULO_III.has(cat);
  const b = bzr[0] * fac; const z = bzr[1] * fac; const base = b + z;
  let tA = 0; let tB = 0; let tY = 0; let dOp = 0; let torre = 0; let turnoTxt;
  if (t3) { tA = b * 0.33; turnoTxt = 'Título III · 33 %'; }
  else {
    if (turno === 'A') tA = base * 0.33;
    if (turno === 'B') tB = base * 0.22;
    if (turno === 'Y') { tY = base * 0.05; dOp = base * 0.17; }
    if (turno === 'S') torre = ad('torre') * fac;
    turnoTxt = { A: 'A · 33 %', B: 'B · 22 %', S: 'Torre', Y: 'Yacimiento + disponibilidad' }[turno];
  }
  const ant = anios * ad('antig') * fac; const disp = ad('disp') * fac; const yac = ad('yac') * fac; const paz = ad('paz') * fac;
  const Bh = (b + z + tA + tB + tY + dOp + ant + disp + yac + paz) / 180;
  const I = [];
  const add = (cod, txt, cant, imp, nr = false) => { if (imp) I.push({ cod, txt, cant, importe: Math.round(imp), nr }); };
  add('10', `Sueldo básico · Cat. ${cat}`, '', b); add('35', 'Adicional zona', '', z); add('80', 'Adicional torre', '', torre);
  add('1730', 'Turno A', '', tA); add('1731', 'Turno B', '', tB); add('1732', 'Adicional turno yacimiento', '', tY); add('1733', 'Disponibilidad operativa', '', dOp);
  add('2000', `Antigüedad · ${anios} años`, anios, ant);
  const niv = LT2E_NIVELES[Number(p.nivelLT2E) || 0];
  const esLT2E = String(p.yacimiento || '').toUpperCase().replace(/\s/g, '') === 'LT2E';
  if (niv && p.periodo >= LT2E_DESDE) {
    if (esLT2E) add('LT2E', `Adicional competencia LT2E · ${niv[0]} ${Math.round(niv[1] * 100)} %`, '', (b + z + tA + tB + tY) * niv[1]);
    else obs.push(`Nivel ${niv[0]} acreditado, pero este mes no figura en LT2E: sin adicional de competencia`);
  }
  const viaje = tot.viaje * ad('viaje');
  const F7 = tot.h50 * Bh * 1.5; const F8 = tot.h100 * Bh * 2; const F9 = tot.noc * Bh / 7.5; const F10 = tot.noc50 * Bh * 1.5 * 1.133; const F11 = tot.noc100 * Bh * 2 * 1.133;
  const F12 = tot.fer * Bh * 2; const F13 = tot.fer_noc * Bh * 2 * 1.1333;
  add('1682', 'Horas de viaje', tot.viaje, viaje);
  add('1703', 'Horas extra 50 %', tot.h50, F7); add('1704', 'Horas extra 100 %', tot.h100, F8);
  add('1713', 'Horas nocturnas', tot.noc, F9); add('1714', 'Horas nocturnas 50 %', tot.noc50, F10); add('1715', 'Horas nocturnas 100 %', tot.noc100, F11);
  add('1716', 'Horas feriado', tot.fer, F12); add('1717', 'Horas feriado nocturnas', tot.fer_noc, F13);
  let mf = 0;
  if (tot.mayor_funcion) {
    const sup = basicoZona(String(p.mayorFuncionCat || '').toUpperCase(), params.basicos);
    if (sup && sup[0] + sup[1] > bzr[0] + bzr[1]) { mf = (sup[0] + sup[1] - bzr[0] - bzr[1]) / 30 * tot.mayor_funcion; add('MF', `Mayor función · Cat. ${String(p.mayorFuncionCat).toUpperCase()}`, tot.mayor_funcion, mf); }
    else obs.push(`Mayor función ${tot.mayor_funcion} días: categoría destino no identificada`);
  }
  const s = b + z + F7 + F8 + F9 + F10 + F11 + paz + tY + tB + tA + dOp + ant;
  const d10 = Math.min(tot.desarraigo10, 30); const d20 = Math.min(tot.desarraigo20, 30);
  const F19 = d10 * s * 0.1 / 30; const F20 = d20 * s * 0.2 / 30;
  add('3129', 'Desarraigo 10 %', d10, F19); add('3244', 'Permanencia en campamento 20 %', d20, F20);
  const lav = 2 * ad('lavado'); add('3249', 'Lavado de mameluco', 2, lav);
  const gp = Math.min(tot.pasiva, 30); const F23 = gp * ad('gp'); add('3255', 'Guardias pasivas', gp, F23);
  add('3369', 'Adicional disponibilidad', '', disp); add('3389', 'Adicional yacimiento / producción', '', yac); add('3542', 'Bono paz social', '', paz);
  const aus = (tot.aus_ca || 0) + (tot.aus_sa || 0) + (tot.ausencias || 0);
  const basePres = torre + b + z + viaje + F7 + F8 + F9 + F10 + F11 + F12 + F13 + tA + tB + tY + dOp + ant + lav + F23 + disp + yac + paz + F19 + F20;
  add('3254', 'Presentismo 6 %', '', aus ? 0 : basePres * 0.06);
  if (aus) obs.push(`Sin presentismo: ${aus} ausencia(s) en el mes`);
  const rem = I.filter((x) => !x.nr).reduce((a, x) => a + x.importe, 0);
  add('1612', 'Viandas', tot.vianda, tot.vianda * ad('vianda'), true); add('309B', 'Viandas extra', tot.vianda_extra, tot.vianda_extra * ad('vianda_extra'), true);
  add('3098', 'Desayuno / merienda', tot.desayuno, tot.desayuno * ad('desayuno'), true);
  add('3290', 'Asignación no remunerativa CCT 644/12', '', ad('nr1') * fac, true); add('3707', 'Asignación Vaca Muerta', '', ad('nr2') * fac, true);
  const nr = I.filter((x) => x.nr).reduce((a, x) => a + x.importe, 0);
  if (tot.licencias) obs.push(`${tot.licencias} días de vacaciones o licencia liquidados como días comunes`);
  return { cat, titulo: t3 ? 'III' : 'II', turno, turnoTxt, anios, items: I, rem, nr, bruto: rem + nr, neto: Math.round((rem + nr) * NETO), extras: Math.round(F7 + F8 + F9 + F10 + F11 + F12 + F13), obs };
}

// "16 días a Cat L" → "L"
export const catMayorFuncion = (txt) => (/Cat\.?\s*([A-Z]+)/i.exec(String(txt || ''))?.[1] || '').toUpperCase();
