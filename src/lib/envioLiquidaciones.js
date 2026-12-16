// Envío a Liquidaciones: una fila por persona con las cantidades del período por código SAP, con las mismas
// columnas que la planilla "AR44 - NQN". La app completa lo que sale del parte; los adicionales fijos
// (turnos, zona, presentismo, lavandería…) los sigue calculando Liquidaciones y quedan vacíos.
// La correspondencia código ↔ columna del parte se verificó persona por persona con las planillas de enero 2025
// y noviembre 2026 (en 2026: 1612 = vianda + vianda paro planta; 3244 = desarraigo al 20 %; 309H = vianda acuerdo).
const n = (v) => Number(v) || 0;
const suma = (...ks) => (d) => ks.reduce((a, k) => a + n(d[k]), 0);

// [cabecera del AR44, código corto, nombre corto, cálculo por día (o null = lo completa Liquidaciones)]
export const CONCEPTOS_SAP = [
  ['1703 - HORAS EXTRAS AL 50%', '1703', 'Horas extra 50 %', suma('h50')],
  ['1704 - HORAS EXTRAS AL 100%', '1704', 'Horas extra 100 %', suma('h100')],
  ['1716 - HORAS FERIADO 100%', '1716', 'Feriado 100 %', suma('fer')],
  ['1717 - HORAS FERIADO 100% - NOCTURNAS', '1717', 'Feriado nocturno', suma('fer_noc')],
  ['1713 -HORAS NOCTURAS', '1713', 'Nocturnas', suma('noc')],
  ['1714 - HORAS NOCTURAS AL 50%', '1714', 'Nocturnas 50 %', suma('noc50')],
  ['1715 - HORAS NOCTURAS AL 100%', '1715', 'Nocturnas 100 %', suma('noc100')],
  ['1702 - FRANCOS TRABAJADOS', '1702', 'Francos trabajados', null],
  ['1719 -Horas Espera Diag 8 HS', '1719', 'Espera diag. 8 h', suma('espera8')],
  ['1729 - Horas Espera Diag 12 HS', '1729', 'Espera diag. 12 h', suma('espera12')],
  ['1612 - 3099 - VIANDAS 8HS', '1612', 'Viandas', suma('vianda', 'vianda_paro')],
  ['309A - 309B - VIANDAS EXTRAS', '309A', 'Viandas extra', suma('vianda_extra', 'vianda_acuerdo_pp')],
  ['3098 - Viandas Desayuno/Merienda', '3098', 'Desayuno / merienda', suma('desayuno')],
  ['1682 - 3186 -HORAS DE VIAJE', '1682', 'Horas de viaje', suma('viaje')],
  ['3255 - GUARDIA PASIVA PRIVADOS', '3255', 'Guardia pasiva', suma('pasiva')],
  ['3155 - GUARDIA JER LUN A VIER', '3155', 'Guardia jer. lun a vie', null],
  ['1608 - GUARDIA JER SAB A DOM', '1608', 'Guardia jer. sáb y dom', null],
  ['1735 - HORAS DE MANEJO 50%', '1735', 'Manejo 50 %', suma('manejo50')],
  ['1734 - HORAS DE MANEJO 100%', '1734', 'Manejo 100 %', suma('manejo100')],
  ['HORAS ESPERA TRANSPORTE JER', '', 'Espera transporte jer.', null],
  ['3298 - INCENTIVO CONT. SEGURIDAD', '3298', 'Líder de bus', suma('lider_bus')],
  ['3157 - 3542  Bono Paz Social', '3157', '', null],
  ['3389 - Adicional Yac./Prod.', '3389', '', null],
  ['80 - Adicional Torre', '80', '', null],
  ['3369 - Adicional Disp.', '3369', '', null],
  ['3254 - 3154 Presentismo Mensual', '3254', '', null],
  ['3249 - Lavanderia', '3249', '', null],
  ['1730 -TURNO A CC 1730', '1730', '', null],
  ['1731 - TURNO B', '1731', '', null],
  ['1732 - TURNO Y', '1732', '', null],
  ['1739 -TURNO S - TITULO III', '1739', '', null],
  ['35 - 3142  Ad. Zona', '35', '', null],
  ['1733 - Disponibilidad Operativa Nov 19', '1733', '', null],
  ['3284 - Compesador Ind. Nuevo CCT Art. 22 Nov 19', '3284', '', null],
  ['3129 - Días DESARRAIGO (10%)', '3129', '', null],
  ['1614 - Adic.Traslado Transitorio (10%) JERARQUICO', '1614', '', null],
  ['3224 - ADICIONAL MAYOR FUNCION', '3224', 'Mayor función', suma('mayor_funcion')],
  ['3244 - 1615 -  Días Permanencia en campamento (20%)', '3244', 'Días en campamento', suma('campamento', 'desarraigo20')],
  ['1070 - ARTICULO 8', '1070', 'Artículo 8', suma('art8')],
  ['1059 - DIA NO TRABAJADO', '1059', 'Día no trabajado', suma('aus_ca')],
  ['3578 -Adicional Ext. Convenio AC.18.02.22 (Acuerdo Pernocte)', '3578', '', null],
  ['3422 - Adic.Disp. Pl. Conting.Op (Paro Planta Jerarquico)', '3422', '', null],
  ['3207 - (SPJ Art. 55 b)', '3207', '', null],
  ['3100 - Adic.esp. Art.61CCT637', '3100', '', null],
  ['1685 - 3181 Premio Trimestral', '1685', '', null],
  ['1753 - Dif. Cat. Operativa EPF', '1753', '', null],
  ['1754 - Dif. Cat. Operativa WT', '1754', '', null],
  ['1644 - HORAS FERIADO JERARQUICOS', '1644', '', null],
  ['3493 - Acta Acuerdo del 13/12/2023', '3493', '', null],
  ['309H - Vianda Acta Acuerdo Noviembre 2024', '309H', 'Vianda acta acuerdo', suma('vianda_acuerdo')],
  ['Adicional Disponibilidad MC', '', '', null],
];
// Los que la app calcula desde el parte
export const CALCULADOS = CONCEPTOS_SAP.filter((c) => c[3]);

