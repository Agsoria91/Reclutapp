// Cálculo de horas del parte diario (CCT 644/12), con la misma regla que usa la planilla de novedades:
//  - por tramo, las primeras 8 h son comunes (9 h en 5x2 o si el tramo dura 9 h); el resto, al 50 %;
//  - nocturnas: de 21 a 6;
//  - franco trabajado (FT, FTD, FTN, FTT, FDT): todo al 100 % (o al 50 % si así se eligió);
//  - 5x2 trabajando sábado o domingo con un código que no es D/T/N: sábado al 50 % hasta las 13 y al 100 % desde las 13; domingo al 100 %;
//  - un 2.º tramo pegado al primero sigue contando la jornada del primero.
// Resultado: { h_dia, h50, h100, noc, noc50, noc100 } (horas comunes, al 50 %, al 100 %, y las mismas de noche).

export const FT = new Set(['FT', 'FTD', 'FTN', 'FTT', 'FDT']);
export const CAMPOS_HORAS = ['h_dia', 'h50', 'h100', 'noc', 'noc50', 'noc100'];
const vacio = () => [0, 0, 0, 0, 0, 0];

// "20", "20:30", "7,5", 0.5 (fracción de día de Excel) → horas decimales
export function aHoras(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 0 && v < 1 ? Math.round(v * 24 * 4) / 4 : v;
  const s = String(v).trim().replace(',', '.');
  const m = /^(\d{1,2})[:.h](\d{2})$/.exec(s);
  if (m && s.includes(':')) return Number(m[1]) + Number(m[2]) / 60;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export const fmtHora = (h) => (h == null ? '' : `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`);

function tramo(a, b, { jornada, cien, cincuenta, sabado }, hecho0 = 0) {
  const out = vacio();
  if (a == null || b == null || a === b) return out;
  if (b <= a) b += 24;
  let t = a; let hecho = hecho0;
  while (t < b - 1e-9) {
    const paso = Math.min(0.5, b - t); const hh = t % 24; const noche = hh >= 21 || hh < 6;
    let tipo;
    if (sabado) tipo = hh >= 13 ? 2 : 1;
    else if (cien) tipo = 2;
    else if (cincuenta) tipo = 1;
    else tipo = hecho < jornada ? 0 : 1;
    out[(noche ? 3 : 0) + tipo] += paso; t += paso; hecho += paso;
  }
  return out;
}

// dia: { codigo, ing, egr, ing2, egr2, ft_pago }; ctx: { diagrama, diaSemana ('Sáb', 'Dom'…) }
export function calcularDia(dia, { diagrama = '', diaSemana = '' } = {}) {
  const a = aHoras(dia.ing); const b = aHoras(dia.egr); const a2 = aHoras(dia.ing2); const b2 = aHoras(dia.egr2);
  const res = Object.fromEntries(CAMPOS_HORAS.map((k) => [k, 0]));
  if (a == null && a2 == null) return res;
  const cod = String(dia.codigo || '').toUpperCase().trim();
  const es5x2 = /^5\s*x\s*2/i.test(diagrama);
  const dur = a != null && b != null ? ((b - a) % 24 + 24) % 24 : 0;
  const jornada = es5x2 || dur === 9 ? 9 : 8;
  const sab = /^s[aá]b/i.test(diaSemana); const dom = /^dom/i.test(diaSemana);
  const finde5 = es5x2 && (sab || dom) && !['D', 'T', 'N'].includes(cod);
  const esFt = FT.has(cod);
  const opt = { jornada, cien: (esFt && dia.ft_pago !== '50') || (finde5 && dom), cincuenta: esFt && dia.ft_pago === '50', sabado: finde5 && sab };
  const x = tramo(a, b, opt);
  const contiguo = a2 != null && b != null && Math.abs(((a2 - b) % 24 + 24) % 24) < 1e-9;
  const y = tramo(a2, b2, opt, contiguo ? dur : 0);
  CAMPOS_HORAS.forEach((k, i) => { res[k] = Math.round((x[i] + y[i]) * 10) / 10; });
  return res;
}
export const totalHoras = (h) => CAMPOS_HORAS.reduce((s, k) => s + (Number(h?.[k]) || 0), 0);

// Tipo de código para colores y conteos
const FRANCOS = new Set(['F', 'FC', 'FD', 'DXP', 'MATF', 'LMF', 'ARTF']);
export function tipoCodigo(c) {
  const u = String(c || '').toUpperCase().trim();
  if (!u || u === '0' || u.startsWith('#')) return 'vacio';
  if (u === 'V' || u === 'VF') return 'vac';
  if (['LM', 'LMF', 'ART', 'ARTF', 'AU', 'SU', 'EPE', 'PG'].includes(u) || u.startsWith('A8') || u.startsWith('EPE')) return 'lic';
  if (FT.has(u)) return 'ft';
  if (FRANCOS.has(u)) return 'franco';
  if (u === 'T') return 'tarde';
  if (u === 'N' || u === 'N*' || u.startsWith('N/') || u === 'M/N*' || (/^(FP|FL|FE|FW|LB|AS|LT)/.test(u) && u.endsWith('N'))) return 'noche';
  if (/^(FP|FL|FE|FW|LB|AS|LT)/.test(u) && u.length > 2) return 'relevo';
  return 'dia';
}

// Alertas de carga de un día
export function alertaDia(dia) {
  const c = String(dia.codigo || '').trim();
  const a = aHoras(dia.ing); const b = aHoras(dia.egr);
  if (c.startsWith('#')) return 'Código con error';
  if (!c || c === '0') return a != null ? 'Día sin código' : '';
  const t = tipoCodigo(c);
  if (t === 'franco' && a != null && (b ?? a) !== a) return 'Franco con horario cargado';
  if (t === 'noche' && a != null && a >= 6 && a <= 12 && b != null && b <= 20 && b > a) return 'Código de noche con horario de día';
  if ((t === 'dia' || t === 'tarde' || t === 'noche' || t === 'ft') && a == null) return 'Día trabajado sin horario';
  return '';
}

// Largo del ciclo para "según ciclo": copiar el código y horario de hace un ciclo
export function largoCiclo(diagrama = '') {
  const m = /(\d+)\s*x\s*(\d+)/i.exec(diagrama);
  if (!m) return 7;
  const n = Number(m[1]) + Number(m[2]);
  return /^5\s*x\s*2/i.test(diagrama) ? 7 : n;
}
