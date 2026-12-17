// Extrae el texto de un CV en el navegador (nada sale de la computadora).
// PDF con pdf.js (se descarga solo al usarlo); Word .docx desde su XML; el resto, sin texto.
let pdfjs = null;
async function cargarPdf() {
  if (pdfjs) return pdfjs;
  const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  pdfjs = lib;
  return lib;
}

async function textoPdf(buf, paginas = 3) {
  const lib = await cargarPdf();
  const doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(paginas, doc.numPages); i++) {
    const pag = await doc.getPage(i);
    const { items } = await pag.getTextContent();
    let linea = '';
    for (const it of items) {
      linea += it.str;
      if (it.hasEOL) { out.push(linea); linea = ''; } else if (it.str && !/\s$/.test(it.str)) linea += ' ';
    }
    if (linea.trim()) out.push(linea);
  }
  doc.destroy();
  return out.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

// Páginas de un PDF como fragmentos con posición ({ x, y, s }), para leer tablas por columnas (recibos)
export async function fragmentosPdf(file) {
  const lib = await cargarPdf();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    out.push(items.filter((it) => it.str && it.str.trim()).map((it) => ({ x: it.transform[4], y: it.transform[5], s: it.str })));
  }
  doc.destroy();
  return out;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
async function textoDocx(buf) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' });
  const xml = z['word/document.xml'];
  if (!xml) return '';
  return strFromU8(xml)
    .replace(/<w:tab\/>/g, ' ').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ENT[e]).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

// Devuelve { texto, tipo } — tipo: 'PDF', 'DOC', 'IMG' u 'OTRO'.
export async function leerArchivo(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const tipo = ext === 'pdf' ? 'PDF' : ['doc', 'docx'].includes(ext) ? 'DOC' : ['jpg', 'jpeg', 'png'].includes(ext) ? 'IMG' : 'OTRO';
  try {
    if (ext === 'pdf') return { texto: await textoPdf(await file.arrayBuffer()), tipo };
    if (ext === 'docx') return { texto: await textoDocx(await file.arrayBuffer()), tipo };
  } catch { /* archivo dañado o protegido: queda para cargar a mano */ }
  return { texto: '', tipo };
}
