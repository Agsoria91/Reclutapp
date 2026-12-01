// Datos 100 % ficticios para las pruebas visuales: nombres, DNI y cifras inventados.
// Nunca usar datos reales acá.
function datos() {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[Math.floor(r() * a.length)];
  const N = ['Lucas','Martina','Diego','Sofía','Matías','Valentina','Nicolás','Camila','Joaquín','Julieta','Facundo','Agustina','Tomás','Florencia','Gonzalo','Micaela','Franco','Rocío','Ezequiel','Carla','Ramiro','Paula','Leandro','Natalia','Bruno','Lorena'];
  const A = ['Ejemplo','Muestra','Demo','Prueba','Ficticio','Modelo','Simulado','Ensayo','Patrón','Maqueta'];
  const nombre = () => `${pick(A)} ${pick(A)}, ${pick(N)}`;
  const Y = ['FDP','LT2E','LT1N','CDA','TLM','LBAS','ASAL','NQN'];
  const SEC = ['Mantenimiento','Producción','Operaciones','HSE','Logística','Ingeniería','Administración'];
  const PU = ['Operador de planta','Instrumentista','Mecánico','Electricista','Supervisor de turno','Chofer','Analista','Técnico HSE','Soldador'];
  const PROC = ['Consultora','Referido','Portal de empleo','Base propia','Movimiento interno'];
  const LOC = ['Neuquén','Añelo','Plottier','Centenario','Cipolletti','Rincón de los Sauces','Cutral Có'];
  const stageCodes = ['cv_recibido','entrevista','entrevista_aprobada','validacion_rrll','propuesta','examen_medico','apto','proximo_ingreso','ingresado','cancelado'];
  const W = [8,12,8,5,4,7,4,4,30,18];
  const wpick = () => { let t = r() * W.reduce((a, b) => a + b); for (let i = 0; i < W.length; i++) { t -= W[i]; if (t < 0) return stageCodes[i]; } return 'ingresado'; };
  const d = (y, m, dd) => `${y}-${String(m).padStart(2,'0')}-${String(dd).padStart(2,'0')}`;
  const fecha = (m0 = 6, span = 6) => { const m = m0 + Math.floor(r() * span); const y = 2026 + Math.floor((m - 1) / 12); return d(y, ((m - 1) % 12) + 1, 1 + Math.floor(r() * 27)); };
  const candidates = [];
  for (let i = 0; i < 110; i++) {
    const stage = wpick(); const o = stageCodes.indexOf(stage);
    const cv = fecha(6, 5);
    const c = { id: 'c' + i, nombre: nombre(), stage, area: pick(Y), servicio: pick(SEC), posicion: pick(PU), procedencia: pick(PROC), localidad: pick(LOC), provincia: 'Neuquén',
      cv_recibido: cv, created_origen: cv, motivos_baja: [], dni: String(40000000 + i * 7919) };
    if (o >= 1 || stage === 'cancelado') c.en_entrevista = fecha(7, 4);
    if (o >= 5 && stage !== 'cancelado') { c.epo = fecha(8, 3); c.clinica = pick(['Clínica Norte','Centro Médico Sur','Policlínico Este']); }
    if (o >= 6 && stage !== 'cancelado') { c.aptitud_recibida = fecha(9, 2); c.aptitud = 'Apto'; }
    if (stage === 'ingresado' || stage === 'proximo_ingreso') c.fecha_ingreso = stage === 'ingresado' ? fecha(8, 3) : '2026-12-' + (5 + Math.floor(r() * 20));
    if (stage === 'cancelado') { c.fecha_baja = fecha(9, 3); c.motivos_baja = [pick(['No Califica','Rechaza Propuesta','No se presenta','No Apto Medico'])]; c.cancelado = true; }
    candidates.push(c);
  }
  // turnos en el mes actual (relativos a hoy) para la agenda
  const rel = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  candidates.slice(0, 24).forEach((c, i) => { if (c.stage === 'cancelado') return; if (i % 3 === 0) c.en_entrevista = rel((i % 12) - 4); else if (i % 3 === 1) c.epo = rel((i % 10) - 3); });
  // una persona con dos entrevistas
  candidates.push({ ...candidates[3], id: 'c-dup', area: 'FDP', servicio: 'Producción', stage: 'entrevista', en_entrevista: '2026-11-20' });
  candidates[3].stage = 'cancelado'; candidates[3].motivos_baja = ['No Califica']; candidates[3].fecha_baja = '2026-11-18';
  const positions = [];
  let ci = 0;
  for (let i = 0; i < 90; i++) {
    const p = { id: 'p' + i, yacimiento: pick(Y), sector: pick(SEC), puesto: pick(PU), encuadre: pick(['Convenio','Convenio','Fuera de convenio']), diagrama: pick(['14x14','7x7','5x2']),
      tipo_cobertura: pick(['Nueva posición','Reemplazo']), fecha_objetivo: fecha(8, 6), stage: 'sin_candidato', pos_sap: String(3400000 + i * 13) };
    if (r() < 0.75) {
      while (ci < candidates.length && candidates[ci].stage === 'cancelado') ci++;
      const c = candidates[ci++];
      if (c) { p.candidate_id = c.id; p.candidato_nombre = c.nombre; p.stage = c.stage; p.procedencia = c.procedencia; p.fecha_ingreso = c.fecha_ingreso; c.area = p.yacimiento; }
    }
    positions.push(p);
  }
  const nomina = [];
  for (let i = 0; i < 320; i++) {
    const y = 2014 + Math.floor(r() * 13);
    const baja = r() < 0.12;
    nomina.push({ id: 'n' + i, nombre: nombre(), dni: String(30000000 + i * 3571), yacimiento: pick(Y), sector: pick(SEC), puesto: pick(PU), funcion: pick(PU), encuadre: pick(['Convenio','Convenio','Fuera de convenio']),
      fecha_ingreso: d(Math.min(y, 2026), 1 + Math.floor(r() * (y >= 2026 ? 10 : 12)), 1 + Math.floor(r() * 27)), estado: baja ? 'baja' : 'activo', fecha_baja: baja ? fecha(1, 10) : null,
      localidad: pick(LOC), provincia: 'Neuquén', ddjj: r() < .8 ? 'OK' : '', regalo_kit: r() < .7 ? 'OK' : '', cuil: r() < .9 ? '20-00000000-0' : '', telefono: r() < .85 ? '299 000-0000' : '',
      origen: 'planilla', procedencia: pick(PROC), sexo: pick(['M','M','M','F']), diagrama: pick(['14x14','7x7','5x2']),
      fin_pf: !baja && i % 9 === 0 ? new Date(Date.now() + ((i * 7) % 75) * 864e5).toISOString().slice(0, 10) : null });
  }
  // legajos: ingresos por silla
  positions.filter((p) => p.stage === 'ingresado').forEach((p, i) => nomina.push({ id: 'nl' + i, nombre: p.candidato_nombre, dni: String(41000000 + i), yacimiento: p.yacimiento, sector: p.sector, puesto: p.puesto, encuadre: p.encuadre,
    fecha_ingreso: p.fecha_ingreso, estado: 'activo', position_id: p.id, candidate_id: p.candidate_id, origen: 'app', localidad: pick(LOC), ddjj: r() < .5 ? 'OK' : '', regalo_kit: '', procedencia: p.procedencia }));
  // cumpleaños ficticios de hoy y mañana (para el aviso de Agenda y Nómina)
  const md = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(5, 10);
  const activos = nomina.filter((n) => n.estado === 'activo');
  activos[0].fecha_nacimiento = `1990-${md(0)}`; activos[5].fecha_nacimiento = `1984-${md(0)}`; activos[9].fecha_nacimiento = `1999-${md(1)}`;
  activos[12].fecha_ingreso = `2021-${md(2)}`; activos[15].fecha_ingreso = `2016-${md(4)}`; activos[20].fecha_ingreso = `2023-${md(5)}`; // aniversarios
  const prox = candidates.find((c) => c.stage === 'proximo_ingreso'); if (prox) prox.fecha_nacimiento = `2001-${md(1)}`;
  { const sinDni = nomina.find((n) => n.position_id); if (sinDni) sinDni.dni = null; } // legajo sin DNI
  // casos para "Revisar datos"
  const enCurso = candidates.filter((c) => !['cancelado', 'ingresado'].includes(c.stage));
  enCurso[2].dni = activos[30].dni;
  const avz = candidates.filter((c) => ['examen_medico', 'apto'].includes(c.stage)); if (avz[0]) avz[0].dni = null;
  candidates[3].dni = null;
  const libre = positions.find((p) => !p.candidate_id); if (libre) libre.ingreso_previsto = '2026-10-05';
  activos[40].localidad = 'NEUQUEN';
  // evaluaciones de entrevista ficticias
  const ETQ = ['Buena actitud', 'Muy predispuesto', 'Joven sin experiencia', 'Disponible para diagramas de campo', 'Potencial para otro puesto', 'Requiere capacitación'];
  const evaluaciones = [];
  const SUBS = ['Mecánico', 'Eléctrico', 'Generación', 'Instrumentación'];
  candidates.forEach((c, i) => { if (/manten/i.test(c.servicio || '')) c.subsector = SUBS[i % 4]; });
  const CAT = ['Ingresante sin experiencia', 'Ayudante', 'Medio oficial', 'Oficial', 'Especializado'];
  const EVAL = [['x', 'RRHH Demo', 'rrhh', 'rrhh@ejemplo.com'], ['sup1', 'Supervisor Mantenimiento', 'entrevistador', 'sup1@ejemplo.com'], ['sup2', 'Supervisor Producción', 'entrevistador', 'sup2@ejemplo.com']];
  const entrevistadores = [{ email: 'sup1@ejemplo.com', nombre: 'Supervisor Mantenimiento', sectores: ['Mantenimiento'], subsectores: ['Mecánico', 'Eléctrico'], yacimientos: [], puestos: [] },
    { email: 'sup2@ejemplo.com', nombre: 'Supervisor Producción', sectores: ['Producción'], subsectores: [], yacimientos: ['LT2E', 'LT1N'], puestos: [] }];
  candidates.filter((c) => !['cv_recibido', 'entrevista', 'cancelado'].includes(c.stage)).slice(0, 26).forEach((c, i) => {
    const n = () => 2 + Math.floor(r() * 4);
    const quienes = i % 3 === 0 ? [EVAL[0], EVAL[1 + (i % 2)]] : [EVAL[i % 3]];
    quienes.forEach(([ev, nombre, rol, email], j) => evaluaciones.push({ id: `e${i}-${j}`, candidate_id: c.id, evaluador: ev, evaluador_nombre: nombre, evaluador_email: email, categoria_sugerida: CAT[(i + j) % 5], revision: rol === 'entrevistador' ? (i % 5 === 0 ? 'pendiente' : 'confirmada') : null, motivo: null, actitud: n(), tecnico: n(), experiencia: i % 4 === 0 ? 1 : n(), seguridad: i % 5 === 0 ? null : n(),
      etiquetas: [ETQ[(i + j) % 6], ...(i % 3 === 0 ? [ETQ[(i + 2) % 6]] : [])], comentario: (i + j) % 2 ? 'Buena comunicación, conoce el trabajo en turnos.' : null, decision: rol === 'entrevistador' ? (i % 4 ? 'aprobado' : 'rechazado') : null, fecha: fecha(10, 1) }));
  });
  // ingresos previstos (Agenda) y uno en Próximo ingreso sin fecha confirmada
  positions.filter((p) => ['cv_recibido', 'entrevista'].includes(p.stage)).slice(0, 4).forEach((p, i) => { p.ingreso_previsto = rel(3 + i * 4); });
  const pi = positions.find((p) => p.stage === 'proximo_ingreso'); if (pi) { pi.ingreso_previsto = rel(9); pi.fecha_ingreso = null; }
  // semáforo "en espera", remuneración pretendida (RRHH) y referidos a otro sector
  evaluaciones.forEach((e, i) => {
    if (e.rol === 'rrhh') e.remuneracion_pretendida = 1200000 + (i % 5) * 150000;
    if (e.rol === 'entrevistador' && i % 7 === 3) { e.decision = 'espera'; e.revision = null; }
    if (e.rol === 'entrevistador' && i % 6 === 1) { e.referir_sector = 'Mantenimiento'; e.referir_subsector = 'Eléctrico'; e.referido_estado = 'pendiente'; }
  });
  // un candidato en entrevista, en espera para el supervisor y con entrevista de RRHH
  const enEsp = candidates.find((c) => /manten/i.test(c.servicio || '') && ['cv_recibido', 'entrevista'].includes(c.stage));
  if (enEsp) {
    evaluaciones.push({ id: 'e-esp', candidate_id: enEsp.id, evaluador: 'sup1', evaluador_nombre: 'Supervisor Mantenimiento', evaluador_email: 'sup1@ejemplo.com', rol: 'entrevistador', actitud: 5, tecnico: 4, experiencia: 3, seguridad: 4, etiquetas: ['Muy predispuesto'], comentario: 'Buen perfil, esperar más opciones.', decision: 'espera', decision_fecha: rel(-20), categoria_sugerida: 'Medio oficial', fecha: fecha(11, 0) });
    evaluaciones.push({ id: 'e-esp-rh', candidate_id: enEsp.id, evaluador: 'x', evaluador_nombre: 'RRHH Demo', evaluador_email: 'rrhh@ejemplo.com', rol: 'rrhh', actitud: 4, tecnico: 3, experiencia: 3, seguridad: 4, etiquetas: ['Buena actitud'], comentario: 'Vive cerca del yacimiento. Disponible para diagrama 14x14.', remuneracion_pretendida: 1450000, categoria_sugerida: 'Ayudante', fecha: fecha(10, 0) });
  }
  // lista del entrevistador (lo que devuelve mis_entrevistas: sin datos personales)
  const misEntrevistas = candidates.filter((c) => /manten/i.test(c.servicio || '')).filter((c) => ['cv_recibido', 'entrevista'].includes(c.stage) || c.en_entrevista || evaluaciones.some((e) => e.candidate_id === c.id && e.evaluador === 'sup1'))
    .map((c) => ({ id: c.id, nombre: c.nombre, area: c.area, servicio: c.servicio, subsector: c.subsector, posicion: c.posicion, stage: c.stage, cv_recibido: c.cv_recibido, en_entrevista: c.en_entrevista, localidad: c.localidad, procedencia: c.procedencia, cv_path: null, motivos_baja: c.motivos_baja || [], fecha_baja: c.fecha_baja || null,
      evaluacion: evaluaciones.find((e) => e.candidate_id === c.id && e.evaluador === 'sup1') || null,
      rrhh: evaluaciones.filter((e) => e.candidate_id === c.id && e.rol === 'rrhh').map(({ remuneracion_pretendida, evaluador_email, ...r }) => r) }));
  misEntrevistas.filter((c) => ['cv_recibido', 'entrevista'].includes(c.stage)).forEach((c, i) => { c.en_entrevista = rel(1 + i * 2); });
  // tabla salarial y puestos de convenio (montos inventados)
  const puestosConvenio = [['Ingresante (sin experiencia)', 'A', 'II'], ['Ayudante de oficio', 'D', 'II'], ['Medio oficial mecánico', 'F', 'II'], ['Oficial electricista', 'I', 'II'], ['Oficial mecánico', 'I', 'II'],
    ['Oficial especializado mecánico', 'L', 'II'], ['Ingresante (sin experiencia)', 'I', 'III'], ['Ayudante de mantenimiento', 'IV', 'III'], ['Operador de hidrogrúa', 'VII', 'III'], ['Oficial electricista', 'VIII', 'III']]
    .map(([puesto, categoria, titulo]) => ({ puesto, categoria, titulo }));
  const tablaSalarial = [];
  [['A', 100], ['D', 104], ['F', 108], ['I', 113], ['L', 125]].forEach(([c, k]) => [['5x2', 1], ['1x1_24', 1.01], ['1x1_12', 1.02], ['2x1_12', 1.16]].forEach(([d, f]) => tablaSalarial.push({ vigencia: '2026-11-01', titulo: 'II', categoria: c, diagrama: d, bruto: Math.round(1000000 * k / 100 * f) * 1 })));
  [['IV', 128], ['VII', 138], ['VIII', 143]].forEach(([c, k]) => tablaSalarial.push({ vigencia: '2026-11-01', titulo: 'III', categoria: c, diagrama: '2x1_24', bruto: 1000000 * k / 100 }));
  positions.slice(0, 40).forEach((p, i) => { p.diagrama = ['7x7', '7x7', '2x1', 'LaV'][i % 4]; p.turno = ['12h', '24h', '12h', '8h'][i % 4]; if (i % 3 === 0) { p.puesto_convenio = 'Oficial mecánico'; p.categoria = 'I'; } });
  evaluaciones.filter((e) => e.rol === 'rrhh' && e.remuneracion_pretendida).forEach((e, i) => { e.remuneracion_pretendida = [1050000, 1200000, 1450000, 980000][i % 4]; if (i % 2) e.puesto_convenio = 'II|Medio oficial mecánico'; });
  const misSillas = positions.filter((p) => /manten/i.test(p.sector || '')).map((p) => ({ id: p.id, yacimiento: p.yacimiento, sector: p.sector, puesto: p.puesto, diagrama: p.diagrama, turno: p.turno, stage: p.stage,
    candidato_nombre: p.candidato_nombre || null, procedencia: p.procedencia || null, fecha_objetivo: p.fecha_objetivo, ingreso_previsto: p.ingreso_previsto || null, fecha_ingreso: p.fecha_ingreso || null, en_terna: p.candidate_id ? 1 : 0 }));
  // cumpleaños ficticios del personal de sus sillas (hoy, mañana y dentro del mes)
  const mdCum = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const misCumples = [['Ejemplo Ficticio, Lucía', 0], ['Modelo Prueba, Tomás', 1], ['Simulado Demo, Carla', 9]].map(([nombre, n], i) => ({ silla_id: 'cum' + i, nombre, cumple: mdCum(n), puesto: ['Mecánico', 'Electricista', 'Instrumentista'][i], yacimiento: ['LT2E', 'CDA', 'FDP'][i], sector: 'Mantenimiento', stage: 'ingresado' }));
  return { candidates, positions, nomina, evaluaciones, misEntrevistas, entrevistadores, tablaSalarial, puestosConvenio, misSillas, misCumples };
};

