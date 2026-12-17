// Arma recibos de sueldo FICTICIOS en PDF (mismo formato de columnas que el recibo real) para probar
// Novedades › Control de recibos. No hay datos reales: personas y cantidades salen de datos-novedades.cjs.
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts } = require('pdf-lib');

async function recibo({ mes, anio, legajo, cuil, conceptos }) {
  const doc = await PDFDocument.create();
  const pag = doc.addPage([609, 791]);
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const t = (s, x, y) => pag.drawText(String(s), { x, y, size: 7, font: f });
  t('Energy Field Services S.A', 8, 784);
  t('Q.', 16, 740); t('MES', 41, 740); t('AÑO', 69, 740); t('APELLIDO Y NOMBRE', 162, 740); t('N° LEGAJO', 325, 740); t('SUELDO BRUTO', 405, 740);
  t('M', 17, 725); t(mes, 44, 725); t(anio, 69, 725); t('PERSONA DEMO', 142, 725); t(legajo, 327, 725);
  t('FECHA INGRESO', 19, 711); t('CATEGORIA LABORAL', 161, 711); t('C.U.I.L.', 331, 711); t('CENTRO DE COSTO', 398, 711);
  t('01.03.2025', 31, 697); t('PROD. Y MANTEN.CAT-I ZONA 2 / OPERADOR', 103, 697); t(cuil, 319, 697); t('EFF-FP0901', 412, 697);
  t('CONCEPTO', 130, 513); t('CANTIDAD', 319, 513); t('HABERES', 416, 513); t('DESCUENTOS', 513, 513);
  conceptos.forEach(([txt, cant, hab, desc], i) => {
    const y = 500 - i * 9.5;
    t(txt, 8, y);
    if (cant != null) t(cant, 352, y);
    if (hab != null) t(hab, 437, y);
    if (desc != null) t(desc, 542, y);
  });
  t('Ref. para SAC: 0,00', 8, 294);
  return Buffer.from(await doc.save());
}

const n2 = (v) => v.toFixed(2).replace('.', ',');
const suma = (dias, ...ks) => dias.reduce((a, d) => a + ks.reduce((b, k) => b + (Number(d[k]) || 0), 0), 0);

async function recibosDemo(dir, personal, periodo) {
  fs.mkdirSync(dir, { recursive: true });
  const [anio, mes] = periodo.split('-');
  const armar = (p, i, { extra50 = 0, sinViandas = false, pres = true } = {}) => {
    const c = [['0010 Sueldo Basico de Convenio', null, '900.000,00'], ['0035 Adicional Zona', '1,00', '500.000,00']];
    const h50 = suma(p.dias, 'h50') + extra50; const noc = suma(p.dias, 'noc'); const noc50 = suma(p.dias, 'noc50'); const v = suma(p.dias, 'vianda');
    if (h50) c.push(['1703 Horas Extras al 50% CCT 644/12', n2(h50), '100.000,00']);
    if (noc) c.push(['1713 Horas Nocturnas CCT 644/12', n2(noc), '50.000,00']);
    if (noc50) c.push(['1714 Horas Nocturnas al 50% CCT 644/12', n2(noc50), '20.000,00']);
    if (pres) c.push(['3254 Presentismo CCT644/12', '6,00', '300.000,00']);
    c.push(['3249 Lavado de Mameluco', '2,00', '30.000,00']);
    if (v && !sinViandas) c.push(['1612 Viandas Art. 34 CCT 644/12', n2(v), '800.000,00']);
    c.push(['/321 Jubilacion sobre Sueldo', null, null, '500.000,00'], ['5247 Cuota Sindical', null, null, '150.000,00']);
    return recibo({ mes, anio, legajo: String(p.nro_pers).padStart(8, '0'), cuil: `20-${String(30000000 + i)}-1`, conceptos: c });
  };
  const archivos = [
    ['recibo_demo_1.pdf', await armar(personal[0], 0, { extra50: 6 })],
    ['recibo_demo_2.pdf', await armar(personal[9], 9)],
    ['recibo_demo_3.pdf', await armar(personal[2], 2)],
    ['recibo_demo_4.pdf', await armar(personal[3], 3, { sinViandas: true })],
    ['recibo_demo_5.pdf', await armar(personal[6], 6)],
    ['recibo_demo_6.pdf', await armar({ nro_pers: '99999', dias: [] }, 99)],
  ];
  return archivos.map(([nombre, buf]) => { const ruta = path.join(dir, nombre); fs.writeFileSync(ruta, buf); return ruta; });
}

module.exports = { recibosDemo };
