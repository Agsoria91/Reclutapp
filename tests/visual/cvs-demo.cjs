// Arma CV ficticios (PDF y Word) para probar Candidatos › Carga rápida. No hay datos reales.
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { zipSync, strToU8 } = require('fflate');

async function pdf(lineas) {
  const doc = await PDFDocument.create();
  const pag = doc.addPage([595, 842]);
  const f = await doc.embedFont(StandardFonts.Helvetica);
  lineas.forEach((l, i) => pag.drawText(l, { x: 50, y: 790 - i * 20, size: i === 0 ? 16 : 11, font: f }));
  return Buffer.from(await doc.save());
}
function docx(lineas) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const cuerpo = lineas.map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('');
  return Buffer.from(zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
    'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${cuerpo}</w:body></w:document>`),
  }));
}

// dniExistente: DNI de un candidato de los datos demo (para mostrar "Ya cargado").
async function cvsDemo(dir, dniExistente) {
  fs.mkdirSync(dir, { recursive: true });
  const archivos = [
    ['CV Lucas Ejemplo.pdf', await pdf(['CURRICULUM VITAE', 'Lucas Ejemplo Ferreyra', 'DNI: 38.412.905', 'Celular: 299 512-3301', 'lucas.demo@ejemplo.com', 'Domicilio: Calle Ficticia 123, Centenario', 'Experiencia laboral', 'Operador de equipo - Empresa Demo (2019 - 2025)'])],
    ['Matias Demo.docx', docx(['Matías Demo Gómez', 'D.N.I. 40118227', 'Tel. (0299) 15 544-1122', 'matias.demo@ejemplo.com', 'Plottier, Neuquén', 'Experiencia', 'Ayudante de boca de pozo'])],
    ['CV final.pdf', await pdf(['Experiencia laboral', 'Operario en Empresa Demo SA', 'DNI 35.904.661', 'Tel 2994 11-2233', 'Añelo'])],
    ['escaneo_0012.pdf', await pdf([])],
    ['Brenda Prueba.pdf', await pdf(['Brenda Prueba Ojeda', 'Celular 299 600-1122', 'brenda.prueba@ejemplo.com', 'Cutral Có'])],
    ['Lucas Ejemplo (1).docx', docx(['Lucas Ejemplo Ferreyra', 'DNI 38412905', 'Celular 299 512 3301'])],
  ];
  if (dniExistente) archivos.push(['Candidato existente.pdf', await pdf(['Ramiro Muestra Sosa', `DNI ${dniExistente}`, 'Tel 299 433-0099', 'ramiro.muestra@ejemplo.com'])]);
  return archivos.map(([n, b]) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; });
}
module.exports = { cvsDemo };
