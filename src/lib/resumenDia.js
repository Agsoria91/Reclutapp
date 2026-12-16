// "Resumen del día": saludo y cuatro (o tres) números del día según el rol. Cálculos puros.
import { diasEnEspera, ESPERA_DIAS } from './evaluacion.js';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ABIERTAS = new Set(['cv_recibido', 'entrevista']);
const sumar = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const pl = (n, uno, varios) => (n === 1 ? uno : varios);

export function saludo(hora) {
  return hora < 13 ? 'Buen día' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
}
export function fechaLarga(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}
// "nombre.apellido@..." → "Nombre"
export function nombreCorto(email) {
  const t = String(email || '').split('@')[0].split(/[._-]/)[0];
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
const resumir = (xs, max = 2) => (xs.length > max ? `${xs.slice(0, max).join(' · ')} · +${xs.length - max}` : xs.join(' · '));
const hora = (h) => (h ? String(h).slice(0, 5).replace(/^0/, '') : '');

// RRHH: entrevistas y turnos médicos de hoy, ingresos de la semana y resultados para revisar.
// `faltaPre(c)` dice si al candidato le faltan datos de pre-ingreso.
export function resumenRRHH({ candidates = [], positions = [], evaluaciones = [], hoy, faltaPre = () => false, clinica = (x) => x }) {
  const vivos = candidates.filter((c) => c.stage !== 'cancelado');
  const ent = vivos.filter((c) => c.en_entrevista === hoy);
  const tur = vivos.filter((c) => c.epo === hoy).sort((a, b) => String(a.turno_hora || '99').localeCompare(String(b.turno_hora || '99')));
  const semana = sumar(hoy, 7);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const ing = positions.filter((p) => p.stage === 'proximo_ingreso' && p.fecha_ingreso && p.fecha_ingreso >= hoy && p.fecha_ingreso <= semana);
  const sinDatos = ing.filter((p) => { const c = byId.get(p.candidate_id); return c && faltaPre(c); }).length;
  const rev = evaluaciones.filter((e) => e.revision === 'pendiente').length;
  const yacs = [...new Set(ent.map((c) => c.area).filter(Boolean))];
  return [
    { k: 'entrevistas', icono: 'reloj', n: ent.length, titulo: pl(ent.length, 'Entrevista hoy', 'Entrevistas hoy'), sub: ent.length ? resumir(yacs, 3) || 'sin área cargada' : 'sin entrevistas' },
    { k: 'turnos', icono: 'examenes', n: tur.length, titulo: pl(tur.length, 'Turno médico hoy', 'Turnos médicos hoy'),
      sub: tur.length ? resumir(tur.map((c) => [clinica(c.clinica), hora(c.turno_hora)].filter(Boolean).join(' ')).filter(Boolean)) || 'sin clínica cargada' : 'sin turnos' },
    { k: 'ingresos', icono: 'ingresos', n: ing.length, titulo: pl(ing.length, 'Ingresa esta semana', 'Ingresan esta semana'),
      sub: !ing.length ? 'sin ingresos' : sinDatos ? `${sinDatos} sin datos de pre-ingreso` : 'datos completos', tono: sinDatos ? 'aviso' : '' },
    { k: 'revisar', icono: 'revisar', n: rev, titulo: 'Para revisar', sub: 'resultados de entrevista', tono: rev ? 'alerta' : '' },
  ];
}

// Supervisor: sus entrevistas de hoy, las que tiene en espera y los ingresos de la semana en sus sillas.
export function resumenSupervisor({ mis = [], sillas = [], hoy }) {
  const ent = mis.filter((c) => c.en_entrevista === hoy && ABIERTAS.has(c.stage)).length;
  const esp = mis.filter((c) => c.evaluacion?.decision === 'espera' && ABIERTAS.has(c.stage));
  const restan = esp.map((c) => ESPERA_DIAS - (diasEnEspera(c.evaluacion, hoy) ?? 0));
  const min = restan.length ? Math.min(...restan) : null;
  const semana = sumar(hoy, 7);
  const ing = sillas.filter((s) => s.stage === 'proximo_ingreso' && s.fecha_ingreso && s.fecha_ingreso >= hoy && s.fecha_ingreso <= semana).length;
  return [
    { k: 'sup-hoy', icono: 'reloj', n: ent, titulo: pl(ent, 'Entrevista hoy', 'Entrevistas hoy'), sub: ent ? 'ver en Mi agenda' : 'sin entrevistas' },
    { k: 'sup-espera', icono: 'revisar', n: esp.length, titulo: 'En espera',
      sub: min == null ? 'ninguno' : min <= 0 ? 'hay plazos vencidos' : `vence en ${min} ${pl(min, 'día', 'días')}`, tono: min != null ? (min <= 0 ? 'alerta' : 'aviso') : '' },
    { k: 'sup-ingresos', icono: 'ingresos', n: ing, titulo: pl(ing, 'Ingresa esta semana', 'Ingresan esta semana'), sub: 'en tus sillas' },
  ];
}

// Facilitador: parte de hoy, alertas y días para enviar la quincena en curso.
export function resumenFacilitador({ total = 0, cargados = 0, alertas = 0, enviados = [], hoy }) {
  const dia = Number(hoy.slice(8, 10));
  // período 16 al 15: 1.ª quincena del 16 a fin de mes, 2.ª del 1 al 15
  const q = dia > 15 ? 1 : 2;
  const [y, m] = hoy.split('-').map(Number);
  const fin = q === 2 ? 15 : new Date(Date.UTC(y, m, 0)).getUTCDate();
  const faltan = fin - dia;
  const enviada = enviados.includes(q);
  const sinCargar = total - cargados;
  return [
    { k: 'pt-hoy', icono: 'parte', n: `${cargados}/${total}`, titulo: 'Parte de hoy', sub: sinCargar > 0 ? `${pl(sinCargar, 'falta', 'faltan')} ${sinCargar} ${pl(sinCargar, 'persona', 'personas')}` : 'completo', tono: sinCargar > 0 ? 'aviso' : '' },
    { k: 'pt-alertas', icono: 'revisar', n: alertas, titulo: 'Alertas', sub: 'código y horario', tono: alertas ? 'alerta' : '' },
    { k: 'pt-enviar', icono: 'importar', n: enviada ? 'Enviada' : faltan ? `${faltan} ${pl(faltan, 'día', 'días')}` : 'Hoy', titulo: enviada ? `${q}.ª quincena` : 'Para enviar', sub: enviada ? 'ya está en RRHH' : `${q}.ª quincena`, tono: !enviada && faltan <= 1 ? 'aviso' : '' },
  ];
}
