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

module.exports = { dotacion };
