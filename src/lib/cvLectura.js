// Lectura de datos de un CV a partir de su texto (cálculo puro, con pruebas en tests/cvLectura.test.js).
// Se usa en Candidatos › Carga rápida. Nada sale del navegador: el texto lo extrae el propio navegador.

const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => sinTildes(s).toLowerCase().replace(/\s+/g, ' ').trim();

// Localidades habituales (se suman las que ya están cargadas en la app).
export const LOCALIDADES = ['Neuquén', 'Plottier', 'Centenario', 'Senillosa', 'Cutral Có', 'Plaza Huincul', 'Añelo',
  'Zapala', 'Rincón de los Sauces', 'San Patricio del Chañar', 'Vista Alegre', 'Chos Malal', 'Picún Leufú',
  'Piedra del Águila', 'Las Lajas', 'Junín de los Andes', 'San Martín de los Andes', 'Mariano Moreno', 'Buta Ranquil',
  'Cipolletti', 'General Roca', 'Allen', 'Fernández Oro', 'Cinco Saltos', 'Catriel', 'Villa Regina', 'Contralmirante Cordero',
  'Mendoza', 'Comodoro Rivadavia', 'Bahía Blanca', 'Malargüe', 'Caleta Olivia'];

// Palabras que encabezan un CV y no son un nombre.
const NO_NOMBRE = /\b(curriculum|curriculo|vitae|cv|hoja de vida|datos personales|perfil|resumen|experiencia|formacion|educacion|objetivo|contacto|informacion|personal|laboral|profesional|presentacion|referencias|estudios|telefono|celular|domicilio|direccion|email|correo|dni|cuil|nacionalidad|fecha|nacimiento|estado civil|edad|licencia|final|nuevo|actualizado|version|copia|scan|escaneo|documento|operador|soldador|chofer|tecnico|ayudante|mecanico|electricista|supervisor|ingeniero|operario|empresa|sa|srl|s a|servicios|petrolera|cargo|puesto|oficial|encargado|jefe|gerente|analista|administrativo|maquinista|instrumentista|habilidades|idiomas|cursos|conocimientos)\b/;

