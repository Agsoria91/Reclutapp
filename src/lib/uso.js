// Resumen del registro de uso (filas de uso_resumen: dia, usuario, rol, pantalla, visitas).
// "Consultas" = visitas de quienes no son RRHH (Dirección, supervisores, facilitadores):
// cada una es una consulta que no tuvo que pasar por RRHH.

export const ROL_USO = { rrhh: 'RRHH', lectura: 'Lectura', supervisor: 'Supervisor', facilitador: 'Facilitador', ot: 'OT' };

export const PANTALLA_USO = {
  mapa: 'Mapa', impacto: 'Impacto', posiciones: 'Posiciones', candidatos: 'Candidatos', cargacv: 'Carga rápida de CVs', misentrevistas: 'Mis entrevistas', missillas: 'Mis sillas',
  miagenda: 'Mi agenda', entrevistas: 'Entrevistas', agenda: 'Agenda', dashboardpj: 'Dashboard PJ', examenes: 'Exámenes',
  ingresos: 'Ingresos', legajos: 'Legajos', nomina: 'Nómina', importar: 'Importar', usuarios: 'Usuarios', revisar: 'Revisar datos',
  novedades: 'Novedades', parte: 'Parte diario', reunion: 'Modo reunión', presentar: 'Presentar', historial: 'Historial de silla',
};
export const nombrePantalla = (k) => PANTALLA_USO[k] || (k ? k[0].toUpperCase() + k.slice(1) : '');

export function resumirUso(filas = []) {
  const personas = new Map();
  const porRol = {};
  const porPantalla = {};
  let consultas = 0;
  const diasConsulta = new Set();
  for (const f of filas) {
    const v = Number(f.visitas) || 0;
    const clave = `${f.usuario || '—'}|${f.rol}`;
    const p = personas.get(clave) || { usuario: f.usuario || '—', rol: f.rol, visitas: 0, dias: new Set(), ultima: '', pantallas: {} };
    p.visitas += v;
    p.dias.add(f.dia);
    if (f.dia > p.ultima) p.ultima = f.dia;
    p.pantallas[f.pantalla] = (p.pantallas[f.pantalla] || 0) + v;
    personas.set(clave, p);
    porRol[f.rol] = (porRol[f.rol] || 0) + v;
    if (f.rol !== 'rrhh') {
      consultas += v;
      diasConsulta.add(f.dia);
      porPantalla[f.pantalla] = (porPantalla[f.pantalla] || 0) + v;
    }
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const lista = [...personas.values()].map((p) => ({ usuario: p.usuario, rol: p.rol, visitas: p.visitas, dias: p.dias.size, ultima: p.ultima, pantalla: top(p.pantallas) }))
    .sort((a, b) => b.visitas - a.visitas || a.usuario.localeCompare(b.usuario));
  const fuera = lista.filter((p) => p.rol !== 'rrhh');
  return {
    personas: lista,
    activos: fuera.length,
    consultas,
    porDia: diasConsulta.size ? Math.round((consultas / diasConsulta.size) * 10) / 10 : 0,
    porRol,
    pantallaTop: top(porPantalla),
  };
}