const STAGES = [{"code":"sin_candidato","label":"Sin candidato","orden":0,"color":"neutral","es_activa":false},{"code":"cv_recibido","label":"CV Recibido","orden":10,"color":"sky","es_activa":true},{"code":"entrevista","label":"Entrevista","orden":20,"color":"blue","es_activa":true},{"code":"entrevista_aprobada","label":"Entrevista Aprobada","orden":30,"color":"navy","es_activa":true},{"code":"validacion_rrll","label":"Validación RRLL","orden":40,"color":"plum","es_activa":true},{"code":"propuesta","label":"Propuesta / Oferta","orden":50,"color":"violet","es_activa":true},{"code":"examen_medico","label":"Examen Médico","orden":60,"color":"orange","es_activa":true},{"code":"apto","label":"Apto","orden":70,"color":"yellow","es_activa":true},{"code":"proximo_ingreso","label":"Próximo ingreso","orden":80,"color":"lime","es_activa":true},{"code":"ingresado","label":"Ingresado","orden":90,"color":"green","es_activa":false},{"code":"cancelado","label":"Cancelado","orden":99,"color":"red","es_activa":false}];
const VAC = (() => { let k = 3; const r = () => (k = (k * 16807) % 2147483647) / 2147483647; const pk = (a) => a[Math.floor(r() * a.length)];
  return Array.from({ length: 46 }, (_, i) => ({ s: String(5100 + i), empresa: 'EFiS', posicion: pk(['Operador de planta','Instrumentista','Mecánico','Analista','Supervisor de turno','Chofer']), descripcion: 'Búsqueda de ejemplo',
    diagrama: pk(['14x14','5x2']), persona: r() < .4 ? 'Vacante' : 'Persona de ejemplo ' + (i + 1), fecha_solicitud: `2026-${String(4 + Math.floor(r() * 7)).padStart(2, '0')}-1${Math.floor(r() * 9)}`,
    fecha_potencial_ingreso: r() < .5 ? '2026-12-15' : null, proceso: pk(['Externo','Interno']), estado: pk(['Apertura','Entrevistas','Examen medico','Oferta','Cerrado','Cerrado','On hold']),
    jefe: 'Jefatura de ejemplo', gerencia: pk(['Operaciones','Mantenimiento','Logística']), agrupador: pk(['Campo','Oficina']), direccion: pk(['Operaciones','Servicios']), reclutador: 'RRHH', pendientes: null, genero: pk(['M','F', null]) })); })();

module.exports = { datos, STAGES, VAC };