const r2 = (v) => Math.round(v * 100) / 100;

// Cantidades de una persona por código (solo los calculados)
export function cantidades(dias = []) {
  const out = {};
  for (const [, cod, , f] of CALCULADOS) out[cod] = r2((dias || []).reduce((a, d) => a + f(d), 0));
  return out;
}

const ENCUADRE = { PP: 'Privados', PJ: 'Jerárquicos', FC: 'Fuera de convenio' };
// "APELLIDO, NOMBRES" o "APELLIDO NOMBRES" → [apellido, nombres]
export function partirNombre(nombre = '') {
  const s = String(nombre).trim();
  if (s.includes(',')) { const [a, ...r] = s.split(','); return [a.trim(), r.join(',').trim()]; }
  return [s, ''];
}

// personal: [{ nro_pers, nombre, dni, yacimiento, nomina_id, dias }]; nomina: Map id → { dni, fecha_ingreso, encuadre, yacimiento }
export function filasEnvio(personal, nomina = new Map()) {
  return personal.map((p) => {
    const nm = nomina.get(p.nomina_id) || {};
    const [apellido, nombres] = partirNombre(p.nombre);
    return { p, id: p.nro_pers, apellido, nombres, dni: p.dni || nm.dni || '', ingreso: nm.fecha_ingreso || '',
      encuadre: ENCUADRE[nm.encuadre] || nm.encuadre || '', yacimiento: p.yacimiento || nm.yacimiento || '', cant: cantidades(p.dias) };
  }).sort((a, b) => a.apellido.localeCompare(b.apellido, 'es') || a.nombres.localeCompare(b.nombres, 'es'));
}

export function totales(filas) {
  const t = {};
  for (const [, cod] of CALCULADOS) t[cod] = r2(filas.reduce((a, f) => a + (f.cant[cod] || 0), 0));
  return t;
}

// Variación contra el período anterior por código: [{ cod, nombre, antes, ahora, pct }] (solo con algún valor)
export function comparar(ahora, antes) {
  return CALCULADOS.map(([, cod, nombre]) => {
    const a = antes?.[cod] || 0; const b = ahora[cod] || 0;
    return { cod, nombre, antes: a, ahora: b, pct: a ? Math.round((b - a) / a * 100) : null };
  }).filter((x) => x.antes || x.ahora);
}

// Filas para el Excel con el formato AR44 (cabeceras y orden iguales)
export function excelAR44(filas) {
  const cab = ['ID LOC', 'APELLIDO', 'NOMBRES', 'DNI', 'Fecha ingreso', 'Encuadre', 'YACIMIENTO', ...CONCEPTOS_SAP.map((c) => c[0])];
  const dmy = (s) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');
  const rows = filas.map((f) => [f.id, f.apellido, f.nombres, f.dni, dmy(f.ingreso), f.encuadre, f.yacimiento,
    ...CONCEPTOS_SAP.map(([, cod, , calc]) => (calc && f.cant[cod] ? f.cant[cod] : ''))]);
  return { cab, rows };
}
