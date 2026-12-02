// Sillas que quedaron sin titular porque la persona se dio de baja (últimos días),
// con la terna disponible para reemplazarla. Cálculo puro (tiene pruebas).
const dia = (v) => String(v || '').slice(0, 10);
const masDias = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function sillasSinTitular({ positions = [], historial = [], candidates = [], hoy, dias = 30, ocultas = new Set(), orden = () => 0 }) {
  const desde = masDias(hoy, -dias);
  const cById = new Map(candidates.map((c) => [c.id, c]));
  const out = [];
  for (const p of positions) {
    if (p.candidate_id || p.stage !== 'sin_candidato') continue;
    const bajas = historial.filter((h) => h.position_id === p.id && h.rol === 'titular' && h.motivo === 'baja' && h.hasta && dia(h.hasta) >= desde)
      .sort((a, b) => dia(b.hasta).localeCompare(dia(a.hasta)));
    const b = bajas[0];
    if (!b) continue;
    const clave = `${p.id}|${dia(b.hasta)}`;
    if (ocultas.has(clave)) continue;
    const terna = (p._terna || []).filter((c) => !['cancelado', 'ingresado'].includes(c.stage) && c.id !== b.candidate_id);
    out.push({
      p, clave, fecha: dia(b.hasta), quien: cById.get(b.candidate_id)?.nombre || '',
      disponibles: terna.filter((c) => !c._silla).sort((x, y) => orden(y) - orden(x) || String(x.nombre).localeCompare(String(y.nombre), 'es')),
      ocupados: terna.filter((c) => c._silla),
    });
  }
  return out.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
