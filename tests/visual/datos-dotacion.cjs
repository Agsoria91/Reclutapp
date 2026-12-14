// Datos ficticios para "Evolución de la dotación": 12 nóminas mensuales armadas
// con las personas demo, el resumen que devolvería dotacion_resumen() y el pedido.
const CECOS = [['EFF-FP0901', 'FORT'], ['EFF-FP0905', 'FORT'], ['EFF-2E0921', 'LT2E'], ['EFF-AS0901', 'SALA'], ['EFF-FN1001', 'TLM'], ['EFR-FN0945', 'FORT'], ['EFR-FN0945', 'LT2E']];
const FUNC = ['Operador de campo', 'Operador de planta', 'Mecánico', 'Electricista', 'Supervisor'];
const OPER = { FORT: 'FDP', LT2E: 'LT2E', SALA: 'ASAL', TLM: 'TLM' };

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
      const base = { mes, posicion: String(pos++), funcion, ceco, operacion: OPER[div], aprobada: true };
      filas.push(entra && !sale ? { ...base, ocupada: true, dni: g.dni, nombre: g.nombre } : { ...base, ocupada: false, dni: null, nombre: null });
    }
  });
  const cecos = []; const movimientos = [];
  meses.forEach((mes, m) => {
    const delMes = filas.filter((f) => f.mes === mes);
    const porCeco = new Map();
    for (const f of delMes) { const c = porCeco.get(f.ceco) || { mes, ceco: f.ceco, posiciones: 0, aprobadas: 0, personas: 0 }; c.posiciones++; c.aprobadas++; if (f.ocupada) c.personas++; porCeco.set(f.ceco, c); }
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
      const real = cecos.find((c) => c.mes === mes && c.ceco === ceco)?.personas || 0;
      pedido.push({ mes, ceco, division, cantidad: Math.max(0, Math.round(real / (ceco === 'EFR-FN0945' ? 2 : 1)) + ((k + ceco.length) % 3) - 1) });
    }
  });
  return { filas, resumen: { cecos, pedido, movimientos } };
}

module.exports = { dotacion };
