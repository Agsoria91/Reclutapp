// Datos ficticios para "Evolución de la dotación": 12 nóminas mensuales armadas
// con las personas demo, el resumen que devolvería dotacion_resumen() y el pedido.
const CECOS = [['EFF-FP0901', 'FORT'], ['EFF-FP0905', 'FORT'], ['EFF-2E0921', 'LT2E'], ['EFF-AS0901', 'SALA'], ['EFF-FN1001', 'TLM'], ['EFR-FN0945', 'FORT'], ['EFR-FN0945', 'LT2E']];
const FUNC = ['Operador de campo', 'Operador de planta', 'Mecánico', 'Electricista', 'Supervisor'];
const YAC = { FORT: 'FDP', LT2E: 'LT2E', SALA: 'ASAL', TLM: 'TLM' };
const SECT = ['Producción', 'Mantenimiento', 'Producción', 'Logística', 'Mantenimiento'];
const GER = ['Operations', 'Maintenance', 'Operations', 'Warehouse', 'Maintenance'];

function dotacion(nomina) {
  const gente = nomina.filter((n) => n.dni).slice(0, 60).map((n, i) => ({ dni: String(n.dni).replace(/\D/g, ''), nombre: n.nombre, i }));
  const meses = Array.from({ length: 12 }, (_, k) => `2026-${String(k + 1).padStart(2, '0')}-01`);
  const filas = [];
  meses.forEach((mes, m) => {
    let pos = 3400000;
    for (const g of gente) {
      const entra = g.i < 30 + m * 3; const sale = g.i % 17 === 3 && m >= 6 + (g.i % 4);
      let c = g.i % 6;
      if (g.i % 9 === 1 && m >= 5) c = 2; // rotan a LT2E desde junio
      const [ceco, div] = CECOS[c];
      const funcion = FUNC[(g.i + (g.i % 11 === 0 && m >= 8 ? 1 : 0)) % FUNC.length];
      const k = FUNC.indexOf(funcion);
      const base = { mes, posicion: String(pos++), funcion, ceco, operacion: 'NQN', yacimiento: YAC[div], sector: SECT[k], encuadre: g.i % 7 === 0 ? 'FC' : 'PP', gerencia: GER[k], aprobada: true };
      filas.push(entra && !sale ? { ...base, ocupada: true, dni: g.dni, nombre: g.nombre } : { ...base, ocupada: false, dni: null, nombre: null });
    }
  });
  const cecos = []; const movimientos = [];
  meses.forEach((mes, m) => {
    const delMes = filas.filter((f) => f.mes === mes);
    const porCeco = new Map();
    for (const f of delMes) {
      const key = [f.ceco, f.yacimiento, f.sector, f.encuadre, f.gerencia].join('|');
      const c = porCeco.get(key) || { mes, ceco: f.ceco, yacimiento: f.yacimiento, sector: f.sector, encuadre: f.encuadre, gerencia: f.gerencia, posiciones: 0, aprobadas: 0, personas: 0 };
      c.posiciones++; c.aprobadas++; if (f.ocupada) c.personas++; porCeco.set(key, c);
    }
    cecos.push(...porCeco.values());
    if (!m) { movimientos.push({ mes, ingresos: null, bajas: null, rotaciones: null }); return; }
    const a = new Map(filas.filter((f) => f.mes === meses[m - 1] && f.ocupada).map((f) => [f.dni, f]));
    const b = new Map(delMes.filter((f) => f.ocupada).map((f) => [f.dni, f]));
    movimientos.push({ mes, ingresos: [...b.keys()].filter((d) => !a.has(d)).length, bajas: [...a.keys()].filter((d) => !b.has(d)).length,
      rotaciones: [...b].filter(([d, f]) => a.has(d) && a.get(d).ceco !== f.ceco).length });
  });
  const pedido = [];
  meses.slice(1).forEach((mes, k) => {
    for (const [ceco, division] of CECOS) {
      const real = cecos.filter((c) => c.mes === mes && c.ceco === ceco).reduce((a, c) => a + c.personas, 0);
      pedido.push({ mes, ceco, division, cantidad: Math.max(0, Math.round(real / (ceco === 'EFR-FN0945' ? 2 : 1)) + ((k + ceco.length) % 3) - 1) });
    }
  });
  const revisar = { mes: meses.at(-1), no_en_sap: [{ id: nomina[0]?.id, nombre: nomina[0]?.nombre, yacimiento: 'LT2E', sector: 'Producción', ultimo_sap: '2026-10-01' }],
    altas_sap: [{ id: nomina[1]?.id, nombre: nomina[1]?.nombre, ceco: 'EFF-FP0905' }], sin_dni: [] };
  return { filas, resumen: { cecos, pedido, movimientos }, revisar };
}

