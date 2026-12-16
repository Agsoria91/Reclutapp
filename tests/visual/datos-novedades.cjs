// Datos FICTICIOS de novedades (parte diario) para las pruebas visuales. Nunca agregar datos reales.
// Personas tomadas de la nómina ficticia de datos-demo.cjs; montos de parámetros inventados.
function novedades(nominaDemo) {
  const nomina = JSON.parse(JSON.stringify(nominaDemo)); // copia: no cambia las otras pantallas
  const hoy = new Date();
  // período a mes vencido: novedades del mes en curso, que se liquidan el mes siguiente; al menos 12 días cargados
  const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const hoyS = iso(hoy);
  const desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  const cierre = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
  const per = iso(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1));
  const fechas = [];
  for (const f = new Date(desde); f <= cierre; f.setDate(f.getDate() + 1)) fechas.push({ s: iso(f), w: f.getDay() });
  const nCarga = Math.max(12, fechas.findIndex((x) => x.s === hoyS) + 1);
  const dia7 = fechas[6].s;
  const CUAD = [['Compresión', 'FDP', 'Facilitador Demo 1', '7x7', 'A'], ['Generación', 'FDP', 'Facilitador Demo 1', '7x7', 'B'], ['Mecánica', 'LT2E', 'Facilitador Demo 2', '5x2', 'Y'], ['Recorredores', 'LT2E', 'Facilitador Demo 2', '10x5', 'B']];
  const CATS = ['H', 'I', 'J', 'L', 'M'];
  const personal = nomina.filter((n) => n.estado === 'activo').slice(0, 28).map((n, i) => {
    const [cuadrilla, yac, fac, diag, turno] = CUAD[i % 4];
    n.categoria = CATS[i % CATS.length]; n.nro_pers = String(70000 + i); n.ceco = `EFF-${yac === 'FDP' ? 'FP' : '2E'}09${String(1 + (i % 4)).padStart(2, '0')}`;
    const dias = [];
    for (let d = 1; d <= nCarga; d++) {
      const fecha = fechas[d - 1].s;
      let cod; let ing = null; let egr = null; let h = {};
      if (diag === '5x2') { cod = [0, 6].includes(fechas[d - 1].w) ? 'F' : 'D'; if (cod === 'D') { ing = 8; egr = 18; h = { h_dia: 9, h50: 1 }; } }
      else {
        const L = diag === '10x5' ? 15 : 14; const W = diag === '10x5' ? 10 : 7; const k = (d - 1 + i * 3) % L;
        if (k >= W) cod = 'F';
        else if (turno === 'A' && k >= 4) { cod = 'N'; ing = 20; egr = 8; h = { h_dia: 1, h50: 2, noc: 7, noc50: 2 }; }
        else { cod = 'D'; ing = 8; egr = 20; h = { h_dia: 8, h50: 4 }; }
      }
      if (i === 5 && d >= 2 && d <= 3) { cod = 'V'; ing = null; egr = null; h = {}; }
      if (i === 9 && d === 2) { cod = 'AU'; ing = null; egr = null; h = {}; }
      if (i === 11 && d === 1) { cod = 'F'; ing = 8; egr = 20; h = { h_dia: 8, h50: 4 }; } // alerta: franco con horario
      if (i >= 26 && fecha === hoyS) { cod = null; ing = null; egr = null; h = {}; } // sin cargar hoy
      dias.push({ personal_id: 'np' + i, fecha, codigo: cod, ing, egr, vianda: ing != null ? 1 : null, ...h, updated_at: hoy.toISOString() });
    }
    return { id: 'np' + i, periodo: per, nro_pers: n.nro_pers, nomina_id: n.id, nombre: n.nombre, yacimiento: yac, cuadrilla, diagrama: diag, turno, facilitador: fac, ingresante: false, dias };
  });
  const sinNom = { id: 'np-x', periodo: per, nro_pers: '79999', nomina_id: null, nombre: 'Persona Demo Sin Cruce', yacimiento: 'FDP', cuadrilla: 'Compresión', diagrama: '7x7', turno: 'A', facilitador: 'Facilitador Demo 1', dias: [] };
  personal.push(sinNom);
  const dias = personal.flatMap((p) => p.dias);
  const historial = [{ id: 'h1', nro_pers: personal[5].nro_pers, nomina_id: personal[5].nomina_id, nombre: personal[5].nombre, periodo: per, fecha: per, tipo: 'vacaciones', detalle: '02/12 al 03/12 · 2 días', origen: 'planilla' },
    { id: 'h2', nro_pers: personal[3].nro_pers, nomina_id: personal[3].nomina_id, nombre: personal[3].nombre, periodo: per, fecha: per, tipo: 'mayor_funcion', detalle: '6 días a Cat M', origen: 'planilla' }];
  const basicos = Object.fromEntries([...'ABCDEFGHIJKLM'].map((c, i) => [c, 500000 + i * 30000]).concat([['IV', 700000], ['VI', 760000], ['VII', 800000], ['VIII', 850000], ['X', 900000]]));
  const params = [{ vigencia: '2026-01-01', basicos, adicionales: { antig: 6000, viaje: 6000, vianda: 35000, vianda_extra: 35000, desayuno: 15000, paz: 250000, yac: 150000, disp: 150000, gp: 30000, lavado: 30000, torre: 100000, nr1: 550000, nr2: 400000 } }];
  const resumen = [{ personal_id: 'np5', periodo: per, nro_pers: personal[5].nro_pers, nomina_id: personal[5].nomina_id, cuadrilla: 'Generación', diagrama: '7x7', turno: 'B', trabajados: 14, francos: 14, francos_trabajados: 1, vacaciones: 2, licencias: 0, ausencias: 0, h50: 56, h100: 12, nocturnas: 0, feriado: 0, pasivas: 2, viaje: 0, viandas: 14, mayor_funcion: 0, desarraigo: 14 }];
  const miParte = { periodo: per, estado: 'abierto', enviados: [1], alcance: { yacimientos: ['FDP'], sectores: ['Producción'], cuadrillas: [] },
    personal: personal.filter((p) => p.facilitador === 'Facilitador Demo 1').map(({ id, nombre, yacimiento, cuadrilla, diagrama, turno, ingresante, dias: ds }, i) => ({ id, nombre, yacimiento, sector: 'Producción', cuadrilla, diagrama, turno, ingresante,
      movido: i === 1 ? { desde: fechas[1].s, de: 'LBAS › Producción › Compresión' } : null,
      // la primera semana cargada; el resto se ve proyectado según el diagrama
      dias: i % 3 === 0 ? ds.filter((d) => d.fecha <= dia7) : ds })) };
  const vacantes = [
    { id: 'v1', puesto: 'Operador de producción', yacimiento: 'FDP', sector: 'PRODUCCIÓN', diagrama: '7x7', turno: '12 h', etapa: 'Entrevista', orden: 3, fecha_objetivo: per.slice(0, 8) + '20', fecha_ingreso: null },
    { id: 'v2', puesto: 'Recorredor', yacimiento: 'FDP', sector: 'PRODUCCIÓN', diagrama: '7x7', turno: '12 h', etapa: 'Próximo ingreso', orden: 9, fecha_objetivo: per.slice(0, 8) + '15', fecha_ingreso: per.slice(0, 8) + '16' },
    { id: 'v3', puesto: 'Supervisor de turno', yacimiento: 'FDP', sector: 'PRODUCCIÓN', diagrama: '7x7', turno: '12 h', etapa: 'Sin candidato', orden: 1, fecha_objetivo: null, fecha_ingreso: null }];
  const movimientos = [
    { id: 'm1', nombre: personal[1].nombre, desde: fechas[1].s, de_yacimiento: 'LBAS', de_sector: 'Producción', de_cuadrilla: 'Compresión', de_diagrama: '7x7', a_yacimiento: 'FDP', a_sector: 'Producción', a_cuadrilla: 'Compresión', a_diagrama: '7x7', motivo: 'Cobertura de relevo', avisar: true, autor_nombre: 'Facilitador Demo 1', created_at: hoy.toISOString(), visto_at: null },
    { id: 'm2', nombre: personal[2].nombre, desde: fechas[4].s, de_yacimiento: 'FDP', de_sector: 'Producción', de_cuadrilla: 'Generación', de_diagrama: '7x7', a_yacimiento: 'FDP', a_sector: 'Producción', a_cuadrilla: 'Compresión', a_diagrama: '7x7', motivo: 'Refuerzo de cuadrilla', avisar: false, autor_nombre: 'Facilitador Demo 1', created_at: hoy.toISOString(), visto_at: null }];
  const sectores = [{ yacimiento: 'FDP', sector: 'Producción', personas: 24, sillas: 6 }, { yacimiento: 'FDP', sector: 'Mantenimiento', personas: 18, sillas: 4 }, { yacimiento: 'LT2E', sector: 'PLANTAS', personas: 0, sillas: 3 }, { yacimiento: 'LT2E', sector: 'Planta', personas: 12, sillas: 0 }, { yacimiento: 'FDP', sector: 'Well Services', personas: 9, sillas: 2 }];
  const ingresantes = [{ nomina_id: 'nl0', nombre: 'Ingresante Demo', puesto: 'Operador de planta', yacimiento: 'FDP', sector: 'Producción', fecha_ingreso: per.slice(0, 8) + '16' }];
  return {
    nomina,
    periodos: [{ periodo: per, estado: 'abierto', archivo: 'Novedades_demo.xlsx' }],
    personal: personal.map(({ dias: _d, ...p }) => p), dias, historial, params, resumen, miParte, ingresantes, vacantes, movimientos, sectores,
    facilitadores: [{ email: 'facilitador1@ejemplo.com', nombre: 'Facilitador Demo 1', yacimientos: ['FDP'], cuadrillas: ['Compresión', 'Generación'] }],
    envios: [{ periodo: per, email: 'facilitador1@ejemplo.com', quincena: 1, enviado_at: hoy.toISOString() }],
  };
}
module.exports = { novedades };
