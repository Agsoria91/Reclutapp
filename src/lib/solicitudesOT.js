// Pedidos de OT (abrir silla, cerrar silla, movimiento interno): textos para mostrarlos.
export const TIPO_SOL = { abrir: 'Abrir silla', cerrar: 'Cerrar silla', movimiento: 'Movimiento interno' };

const une = (...v) => v.filter(Boolean).join(' · ');

export function resumenSolicitud(s) {
  const d = s?.datos || {};
  if (s?.tipo === 'abrir') {
    return { titulo: une(d.puesto, d.yacimiento), detalle: une(d.sector, d.diagrama, d.encuadre, d.pos_sap && `POS ${d.pos_sap}`) };
  }
  if (s?.tipo === 'cerrar') {
    return { titulo: une(d.puesto, d.yacimiento), detalle: une(d.sector, d.pos_sap && `POS ${d.pos_sap}`, d.candidato && `en la silla: ${d.candidato}`) };
  }
  if (s?.tipo === 'movimiento') {
    const queda = d.decision === 'nueva_silla'
      ? `se abre una nueva silla${d.nueva?.puesto ? ` de ${une(d.nueva.puesto, d.nueva.yacimiento)}` : ''}`
      : 'el puesto que deja se optimiza';
    return { titulo: `${d.persona || 'Persona'} → ${d.silla || 'silla'}`, detalle: une(d.deja && `deja ${d.deja}`, queda, d.fecha && `desde ${d.fecha.split('-').reverse().join('/')}`) };
  }
  return { titulo: '', detalle: '' };
}

export const pendientesOT = (lista) => (lista || []).filter((s) => s.estado === 'pendiente');