// Capacitaciones ficticias sobre las mismas personas demo
function capacitaciones(nomina) {
  const gente = nomina.filter((n) => n.dni).slice(0, 40).map((n) => ({ dni: String(n.dni).replace(/\D/g, ''), nombre: n.nombre }));
  const cursos = [
    { id: 'c1', programa: 'Operador Integral de Planta Pre-PEM', area: 'Operaciones', nivel: 1, edicion: 1, fecha_inicio: '2026-11-03', fecha_fin: '2026-12-04', nota_min: 70, asistencia_min: 100, tipo: 'competencias', especialidad: 'Plantas', matriz_id: 8, horas: 120, lugar: 'RDLS / Cutral Co' },
    { id: 'c2', programa: 'Mantenimiento Mecánico', area: 'Mantenimiento', nivel: 1, edicion: 1, fecha_inicio: '2026-10-30', fecha_fin: '2026-12-02', tipo: 'competencias', especialidad: 'Mecánico', matriz_id: 4, horas: 64, lugar: 'RDLS / Cutral Co' },
    { id: 'c3', programa: 'Recorredor de Producción', area: 'Producción', nivel: 1, edicion: 2, fecha_inicio: '2026-11-17', fecha_fin: '2026-12-16', nota_min: 60, tipo: 'competencias', especialidad: 'Recorredor de Producción', matriz_id: 10, horas: 88, lugar: 'RDLS / Cutral Co' },
    { id: 'c4', programa: 'Instrumentos y Sistemas de Control', area: 'Mantenimiento', nivel: 1, edicion: 1, fecha_inicio: '2026-10-19', fecha_fin: '2026-11-05', tipo: 'competencias', especialidad: 'Instrumentos', matriz_id: 6, horas: 48, lugar: 'UTN Cutral Co' },
    { id: 'c5', programa: 'Mantenimiento Eléctrico', area: 'Mantenimiento', nivel: 1, edicion: 1, fecha_inicio: '2026-12-09', fecha_fin: '2027-01-08', tipo: 'competencias', especialidad: 'Eléctrico', matriz_id: 1, horas: 96, lugar: 'RDLS / Cutral Co' },
    { id: 'c6', programa: 'Mantenimiento Mecánico', area: 'Mantenimiento', nivel: 2, edicion: 1, fecha_inicio: '2027-02-02', fecha_fin: '2027-03-02', tipo: 'competencias', especialidad: 'Mecánico', matriz_id: 5, lugar: 'RDLS / Cutral Co' },
    { id: 'c7', programa: 'Inducción SAS', area: null, nivel: 1, edicion: 1, fecha_inicio: '2026-11-10', fecha_fin: '2026-11-10', tipo: 'otros', horas: 8, lugar: 'RDLS' },
    { id: 'c8', programa: 'Taller de Prueba Ficticio', area: null, nivel: 1, edicion: 1, fecha_inicio: '2026-05-21', fecha_fin: '2026-10-30', tipo: 'otros', archivo: 'Registro de asistencia' },
    { id: 'c9', programa: 'Charla Demo de Seguridad', area: null, nivel: 1, edicion: 1, fecha_inicio: '2026-09-02', fecha_fin: '2026-10-23', tipo: 'otros', horas: 2, archivo: 'Registro de asistencia' },
  ];
  const M = [['Eléctrico', 1, 'Mantenimiento - Electricidad nivel 1'], ['Eléctrico', 1, 'AEA 95904 (BA4) - Esquema Habilitación Eléctrica'], ['Eléctrico', 2, 'SOLAR: Analytical Troubleshooting'],
    ['Mecánico', 1, 'Mecánica Nivel 1'], ['Mecánico', 1, 'Mecánica Nivel 2'], ['Instrumentos', 1, 'Instrumento & Sistema de Control - nivel 1'], ['Instrumentos', 2, 'UTN: Instrumentación Avanzada'],
    ['Plantas', 1, 'Operador Integral de Plantas - Nivel 1'], ['Plantas', 3, 'SCADA'], ['Recorredor de Producción', 1, 'Recorredor de Producción - Nivel 1'], ['Recorredor de Producción', 3, 'Gas Lift']];
  const matriz = M.map(([especialidad, nivel, capacitacion], i) => ({ id: i + 1, especialidad, nivel, capacitacion, orden: i + 1 }));
  const cursantes = []; let id = 1;
  gente.forEach((g, i) => {
    const en = [i < 14 && 'c1', i >= 10 && i < 18 && 'c2', i >= 18 && i < 30 && 'c3', i % 5 === 0 && 'c4'].filter(Boolean);
    for (const c of en) {
      const nota = 60 + ((i * 7 + c.length) % 38);
      const asistencia = i % 6 === 1 ? 88.9 : 100;
      const estado = c === 'c3' ? null : nota >= 70 && asistencia === 100 ? 'aprobado' : c === 'c1' ? 'desaprobado' : null;
      cursantes.push({ id: id++, capacitacion_id: c, dni: g.dni, nombre: g.nombre, asistencia, nota: c === 'c3' ? null : nota, estado });
    }
  });
  // c7 (otros) con algunos cursantes; participantes con nivel objetivo y un seguimiento cargado a mano
  gente.slice(0, 6).forEach((g) => cursantes.push({ id: id++, capacitacion_id: 'c7', dni: g.dni, nombre: g.nombre, asistencia: 100, nota: null, estado: 'aprobado' }));
  // registro de asistencia (cursos de capacitación): estado "asistió", fecha y días
  gente.slice(8, 22).forEach((g, i) => cursantes.push({ id: id++, capacitacion_id: i % 3 ? 'c8' : 'c9', dni: g.dni, nombre: g.nombre, asistencia: null, nota: null, estado: 'asistio', fecha: `2026-${i % 3 ? '06' : '09'}-${String(10 + i).padStart(2, '0')}`, dias: i % 4 ? 1 : 3 }));
  const participantes = gente.slice(0, 3).map((g, i) => ({ id: i + 1, dni: g.dni, nombre: g.nombre, especialidad: 'Plantas', nivel_objetivo: 1, estado: 'activo' }))
    .concat([{ id: 9, dni: gente[35].dni, nombre: gente[35].nombre, especialidad: 'Eléctrico', nivel_objetivo: 1, estado: 'activo' }]);
  const seguimiento = [{ id: 1, dni: gente[35].dni, matriz_id: 2, estado: 'cumplida', fecha: '2026-09-10', vencimiento: null, proveedor: 'Demo' },
    { id: 2, dni: gente[2].dni, matriz_id: 8, estado: 'vencida', fecha: '2025-09-10', vencimiento: '2026-09-10', proveedor: 'Demo' }];
  return { cursos, cursantes, matriz, participantes, seguimiento };
}

module.exports = { dotacion, capacitaciones };