export function extraerMail(texto) {
  const m = String(texto || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m ? m[0].toLowerCase().replace(/\.$/, '') : '';
}

// DNI: primero el que viene rotulado (DNI, D.N.I., documento), después el del CUIL, por último un número suelto de 7 u 8 cifras.
export function extraerDni(texto) {
  const t = String(texto || '');
  const rot = t.match(/\b(?:d\.?\s?n\.?\s?i\.?|documento(?: nacional de identidad)?|doc\.?)\s*(?:n[°ºo.]*\s*)?[:\-]?\s*(\d{1,2}[.\s]?\d{3}[.\s]?\d{3})\b/i);
  if (rot) return rot[1].replace(/\D/g, '');
  const cuil = t.match(/\b(?:20|23|24|27|30|33)[-\s.]?(\d{7,8})[-\s.]?\d\b/);
  if (cuil) return cuil[1];
  const suelto = t.match(/(?<![\d+(])(\d{2}\.\d{3}\.\d{3}|\d{1}\.\d{3}\.\d{3})(?![\d])/);
  return suelto ? suelto[1].replace(/\D/g, '') : '';
}

// Teléfono argentino: devuelve 10 cifras (característica + número), sin 0, 15, +54 ni 9.
export function normalizarTelefono(crudo) {
  let d = String(crudo || '').replace(/\D/g, '');
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('9') && d.length === 11) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  // 0299 15 5123301 → 299 5123301
  const m = d.match(/^(\d{2,4})15(\d{6,8})$/);
  if (m && (m[1] + m[2]).length === 10) d = m[1] + m[2];
  return d.length === 10 ? d : '';
}
export function extraerTelefono(texto, dni = '') {
  const t = String(texto || '');
  const cands = [...t.matchAll(/(?:\+?\s?54\s?9?\s?)?\(?0?\d{2,4}\)?[\s.-]*(?:15[\s.-]*)?\d{2,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?/g)]
    .map((m) => ({ txt: m[0], i: m.index }));
  const rotulo = /(tel|cel|m[oó]vil|whats|contacto|tel[eé]fono)/i;
  const validos = cands.map((c) => ({ ...c, n: normalizarTelefono(c.txt), rot: rotulo.test(t.slice(Math.max(0, c.i - 25), c.i)) }))
    .filter((c) => c.n && !(dni && c.n.includes(dni)));
  const elegido = validos.find((c) => c.rot) || validos[0];
  return elegido ? elegido.n : '';
}
export const fmtTelefono = (n) => (n && n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)}-${n.slice(6)}` : n || '');

const titulo = (s) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/\b(De|Del|La|Las|Los|Y)\b/g, (w) => w.toLowerCase());

// Una línea parece un nombre si tiene de 2 a 5 palabras de letras y ninguna palabra de encabezado.
function pareceNombre(linea) {
  const l = linea.replace(/[,;:|•·]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!l || l.length > 60) return '';
  const ps = l.split(' ');
  if (ps.length < 2 || ps.length > 5) return '';
  if (!ps.every((p) => /^[\p{L}'’.-]+$/u.test(p) && /\p{L}{2,}/u.test(p))) return '';
  if (NO_NOMBRE.test(norm(l))) return '';
  if (/\b(en|a|con|para|por|al|el|los|las)\b/.test(norm(l))) return '';
  return titulo(l);
}

// Nombre: rotulado ("Nombre y apellido: …"), si no la primera línea que parece un nombre, si no el nombre del archivo.
// confianza 'alta' solo si viene rotulado o de las primeras líneas del CV.
export function extraerNombre(texto, archivo = '') {
  const lineas = String(texto || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  for (const l of lineas.slice(0, 40)) {
    const m = l.match(/^(?:apellido\s*y\s*nombres?|nombres?\s*y\s*apellidos?|nombre\s*completo|nombres?)\s*[:\-]\s*(.+)$/i);
    if (m) { const n = pareceNombre(m[1]); if (n) return { nombre: n, confianza: 'alta' }; }
  }
  for (const l of lineas.slice(0, 8)) { const n = pareceNombre(l); if (n) return { nombre: n, confianza: 'alta' }; }
  const base = String(archivo).replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\(\d+\)|\d+/g, ' ')
    .replace(/\b(cv|curriculum|curr[ií]culum|vitae|final|nuevo|actualizado|copia)\b/gi, ' ').replace(/[-.]+/g, ' ');
  const n = pareceNombre(base);
  return n ? { nombre: n, confianza: 'baja' } : { nombre: '', confianza: 'baja' };
}

// Localidad: la primera conocida que aparezca; "Neuquén" solo si no hay otra (suele ser la provincia).
export function extraerLocalidad(texto, conocidas = []) {
  const t = ' ' + norm(texto).replace(/[^a-z0-9 ]/g, ' ') + ' ';
  const lista = [...new Set([...LOCALIDADES, ...conocidas].filter(Boolean))];
  const hallados = lista.map((loc) => ({ loc, i: t.indexOf(' ' + norm(loc).replace(/[^a-z0-9 ]/g, ' ') + ' ') }))
    .filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  const otra = hallados.find((x) => norm(x.loc) !== 'neuquen');
  return (otra || hallados[0])?.loc || '';
}

// Todo junto. texto vacío = archivo sin texto (escaneo, foto o formato que no se puede leer).
export function leerDatosCV(texto, archivo, { localidades = [] } = {}) {
  const sinTexto = String(texto || '').replace(/\s/g, '').length < 30;
  if (sinTexto) return { sinTexto: true, nombre: '', confianza: 'baja', dni: '', telefono: '', mail: '', localidad: '' };
  const { nombre, confianza } = extraerNombre(texto, archivo);
  const dni = extraerDni(texto);
  return { sinTexto: false, nombre, confianza, dni, telefono: fmtTelefono(extraerTelefono(texto, dni)), mail: extraerMail(texto), localidad: extraerLocalidad(texto, localidades) };
}
