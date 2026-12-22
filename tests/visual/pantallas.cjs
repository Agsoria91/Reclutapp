// Captura todas las pantallas de la app con datos ficticios, para comparar
// antes y después de un cambio de diseño. Ninguna consulta llega a la base.
//   node tests/visual/pantallas.cjs <carpeta>            (ANCHO=900 para otro ancho)
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { datos, STAGES, VAC } = require('./datos-demo.cjs');
const { novedades } = require('./datos-novedades.cjs');
const { dotacion, capacitaciones } = require('./datos-dotacion.cjs');

const OUT = path.resolve(process.argv[2] || 'tests/visual/.nuevo') + '/';
const PUERTO = 5179;
const URL = `http://localhost:${PUERTO}`;
const demo = datos();
const NOV = novedades(demo.nomina);
// Novedades oculta (src/lib/ocultos.js): sus capturas se saltean mientras esté oculta
const NOV_OCULTA = /NOVEDADES_OCULTA\s*=\s*true/.test(fs.readFileSync(path.resolve(__dirname, '../../src/lib/ocultos.js'), 'utf8'));
const DOT = dotacion(demo.nomina);
const CAP = capacitaciones(demo.nomina);

async function servidor() {
  const raiz = path.resolve(__dirname, '../..');
  const srv = spawn('npx', ['vite', '--port', String(PUERTO), '--strictPort'], { cwd: raiz, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(URL); if (r.ok) return srv; } catch { /* todavía no levantó */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  srv.kill(); throw new Error('No levantó el servidor de desarrollo');
}

// Postulaciones web (datos ficticios)
const hace = (d) => new Date(Date.now() - d * 864e5).toISOString();
const BUSQ = [
  { id: 'b1', puesto: 'Operador de producción', yacimiento: 'FDP', diagrama: '7x7', area: 'Operaciones y producción', especialidad: null, exp_min: '2a5', licencia: 'particular', publicada: true, creada: hace(20) },
  { id: 'b2', puesto: 'Mecánico de mantenimiento', yacimiento: 'LT2E', diagrama: '2x1', area: 'Mantenimiento', especialidad: 'Mecánico', exp_min: 'lt2', licencia: 'no', publicada: true, creada: hace(12) },
  { id: 'b3', puesto: 'Pañolero', yacimiento: 'CDA', diagrama: 'LaV', area: 'Almacén y logística', especialidad: null, exp_min: 'sin', licencia: 'no', publicada: false, creada: hace(40) },
];
const pst = (id, nro, b, nombre, dni, extra) => ({ id, nro, busqueda_id: b, area_interes: null, nombre, dni, nacimiento: '1994-05-10', telefono: '2990000000', mail: 'demo@ejemplo.com', localidad: 'Añelo', provincia: 'Neuquén', residencia: 'mas2', estudios: 'sec_completo', experiencia: '2a5', ultima_empresa: 'Empresa Demo', licencia: 'particular', diagramas: ['7x7'], cv_path: id + '.pdf', estado: 'nueva', candidate_id: null, creada: hace(1), actualizada: hace(1), revisada: null, ...extra });
// caso de Seguimiento (lector): proceso sin datos personales
const dia = (d) => hace(d).slice(0, 10);
const CASO = { stage: 'proximo_ingreso', cv_recibido: dia(40), en_entrevista: dia(30), validacion_rrll: dia(24), epo: dia(14), clinica: 'Clínica Demo', clinica_localidad: 'Neuquén', turno_hora: '08:30', aptitud_recibida: dia(6), fecha_ingreso: null, fecha_baja: null, cancelado: false, preingreso_total: 12, preingreso_faltan: 3 };
const POST = [
  pst('w1', 'P-2612-0001', 'b1', 'Demo Ejemplo Uno', '30111222', { vinculo_interno: true, vinculo_nombre: 'Ramiro Ejemplo', vinculo_relacion: 'Otro familiar' }),
  pst('w2', 'P-2612-0002', 'b1', 'Demo Ejemplo Dos', '30222333', { residencia: 'menos1', licencia: 'no', creada: hace(2) }),
  pst('w3', 'P-2612-0003', 'b2', 'Demo Ejemplo Tres', '30333444', { experiencia: 'sin', diagramas: ['LaV'], residencia: 'no_vive', provincia: 'Río Negro', localidad: 'Cipolletti', cv_path: null, creada: hace(3) }),
  pst('w4', 'P-2612-0004', 'b2', 'Demo Ejemplo Cuatro', '30444555', { experiencia: 'gt5', diagramas: ['2x1', '7x7'], creada: hace(4) }),
  pst('w5', 'P-2612-0005', null, 'Demo Ejemplo Cinco', '30555666', { area_interes: 'Mantenimiento', estado: 'banco', creada: hace(9) }),
  pst('w6', 'P-2612-0006', 'b1', 'Demo Ejemplo Seis', '30666777', { estado: 'candidato', revisada: hace(5), creada: hace(15) }),
];

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const srv = await servidor();
  const b = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } } : {});
  async function page({ theme = 'light', mobile = false, staff = true, entrev = false, fac = false, nov = false } = {}) {
    const ctx = await b.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: +(process.env.ANCHO || 1440), height: 900 }, deviceScaleFactor: 1 });
    // nada sale hacia la base real
    await ctx.route(/supabase\.co/, (r) => {
      const u = r.request().url();
      const cap = [[/rest\/v1\/capacitaciones/, CAP.cursos], [/rest\/v1\/capacitacion_cursantes/, CAP.cursantes], [/rest\/v1\/capacitacion_matriz/, CAP.matriz],
        [/rest\/v1\/capacitacion_participantes/, CAP.participantes], [/rest\/v1\/capacitacion_seguimiento/, CAP.seguimiento]].find(([re]) => re.test(u));
      if (cap && !/dni=eq|id=in/.test(decodeURIComponent(u))) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cap[1]) });
      if (/rpc\/caso_seguimiento/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CASO) });
      const nv = nov || fac ? [[/rest\/v1\/nov_periodos/, NOV.periodos], [/rest\/v1\/nov_personal/, NOV.personal], [/rest\/v1\/nov_dias/, NOV.dias], [/rest\/v1\/nov_historial/, NOV.historial],
        [/rest\/v1\/nov_resumen/, NOV.resumen], [/rest\/v1\/nov_envios/, NOV.envios], [/rest\/v1\/liq_parametros/, NOV.params], [/rest\/v1\/facilitadores/, NOV.facilitadores], [/rpc\/mi_parte/, NOV.miParte], [/rpc\/mis_ingresantes/, NOV.ingresantes], [/rpc\/mis_vacantes/, NOV.vacantes], [/rest\/v1\/nov_movimientos/, NOV.movimientos], [/rpc\/sectores_organigrama/, NOV.sectores]].find(([re]) => re.test(u)) : null;
      const body = nv ? JSON.stringify(nv[1]) : /rpc\/busquedas_publicadas/.test(u) ? JSON.stringify(BUSQ.filter((x) => x.publicada)) : /rest\/v1\/postulaciones/.test(u) ? JSON.stringify(POST) : /rest\/v1\/busquedas/.test(u) ? JSON.stringify(BUSQ) : /rpc\/resumen_postulaciones/.test(u) ? JSON.stringify({ nuevas: 4, bytes: 3.2e8 }) : /nombre_de_usuario/.test(u) ? '"RRHH Demo"' : /vacantes_pj\?/.test(u) ? JSON.stringify(VAC) : /vacantes_pj_importaciones/.test(u) ? JSON.stringify([{ importado_at: '2026-11-24T10:00:00Z', archivo: 'Status_Vacantes_demo.csv', filas: VAC.length }]) : '[]';
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-999/*' }, body });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('ERROR en la página:', e.message));
    await p.addInitScript(([t]) => { localStorage.setItem('reclutapp.theme', JSON.stringify(t)); localStorage.setItem('reclutapp.ultimoRespaldo', JSON.stringify(new Date().toISOString())); }, [theme]);
    await p.goto(URL + '/#/login', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
    // esperar a que la app termine de revisar la sesión (si no, pisa los datos de prueba)
    await p.waitForFunction(async () => (await import('/src/lib/store.js')).state.authChecked === true, null, { timeout: 15000 });
    await p.evaluate(async ([d, stages, staff, entrev, fac, nomNov]) => {
      if (nomNov) d.nomina = nomNov;
      const st = await import('/src/lib/store.js');
      const stageMap = Object.fromEntries(stages.map((s) => [s.code, s]));
      const seat = new Map(d.positions.filter((x) => x.candidate_id).map((x) => [x.candidate_id, x]));
      d.candidates.forEach((c) => { c._silla = seat.get(c.id) || null; c._ternas = []; c._evals = staff ? d.evaluaciones.filter((e) => e.candidate_id === c.id) : []; });
      d.positions.forEach((x) => { x._terna = []; });
      st.state.session = { user: { email: 'demo@ejemplo.com', id: 'x' } };
      st.state.isStaff = staff; st.state.canRead = !entrev && !fac; st.state.isEntrevistador = entrev; st.state.isFacilitador = fac; st.state.isLiquidador = !!nomNov; st.state.authChecked = true;
      st.set({ stages, stageMap, positions: d.positions, candidates: d.candidates, nomina: staff ? d.nomina : [], hires: staff ? d.nomina.filter((n) => n.position_id) : [],
        historial: [], avisos: [], plantillas: [], sap: [], evaluaciones: staff ? d.evaluaciones : [], entrevistadores: staff ? d.entrevistadores : [], tablaSalarial: staff ? d.tablaSalarial : [], puestosConvenio: staff ? d.puestosConvenio : [], misEntrevistas: entrev ? d.misEntrevistas : [], misSillas: entrev || fac ? d.misSillas : [], misCumples: entrev ? d.misCumples : [], loading: false, error: null, loadedAt: new Date() });
      if (entrev || fac) { st.set({ positions: [], candidates: [], nomina: [] }); }
    }, [JSON.parse(JSON.stringify(demo)), STAGES, staff, entrev, fac, nov ? NOV.nomina : null]);
    return p;
  }
  const go = async (p, r, wait = 900) => { await p.evaluate((r) => { location.hash = '#/' + r; }, r); await p.waitForTimeout(wait); await p.evaluate(() => window.scrollTo(0, 0)); };
  const tab = async (p, t) => { await p.click(`.m-tab[data-tab="${t}"]`); await p.waitForTimeout(700); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200); };
  const desplegar = async (p) => { const btn = p.locator('button:has-text("Desplegar todo")').first(); if (await btn.count()) { await btn.click(); await p.waitForTimeout(500); } };
  let n = 0;
  const snap = async (p, name) => { await p.screenshot({ path: OUT + name + '.png' }); n++; };
  try {
  let p = await page();
  await go(p, 'mapa', 6000); await snap(p, '01-mapa');
  await go(p, 'posiciones'); await snap(p, '03-posiciones');
  if (await p.locator('[data-hoy="plazos"]').count()) { await p.click('[data-hoy="plazos"]'); await p.waitForTimeout(1200); await p.evaluate(() => window.scrollTo(0, 0)); await snap(p, '03b-plazos-fijos'); await p.click('[data-act="m-pf-off"]'); await p.waitForTimeout(300); await p.click('.m-tab[data-tab="resumen"]'); await go(p, 'posiciones'); }
  await tab(p, 'meses'); await desplegar(p); await snap(p, '04-posiciones-meses');
  await tab(p, 'etapas'); await snap(p, '04b-posiciones-etapas');
  await p.click('[data-et-todo]'); await p.waitForTimeout(300); await snap(p, '04c-etapas-expandido');
  await p.click('.et-card:nth-child(6)'); await p.waitForTimeout(300); await snap(p, '04d-etapas-filtro'); await p.click('[data-et-limpiar]'); await p.click('[data-et-todo]');
  await go(p, 'candidatos'); await tab(p, 'listado'); await snap(p, '05-candidatos');
  await p.evaluate(async () => { const m = await import('/src/views/candidatos.js'); m.openCandidate('c-dup'); }); await p.waitForTimeout(700); await snap(p, '06-candidato-ficha');
  await p.click('[data-act="nueva-ent"]'); await p.waitForTimeout(500); await snap(p, '07-nueva-entrevista');
  await p.keyboard.press('Escape'); await p.evaluate(async () => { const u = await import('/src/components/ui.js'); u.closeDrawer?.(); });
  await go(p, 'candidatos'); await tab(p, 'graficos'); await desplegar(p); await snap(p, '08-candidatos-graficos');
  await go(p, 'posiciones'); await tab(p, 'mapa'); await p.mouse.move(800, 600); await p.mouse.wheel(0, 900); await p.waitForTimeout(500); await snap(p, '03c-pestanas-fijas'); await p.mouse.wheel(0, -3000); await p.waitForTimeout(300);
  await go(p, 'entrevistas'); await tab(p, 'graficos'); await desplegar(p); await snap(p, '09-entrevistas');
  await go(p, 'dashboardpj'); await tab(p, 'busquedas'); await snap(p, '10-dashboardpj');
  await go(p, 'examenes'); await tab(p, 'personas'); await snap(p, '11-examenes');
  await go(p, 'ingresos'); await snap(p, '12-ingresos'); if (await p.locator('[data-propuesta]').count()) { await p.locator('[data-propuesta]').first().click(); await p.waitForTimeout(600); await snap(p, '12b-propuesta'); await p.evaluate(async () => (await import('/src/components/ui.js')).closeDrawer()); }
  await go(p, 'legajos'); await tab(p, 'listado'); await snap(p, '13-legajos');
  await go(p, 'nomina'); await tab(p, 'resumen'); await snap(p, '14-nomina');
  await p.locator(".m-btn-filtros").first().click(); await p.waitForTimeout(500); await snap(p, '15-nomina-filtros');
  await p.locator(".m-btn-filtros").first().click(); await tab(p, 'graficos'); await desplegar(p); await snap(p, '16-nomina-graficos');
  await tab(p, 'perfil'); await snap(p, '16b-nomina-perfil');
  await tab(p, 'listado'); await snap(p, '17-nomina-listado');
  await go(p, 'importar'); await snap(p, '18-importar');
  await go(p, 'revisar', 1200); await snap(p, '18b-revisar');
  await go(p, 'reunion', 4600); await snap(p, '19-reunion');
  await go(p, 'posiciones', 600); await go(p, 'reunion', 1100); await snap(p, '19c-reunion-apertura');
  // pantallas y paneles adicionales
  const abrir = async (js, name) => { await p.evaluate(js); await p.waitForTimeout(700); await snap(p, name); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.evaluate(async () => { (await import('/src/components/ui.js')).closeDrawer(); document.querySelectorAll('dialog').forEach((d) => d.remove()); }); };
  await go(p, 'posiciones'); await abrir(async () => { (await import('/src/views/posiciones.js')).openEditor('p1'); }, '30-editor-silla');
  await abrir(async () => {
    const st = (await import('/src/lib/store.js')).state;
    const v = st.positions.find((x) => !x.candidato_nombre && x.stage !== 'cancelado');
    const m = await import('/src/components/movimientoInterno.js');
    const r = m.cubrirConMovimiento(v);
    const n = st.nomina.find((x) => x.estado === 'activo');
    const inp = r.querySelector('#mi-persona'); inp.value = [...r.querySelectorAll('#mi-personas option')].find((o) => o.value.startsWith(n.nombre)).value;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    const rb = r.querySelector('input[value="nueva_silla"]'); rb.checked = true; rb.dispatchEvent(new Event('change', { bubbles: true }));
  }, '117-silla-movimiento-interno');
  // OT: pedidos de abrir/cerrar sillas y movimientos (vista de RRHH para aprobar)
  await abrir(async () => {
    const st = (await import('/src/lib/store.js')).state;
    const v = st.positions.filter((x) => !x.candidato_nombre);
    const n = st.nomina.find((x) => x.estado === 'activo');
    const hace = (d) => new Date(Date.now() - d * 864e5).toISOString();
    st.solicitudesOT = [
      { id: 's1', tipo: 'movimiento', estado: 'pendiente', position_id: v[0].id, nomina_id: n.id, motivo: 'Cubre la vacante con experiencia en la operación', creado_email: 'ot@ejemplo.com', created_at: hace(1),
        datos: { persona: n.nombre, silla: [v[0].puesto, v[0].sector, v[0].yacimiento].join(' · '), deja: [n.puesto, n.yacimiento].join(' · '), decision: 'nueva_silla', fecha: '2026-12-20', nueva: { puesto: n.puesto, yacimiento: n.yacimiento } } },
      { id: 's2', tipo: 'abrir', estado: 'pendiente', motivo: 'Nuevo pozo en producción', creado_email: 'ot@ejemplo.com', created_at: hace(2), datos: { puesto: 'Operador de producción', yacimiento: 'LT2E', sector: 'Producción', diagrama: '14x14', encuadre: 'PP' } },
      { id: 's3', tipo: 'cerrar', estado: 'aprobada', position_id: v[1].id, motivo: 'Se reorganizó la cuadrilla', creado_email: 'ot@ejemplo.com', created_at: hace(6), resuelto_at: hace(5), resuelto_por: 'RRHH Demo', datos: { puesto: v[1].puesto, yacimiento: v[1].yacimiento, sector: v[1].sector } },
    ];
    (await import('/src/components/solicitudesOT.js')).abrirSolicitudes();
  }, '118-pedidos-ot');
  // OT: solo lectura en la silla y en la ficha del candidato
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); st.state.isOT = true; st.state.soloLectura = true; st.set({}); });
  await go(p, 'posiciones', 900); await snap(p, '118b-ot-posiciones');
  await abrir(async () => { const st = (await import('/src/lib/store.js')).state; (await import('/src/views/posiciones.js')).openEditor(st.positions.find((x) => !x.candidato_nombre).id); }, '118c-ot-silla');
  await abrir(async () => { (await import('/src/views/candidatos.js')).openCandidate('c1'); }, '118d-ot-ficha');
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); st.state.isOT = false; st.state.soloLectura = false; (await import('/src/components/soloLectura.js')).activarSoloLectura(false); st.state.solicitudesOT = []; st.set({}); });
  // Laborales (Relaciones Laborales): candidatos y ficha en solo lectura (sin datos personales ni sueldos).
  // En producción Laborales no carga la nómina: la vaciamos para que la ficha sea fiel.
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); globalThis.__nomBak = st.state.nomina; st.state.nomina = []; st.state.isStaff = false; st.state.isLaborales = true; st.state.soloLectura = true; (await import('/src/components/soloLectura.js')).activarSoloLectura(true); st.set({}); });
  await go(p, 'candidatos', 900); await tab(p, 'listado'); await snap(p, '119-laborales-candidatos');
  await abrir(async () => { (await import('/src/views/candidatos.js')).openCandidate('c1'); }, '119b-laborales-ficha');
  await abrir(async () => { (await import('/src/views/candidatos.js')).openCandidate('c1', { pane: 'evaluacion' }); }, '119c-laborales-evaluacion');
  // Para validar (etapa Validación RRLL): se ponen un par de candidatos demo en esa etapa (uno ya validado).
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); globalThis.__stgBak = {}; (st.state.candidates || []).slice(0, 3).forEach((c, i) => { globalThis.__stgBak[c.id] = [c.stage, c.validacion_sindicato]; c.stage = 'validacion_rrll'; c.validacion_sindicato = i === 0 ? '2026-12-20' : null; c.validacion_sindicato_por = i === 0 ? 'Legales' : null; }); st.set({}); });
  await go(p, 'validar', 800); await snap(p, '119e-laborales-validar');
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); (st.state.candidates || []).forEach((c) => { if (globalThis.__stgBak && globalThis.__stgBak[c.id]) { c.stage = globalThis.__stgBak[c.id][0]; c.validacion_sindicato = globalThis.__stgBak[c.id][1]; c.validacion_sindicato_por = null; } }); st.set({}); });
  await go(p, 'candidatos', 600);
  // Pestaña CV (solo ver): se simula un CV adjunto en el candidato demo para la captura.
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); const c = (st.state.candidates || []).find((x) => x.id === 'c1'); if (c) { globalThis.__cvBak = c.cv_path; c.cv_path = 'demo/cv-ficticio.pdf'; } st.set({}); });
  await abrir(async () => { (await import('/src/views/candidatos.js')).openCandidate('c1', { pane: 'cv' }); }, '119d-laborales-cv');
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); const c = (st.state.candidates || []).find((x) => x.id === 'c1'); if (c) c.cv_path = globalThis.__cvBak || null; st.set({}); });
  await p.evaluate(async () => { document.querySelectorAll('.drawer-root, dialog').forEach((x) => x.remove()); const st = await import('/src/lib/store.js'); st.state.nomina = globalThis.__nomBak || []; st.state.isStaff = true; st.state.isLaborales = false; st.state.soloLectura = false; (await import('/src/components/soloLectura.js')).activarSoloLectura(false); st.set({}); });
  await go(p, 'candidatos'); await abrir(async () => { (await import('/src/components/avisos.js')).openAvisoDrawer('c1'); }, '31-aviso');
  await abrir(async () => { (await import('/src/components/avisos.js')).openPlantillas(); }, '32-plantillas');
  await abrir(async () => { (await import('/src/views/candidatos.js')).openCandidate(null); }, '33-nuevo-candidato');
  await abrir(async () => { (await import('/src/components/ui.js')).confirmDialog('¿Confirmar acción de prueba?', { ok: 'Confirmar' }); }, '34-dialogo');
  await abrir(async () => { (await import('/src/views/usuarios.js')).openChangePassword(); }, '35-contrasena');
  // evaluación de entrevista
  await go(p, 'entrevistas'); await tab(p, 'control'); await snap(p, '35d2-centro-control'); await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(400); await p.click('[data-cc-toggle]'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('.cc-detalle')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(300); await snap(p, '35d3b-desempeno-detalle'); await snap(p, '35d3-centro-control-abajo'); await tab(p, 'salarios'); await snap(p, '35d4-tabla-salarial'); await p.fill('.ts-buscar', 'VII'); await p.waitForTimeout(700); await snap(p, '35d5-tabla-salarial-buscar'); await p.fill('.ts-buscar', ''); await p.waitForTimeout(300); await tab(p, 'control'); await p.evaluate(() => window.scrollTo(0, 0));
  await tab(p, 'evaluaciones'); await snap(p, '35e-evaluaciones-pend');
  await p.click('[data-evvista="eval"]'); await p.waitForTimeout(500);
  const marcas = p.locator('[data-ev-marcar]'); await marcas.nth(0).check(); await p.waitForTimeout(250); await p.locator('[data-ev-marcar]').nth(1).check(); await p.waitForTimeout(250); await p.locator('[data-ev-marcar]').nth(2).check(); await p.waitForTimeout(300);
  await snap(p, '35f-evaluaciones'); await p.click('[data-ev-comparar]'); await p.waitForTimeout(900); await snap(p, '35f2-comparador');
  await p.evaluate(async () => { document.querySelectorAll('.drawer-root').forEach((x) => x.remove()); }); await p.waitForTimeout(300);
  await p.click('[data-ev-cand]'); await p.waitForTimeout(900); await snap(p, '35g-ficha-evaluacion'); await p.evaluate(async () => { const st = await import('/src/lib/store.js'); const c = st.state.candidates.find((x) => (x._evals || []).some((e) => e.evaluador === 'x' && e.remuneracion_pretendida) && x._silla); document.querySelectorAll('.drawer-root').forEach((x) => x.remove()); (await import('/src/views/candidatos.js')).openCandidate(c.id, { pane: 'evaluacion' }); }); await p.waitForTimeout(900); await p.evaluate(() => document.querySelector('.ev-salario')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await snap(p, '35g2-ficha-salario');
  await p.evaluate(async () => { (await import('/src/components/ui.js')).closeDrawer(); document.querySelectorAll('dialog, .drawer-root').forEach((x) => x.remove()); }); await p.waitForTimeout(300);
  // obligatorios, cambios sin guardar y error en castellano
  const limpiar = async () => { await p.evaluate(async () => { (await import('/src/components/ui.js')).closeDrawer(); document.querySelectorAll('dialog, .drawer-root, .toast').forEach((x) => x.remove()); }); await p.waitForTimeout(300); };
  await p.evaluate(async () => { (await import('/src/views/candidatos.js')).openCandidate(null); }); await p.waitForTimeout(700);
  await p.click('.drawer button[type="submit"]'); await p.waitForTimeout(600); await snap(p, '35b-obligatorio'); await limpiar();
  await p.evaluate(async () => { (await import('/src/views/candidatos.js')).openCandidate('c1'); }); await p.waitForTimeout(700);
  await p.fill('.drawer input[name="nombre"]', 'Cambio de prueba'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); await snap(p, '35c-sin-guardar'); await limpiar();
  await p.evaluate(async () => { (await import('/src/components/ui.js')).toast('duplicate key value violates unique constraint "positions_pos_sap_key"', 'error'); }); await p.waitForTimeout(500); await snap(p, '35d-error'); await limpiar();
  await go(p, 'candidatos'); await tab(p, 'reporte'); await snap(p, '36-cand-reporte');
  await go(p, 'entrevistas'); await tab(p, 'tabla'); await snap(p, '37-entrev-tabla');
  await go(p, 'examenes'); await tab(p, 'graficos'); await snap(p, '38-exam-graf');
  await tab(p, 'tablas'); await snap(p, '39-exam-tablas');
  await go(p, 'dashboardpj'); await tab(p, 'graficos'); await snap(p, '40-pj-graf');
  await tab(p, 'tablas'); await snap(p, '41-pj-tablas');
  await go(p, 'legajos'); await tab(p, 'graficos'); await snap(p, '42-legajos-graf');
  await go(p, 'legajos'); await tab(p, 'listado'); await p.evaluate(() => document.querySelector('.tbl tbody tr')?.click()); await p.waitForTimeout(700); await snap(p, '43-legajo-ficha');
  await p.evaluate(async () => { (await import('/src/components/ui.js')).closeDrawer(); });
  await go(p, 'nomina'); await tab(p, 'listado'); await p.evaluate(() => document.querySelector('.tbl tbody tr')?.click()); await p.waitForTimeout(700); await snap(p, '44-nomina-ficha');
  await p.evaluate(async () => { (await import('/src/components/ui.js')).closeDrawer(); });
  await go(p, 'legajos', 1000); await tab(p, 'listado'); await p.click('[data-lfalta="dni"]'); await p.waitForTimeout(500); await snap(p, '44b-legajos-sin-dni'); await p.click('[data-lfalta-off]'); await p.waitForTimeout(300);
  await go(p, 'usuarios', 1200); await snap(p, '45-usuarios');
  await p.check('input[name="rol"][value="entrevistador"]'); await p.waitForTimeout(400); await snap(p, '45b-usuarios-entrevistador'); await p.click('.u-sillas summary'); await p.fill('.u-sillas-buscar', 'chofer'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector('.u-sillas')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await snap(p, '45c-usuarios-sillas');
  { // Uso de la app (datos ficticios)
    const USO = [['2026-12-01','Dirección O&M','lectura','posiciones',4],['2026-12-02','Dirección O&M','lectura','ingresos',2],['2026-12-03','Jefe de Mantenimiento','supervisor','missillas',3],['2026-12-04','Jefe de Mantenimiento','supervisor','misentrevistas',2],['2026-12-04','Gerencia Operaciones','lectura','posiciones',1],['2026-12-05','Analista RRHH','rrhh','candidatos',12]].map(([dia, usuario, rol, pantalla, visitas]) => ({ dia, usuario, rol, pantalla, visitas }));
    await p.context().route(/rpc\/uso_resumen/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USO) }));
    await go(p, 'posiciones', 400); await go(p, 'usuarios', 1200); await p.evaluate(() => { const c = document.querySelector('#uso-box')?.closest('section'); if (c) window.scrollTo(0, c.getBoundingClientRect().top + window.scrollY - 80); }); await p.waitForTimeout(300); await snap(p, '100-usuarios-uso');
  }
  { // Impacto (datos ficticios: fechas de inicio inventadas sobre las sillas demo)
    await p.context().route(/rpc\/impacto_resumen/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ consultas: { lectura: 41, supervisor: 33, facilitador: 10 }, personas: 9, postulaciones: 57, a_candidato: 12 }) }));
    await go(p, 'impacto', 600);
    await p.evaluate(async () => {
      const s = await import('/src/lib/store.js');
      const menos = (iso, n) => new Date(Date.parse(iso) - n * 864e5).toISOString().slice(0, 10);
      s.state.positions.forEach((x, i) => { if (x.fecha_ingreso && i % 6) x.fecha_inicio = menos(x.fecha_ingreso, 45 + ((i * 23) % 60)); });
      s.set({});
    });
    await p.waitForTimeout(500); await snap(p, '105-impacto');
  }
  { // Evolución de la dotación (nóminas mensuales ficticias)
    const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    await p.context().route(/rpc\/dotacion_resumen/, (r) => json(r, DOT.resumen));
    await p.context().route(/rpc\/revisar_nomina_sap/, (r) => json(r, DOT.revisar));
    await p.context().route(/rest\/v1\/nomina_mensual/, (r) => {
      const u = decodeURIComponent(r.request().url());
      const mes = /mes=eq\.(\d{4}-\d{2}-\d{2})/.exec(u)?.[1]; const dni = /dni=eq\.(\d+)/.exec(u)?.[1];
      const off = Number(/offset=(\d+)/.exec(u)?.[1] || 0);
      return json(r, off ? [] : DOT.filas.filter((f) => (!mes || f.mes === mes) && (!dni || f.dni === dni)));
    });
    await p.context().route(/rest\/v1\/capacitaciones/, (r) => {
      const u = decodeURIComponent(r.request().url());
      const ids = /id=in\.\(([^)]*)\)/.exec(u)?.[1]?.split(',');
      return json(r, CAP.cursos.filter((c) => !ids || ids.includes(c.id)));
    });
    await p.context().route(/rest\/v1\/capacitacion_cursantes/, (r) => {
      const dni = /dni=eq\.(\d+)/.exec(decodeURIComponent(r.request().url()))?.[1];
      return json(r, CAP.cursantes.filter((c) => !dni || c.dni === dni));
    });
    const NS = demo.nomina.filter((n) => n.estado === 'activo').slice(0, 6);
    const CAMBIOS = [
      { id: 1, mes: '2026-12-01', nomina_id: NS[0].id, nombre: NS[0].nombre, tipo: 'ceco', actual: 'EFF-FP0901', nuevo: 'EFF-2E0921', detalle: { yac_actual: 'FDP', yac_nuevo: 'LT2E' }, estado: 'pendiente' },
      { id: 2, mes: '2026-12-01', nomina_id: NS[1].id, nombre: NS[1].nombre, tipo: 'ceco', actual: 'EFF-2E0921', nuevo: 'EFF-2E0930', detalle: { yac_actual: 'LT2E', yac_nuevo: 'LT2E' }, estado: 'pendiente' },
      { id: 3, mes: '2026-12-01', nomina_id: null, nombre: 'Ficticio Alta, Ana', tipo: 'alta', actual: null, nuevo: 'activo', detalle: { primero: '2026-11-01', yacimiento: 'LT2E', funcion: 'Operador de planta', ceco: 'EFF-2E0921' }, estado: 'pendiente' },
      { id: 4, mes: '2026-12-01', nomina_id: NS[2].id, nombre: NS[2].nombre, tipo: 'baja', actual: 'activo', nuevo: '2026-11-30', detalle: { ultimo: '2026-11-01', fecha_baja: '2026-11-30', yacimiento: 'FDP' }, estado: 'pendiente' },
      { id: 5, mes: '2026-12-01', nomina_id: NS[3].id, nombre: NS[3].nombre, tipo: 'pos', actual: '3400010', nuevo: '3400099', detalle: {}, estado: 'pendiente' },
      { id: 6, mes: '2026-11-01', nomina_id: NS[4].id, nombre: NS[4].nombre, tipo: 'yacimiento', actual: 'TLM', nuevo: 'LT2E', detalle: { ceco: 'EFF-2E0921' }, estado: 'aprobado', resuelto_at: '2026-11-05T12:00:00Z' },
    ];
    await p.context().route(/rest\/v1\/nomina_sap_cambios/, (r) => {
      const u = decodeURIComponent(r.request().url());
      return json(r, CAMBIOS.filter((c) => (u.includes('estado=eq.pendiente') ? c.estado === 'pendiente' : c.estado !== 'pendiente')));
    });
    await p.context().route(/rest\/v1\/dotacion_ajustes/, (r) => json(r, [{ id: 1, dni: DOT.filas.find((f) => f.mes === '2026-10-01' && f.ocupada && f.yacimiento === 'LT2E')?.dni, campo: 'sector', desde: '2026-10-01', valor: 'Mantenimiento', nota: 'Pasó a la cuadrilla de mantenimiento', origen: 'manual' }]));
    await go(p, 'dotacion', 1500); await snap(p, '113-dotacion');
    // período de 6 meses, filtro LT2E y división desplegada
    await p.click('.fmulti-box[data-multi="mes"] > summary'); await p.waitForTimeout(200);
    await p.click('[data-multi-preset="mes"]:has-text("Año 2026")'); await p.waitForTimeout(500);
    await p.click('[data-act="m-filtros"]'); await p.waitForTimeout(200);
    await p.click('.m-panel [data-filter="yacimiento"][data-value="LT2E"]'); await p.waitForTimeout(500);
    await p.click('[data-act="m-filtros"]'); await p.waitForTimeout(200);
    await p.click('[data-div="LT2E"]'); await p.waitForTimeout(300); await snap(p, '113b-dotacion-periodo');
    await tab(p, 'graficos'); await snap(p, '113f-dotacion-graficos');
    await tab(p, 'listado'); await snap(p, '113g-dotacion-listado');
    await tab(p, 'movimientos'); await p.click('[data-mov="rotacion"]'); await p.waitForTimeout(300);
    await p.click('button[data-hist]'); await p.waitForTimeout(800); await snap(p, '113c-dotacion-historial');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-mov="manual"]'); await p.waitForTimeout(300); await snap(p, '115-dotacion-mov-manual');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-act="m-limpiar"]'); await tab(p, 'resumen');
    await go(p, 'nomina'); await tab(p, 'listado'); await p.evaluate(() => document.querySelector('.tbl tbody tr')?.click()); await p.waitForTimeout(900);
    await p.evaluate(() => document.querySelector('#nom-est')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await snap(p, '113d-nomina-historial');
    await p.evaluate(() => document.querySelector('#nom-cap')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(600); await snap(p, '114c-nomina-capacitaciones');
    await p.click('#nom-mov [data-mv="nuevo"]'); await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('#nom-mov')?.scrollIntoView({ block: 'center' })); await snap(p, '115b-nomina-movimientos');
    await p.click('[data-cp="nuevo"]'); await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('.cp-form')?.scrollIntoView({ block: 'center' })); await snap(p, '115c-nomina-agregar-curso');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await tab(p, 'sap'); await p.waitForTimeout(600);
    await p.click('[data-cs-todos="ceco"]'); await p.waitForTimeout(200); await snap(p, '116-nomina-cambios-sap');
    await tab(p, 'resumen');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    // Capacitaciones (cursos y cursantes ficticios)
    await go(p, 'capacitaciones', 900); await tab(p, 'plan'); await snap(p, '114f-capacitaciones-plan');
    await tab(p, 'personas'); await snap(p, '114g-capacitaciones-personas');
    await p.click('[data-persona]'); await p.waitForTimeout(500); await snap(p, '114h-capacitaciones-persona');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await go(p, 'reunion?ir=capacitacion', 1200); await snap(p, '114i-reunion-capacitacion');
    await go(p, 'capacitaciones', 900); await tab(p, 'cursos');
    await p.click('[data-curso="c1"]'); await p.waitForTimeout(300); await snap(p, '114-capacitaciones');
    await tab(p, 'cursantes'); await snap(p, '114b-capacitaciones-cursantes');
    await tab(p, 'cursos');
    await p.click('[data-cursante]'); await p.waitForTimeout(500); await snap(p, '114d-capacitaciones-cursante');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-act="nuevo"]'); await p.waitForTimeout(500); await snap(p, '114e-capacitaciones-nuevo');
    await p.click('[data-tipo="otros"]'); await p.waitForTimeout(200); await snap(p, '114j-capacitaciones-nuevo-otros');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-curso="c1"]'); await p.click('[data-curso="c8"]'); await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('[data-curso="c8"]')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(300); await snap(p, '114k-capacitaciones-asistencia');
    await p.click('[data-act="filtros"]'); await p.waitForTimeout(300); await p.evaluate(() => window.scrollTo(0, 0)); await snap(p, '114l-capacitaciones-filtros');
    await p.click('[data-multi="programa"] > summary'); await p.waitForTimeout(200); await p.fill('[data-multi-buscar="programa"]', 'man'); await p.waitForTimeout(200); await snap(p, '114n-capacitaciones-curso-buscador');
    await p.click('h1'); await p.waitForTimeout(200);
    await p.click('[data-multi="budget"] > summary'); await p.waitForTimeout(200); await snap(p, '114o-capacitaciones-budget');
    await p.click('h1'); await p.waitForTimeout(200);
    await p.click('[data-act="filtros"]'); await p.waitForTimeout(200);
    await p.click('[data-editar="c8"]'); await p.waitForTimeout(500); await snap(p, '114m-capacitaciones-editar-unir');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    // lector con permiso Dotación: Nómina en solo lectura
    await p.evaluate(async () => { const st = await import('/src/lib/store.js'); st.state.isStaff = false; st.state.isDotacion = true; st.set({}); });
    await go(p, 'nomina'); await tab(p, 'listado'); await snap(p, '113h-nomina-lectura');
    await p.evaluate(() => document.querySelector('.tbl tbody tr')?.click()); await p.waitForTimeout(900); await snap(p, '113i-nomina-lectura-ficha');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(async () => { const st = await import('/src/lib/store.js'); st.state.isStaff = true; st.state.isDotacion = false; st.set({}); });
  }
  await go(p, 'presentar', 1200); await snap(p, '46-presentar');
  await go(p, 'historial?id=p1', 1200); await snap(p, '47-historial');
  await go(p, 'login', 900); await snap(p, '48-login');
  await go(p, 'reunion', 1200); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(600); await snap(p, '49-reunion-2');
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(600); await snap(p, '50-reunion-3');
  // pantallas agregadas: agenda, buscador, duplicados, vista compacta, carga
  await go(p, 'agenda'); await p.click('[data-vista="mes"]'); await p.waitForTimeout(300); await snap(p, '60-agenda-mes');
  await p.click('[data-paso="1"]'); await p.waitForTimeout(300); await p.click('.ag-cel[data-dia$="-08"]'); await p.waitForTimeout(300); await snap(p, '60b-agenda-mes-feriado');
  await p.click('[data-paso="0"]');
  await p.click('[data-vista="semana"]'); await p.waitForTimeout(300); await snap(p, '61-agenda-semana');
  await p.click('[data-vista="mes"]');
  await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.keyboard.type('maqueta'); await p.waitForTimeout(400); await snap(p, '62-buscador');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await go(p, 'candidatos');
  await p.evaluate(async () => { (await import('/src/views/candidatos.js')).openCandidate(null); }); await p.waitForTimeout(600);
  await p.evaluate(() => { const i = document.querySelector('#cand-form [name="dni"]'); i.value = '40000000'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.waitForTimeout(300); await snap(p, '63-duplicado');
  await p.evaluate(async () => { (await import('/src/components/ui.js')).closeDrawer(); });
  await go(p, 'nomina'); await tab(p, 'listado'); await p.click('#btn-compacto'); await p.waitForTimeout(300); await snap(p, '64-compacto');
  await p.click('#btn-compacto'); await p.waitForTimeout(200);
  // uso: tarjeta al pasar el mouse, aviso con Deshacer, encabezado fijo
  await go(p, 'candidatos'); await tab(p, 'listado');
  const fila = p.locator('.tbl--cand tbody tr').nth(2); await fila.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await fila.hover(); await p.mouse.move(400, (await fila.boundingBox()).y + 12); await p.waitForTimeout(700); await snap(p, '67-tarjeta-flotante');
  await p.mouse.move(5, 5);
  await p.evaluate(async () => { (await import('/src/components/ui.js')).toastDeshacer('Demo Ejemplo: Examen Médico', () => {}, { ms: 60000 }); }); await p.waitForTimeout(400); await snap(p, '68-deshacer');
  await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await go(p, 'nomina'); await tab(p, 'listado'); await p.evaluate(() => { const w = document.querySelector('.m-lista .table-wrap'); w.scrollTop = 600; }); await p.waitForTimeout(300); await snap(p, '69-encabezado-fijo');
  // diseño: campanita, franja desplegada, detalle de gráfico, estado vacío
  await go(p, 'nomina'); await tab(p, 'resumen'); await p.click('#btn-campana'); await p.waitForTimeout(300); await snap(p, '70-campana');
  await p.keyboard.press('Escape'); await p.click('[data-cum-toggle]'); await p.waitForTimeout(200); await snap(p, '71-franja-abierta'); await p.click('[data-cum-toggle]');
  await go(p, 'entrevistas'); await tab(p, 'graficos'); const col = p.locator('.cols .col').nth(2); await col.scrollIntoViewIfNeeded(); await col.hover(); await p.mouse.move((await col.boundingBox()).x + 20, (await col.boundingBox()).y + 60); await p.waitForTimeout(300); await snap(p, '72-detalle-grafico');
  await go(p, 'candidatos'); await tab(p, 'listado'); await p.fill('#cand-search', 'zzzz'); await p.waitForTimeout(400); await snap(p, '73-sin-resultados'); await p.fill('#cand-search', '');
  await p.evaluate(async () => { const st = await import('/src/lib/store.js'); st.set({ loading: true, positions: [], candidates: [] }); location.hash = '#/posiciones'; });
  await p.waitForTimeout(600); await snap(p, '65-cargando');
  await p.context().close();

  p = await page({ theme: 'dark' });
  await go(p, 'posiciones'); await snap(p, '20-oscuro-posiciones');
  await go(p, 'nomina'); await tab(p, 'resumen'); await snap(p, '21-oscuro-nomina');
  await p.context().close();

  p = await page({ staff: false });
  await go(p, 'posiciones'); await snap(p, '22-lector-posiciones');
  await tab(p, 'etapas'); await snap(p, '22b-lector-etapas'); await tab(p, 'mapa');
  // lector con Seguimiento: busca a la persona por nombre y abre el caso (POS SAP + proceso)
  { const nom = await p.evaluate(async () => { const st = await import('/src/lib/store.js'); st.state.isSeguimiento = true; const x = st.state.positions.find((q) => q.candidato_nombre && q.pos_sap && q.stage === 'proximo_ingreso') || st.state.positions.find((q) => q.candidato_nombre && q.pos_sap); return x.candidato_nombre.split(' ')[0]; });
    await go(p, 'posiciones'); await p.evaluate(async () => (await import('/src/components/buscador.js')).abrirBuscador()); await p.fill('#bus-q', nom); await p.waitForTimeout(500); await snap(p, '108-lector-buscar-persona');
    await p.keyboard.press('Enter'); await p.waitForTimeout(1000); await snap(p, '108b-lector-caso'); }
  await p.context().close();

  // ingreso sin sesión: pantalla limpia y aviso con correo no corporativo
  { const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(/supabase\.co/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const q = await ctx.newPage(); await q.goto(URL + '/#/login', { waitUntil: 'networkidle' }); await q.waitForTimeout(800);
    await q.screenshot({ path: OUT + '48b-login-sin-sesion.png' }); n++;
    await q.fill('input[name="email"]', 'persona@gmail.com'); await q.fill('input[name="password"]', 'cualquiera'); await q.click('button[type="submit"]'); await q.waitForTimeout(500);
    await q.screenshot({ path: OUT + '48c-login-gmail.png' }); n++; await ctx.close(); }
  // rol entrevistador (supervisor)
  p = await page({ staff: false, entrev: true });
  await go(p, 'misentrevistas', 1200); await snap(p, '75a-entrevistador-resumen'); await p.evaluate(() => window.scrollTo(0, 700)); await p.waitForTimeout(300); await snap(p, '75a2-entrevistador-resumen-abajo'); await p.evaluate(() => window.scrollTo(0, 0)); await tab(p, 'listado'); await snap(p, '75-entrevistador'); await p.click('[data-mevista="hist"]'); await p.waitForTimeout(400); await snap(p, '75b-entrevistador-historial'); await go(p, 'missillas', 1000); await snap(p, '75e-entrevistador-sillas'); await p.click('[data-ms-mes] > summary'); await p.waitForTimeout(300); await p.click('[data-ms-mes-ninguno]'); await p.waitForTimeout(300); await p.locator('[data-ms-mes-opt]').first().check(); await p.waitForTimeout(400); await snap(p, '75e2-sillas-meses'); await p.click('[data-ms-mes-todos]'); await p.waitForTimeout(300); await p.click('[data-ms-pend]'); await p.waitForTimeout(400); await snap(p, '75e3-sillas-pendientes'); await p.click('[data-ms-pend]'); await p.waitForTimeout(200); await p.click('[data-m-filtros="missillas"]'); await p.waitForTimeout(300); await p.click('[data-filter="etapa"][data-value]:not([data-value=""])'); await p.waitForTimeout(400); await snap(p, '75f-entrevistador-sillas-filtro'); await go(p, 'miagenda', 900); await snap(p, '75g-entrevistador-agenda'); await p.click('#btn-campana'); await p.waitForTimeout(400); await snap(p, '75h-entrevistador-campana'); await p.keyboard.press('Escape'); await go(p, 'misentrevistas', 800); await tab(p, 'listado'); await tab(p, 'listado'); await p.click('[data-mevista="pend"]'); await p.waitForTimeout(300);
  await p.click('[data-mevista="espera"]'); await p.waitForTimeout(400); await snap(p, '75d-entrevistador-espera'); await p.click('[data-me-cand]'); await p.waitForTimeout(900); await snap(p, '76-entrevistador-ficha'); await p.check('input[name="ev_dec"][value="rechazado"]'); await p.evaluate(() => { const b = document.querySelector('.drawer-body'); b.scrollTop = b.scrollHeight; }); await p.waitForTimeout(300); await snap(p, '76b-entrevistador-decision');
  await p.context().close();

  // Novedades (RRHH con permiso Liquidador) y Parte diario (Facilitador)
  p = await page({ nov: true });
  if (!NOV_OCULTA) {
  await go(p, 'novedades', 1500); await snap(p, '80-novedades-estado');
  await tab(p, 'grilla'); await snap(p, '81-novedades-grilla');
  await p.click('[data-nv-dia]'); await p.waitForTimeout(600); await snap(p, '82-novedades-dia'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await tab(p, 'alertas'); await snap(p, '83-novedades-alertas');
  await tab(p, 'envio'); await p.waitForTimeout(500); await snap(p, '83b-novedades-liquidaciones');
  // Control de recibos con recibos ficticios en PDF armados al vuelo
  await tab(p, 'recibos'); await snap(p, '83c-novedades-recibos-vacio');
  const { recibosDemo } = require('./recibos-demo.cjs');
  await p.setInputFiles('#rc-file', await recibosDemo(path.join(OUT, '_recibos'), NOV.personal.map((x) => ({ ...x, dias: NOV.dias.filter((d) => d.personal_id === x.id) })), NOV.personal[0].periodo));
  await p.waitForFunction(() => document.querySelectorAll('.rc-fila').length >= 6 && !/Leyendo/.test(document.querySelector('.rc-drop')?.textContent || ''), null, { timeout: 20000 }); await p.waitForTimeout(500);
  await snap(p, '83d-novedades-recibos');
  console.log('  recibos:', await p.evaluate(() => [...document.querySelectorAll('.rc-fila')].map((tr) => tr.querySelector('.pill')?.textContent + ' | ' + tr.querySelector('.rc-corta')?.textContent)));
  await tab(p, 'historial'); await p.fill('#nv-q', 'a'); await p.waitForTimeout(500); await p.click('[data-hist]'); await p.waitForTimeout(800); await snap(p, '84-novedades-historial');
  await p.fill('#nv-q', ''); await tab(p, 'liquidacion'); await p.waitForTimeout(800); await p.click('[data-liq]'); await p.waitForTimeout(500); await snap(p, '85-novedades-liquidacion');
  await tab(p, 'movimientos'); await p.waitForTimeout(600); await snap(p, '109-novedades-movimientos');
  await tab(p, 'estado'); await p.click('#nv-importar'); await p.waitForTimeout(500); await snap(p, '86-novedades-importar'); await p.keyboard.press('Escape');
  }
  await go(p, 'usuarios', 1200); await p.check('input[name="rol"][value="facilitador"]'); await p.waitForTimeout(600); await snap(p, '87-usuarios-facilitador');
  await go(p, 'nomina'); await p.evaluate(async (id) => { const m = await import('/src/views/nomina.js'); m.abrirPersona(id); }, NOV.personal[5].nomina_id); await p.waitForTimeout(900);
  await p.evaluate(() => { const b = document.querySelector('.drawer-body'); b.scrollTop = b.scrollHeight; }); await p.waitForTimeout(300); await snap(p, '88-nomina-historial-novedades');
  await p.context().close();
  p = await page({ staff: false, fac: true });
  await go(p, 'parte', 1500); await snap(p, '89-facilitador-hoy');
  await go(p, 'sillas', 1000); await snap(p, '112-facilitador-posiciones'); await go(p, 'parte', 1500);
  await p.click('.nv-hoy [data-nv-dia] >> nth=0'); await p.waitForTimeout(500); await snap(p, '111-facilitador-dia'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await tab(p, 'mes'); await snap(p, '90-facilitador-mes');
  await p.click('#pt-mover'); await p.waitForTimeout(500); await p.check('input[name=pers] >> nth=0'); await p.selectOption('select[name=sector]', { index: 1 }); await p.waitForTimeout(200); await snap(p, '110-facilitador-mover');
  await p.context().close();
  p = await page({ staff: false, fac: true, mobile: true });
  await go(p, 'parte', 1500); await snap(p, '91-movil-facilitador-hoy');
  await p.context().close();
  p = await page({ nov: true, theme: 'dark' });
  if (!NOV_OCULTA) {
  await go(p, 'novedades', 1500); await snap(p, '92-oscuro-novedades');
  await tab(p, 'grilla'); await p.click('[data-nv-dia]'); await p.waitForTimeout(600); await snap(p, '93-oscuro-novedades-dia'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  }
  await go(p, 'candidatos'); await p.evaluate(async () => { const m = await import('/src/views/candidatos.js'); m.openCandidate('c-dup'); }); await p.waitForTimeout(700); await snap(p, '94-oscuro-ficha');
  await p.context().close();
  p = await page({ staff: false, fac: true, theme: 'dark' });
  await go(p, 'parte', 1500); await snap(p, '95-oscuro-facilitador');
  await p.context().close();
  p = await page({});
  await go(p, 'candidatos'); await tab(p, 'listado'); await p.click('th.ordenable >> nth=0'); await p.waitForTimeout(300); await p.click('th.ordenable >> nth=0'); await p.waitForTimeout(300); await snap(p, '98-tabla-ordenada');
  await p.click('tr[data-id] >> nth=1'); await p.waitForTimeout(700); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700); await snap(p, '99-ficha-siguiente');
  console.log('  título de la pestaña:', await p.title());
  { let n = 0; p.on('request', (r) => { if (r.method() === 'PATCH' && r.url().includes('/candidates')) n++; });
    await p.dblclick('.ficha-acciones .btn--primary'); await p.waitForTimeout(1200); console.log('  guardados con doble clic:', n); }
  await p.context().route(/rest\/v1\/stages/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-999/*' }, body: JSON.stringify(STAGES) }));
  await p.context().route(/rest\/v1\/candidates/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-999/*' }, body: JSON.stringify(demo.candidates) }));
  await p.evaluate(async () => (await import('/src/lib/store.js')).loadAll({ silent: true })); await p.waitForTimeout(800);
  await p.keyboard.press('Escape'); await go(p, 'candidatos'); await tab(p, 'listado'); await p.click('tr[data-id] >> nth=4'); await p.waitForTimeout(700); const antes = await p.textContent('.fh-nav span');
  await p.click('[data-siguiente]'); await p.waitForTimeout(1500); console.log('  guardar y siguiente:', antes, '→', await p.textContent('.fh-nav span').catch(() => 'sin ficha'));
  await p.context().close();
  p = await page({});
  await go(p, 'candidatos'); await p.evaluate(async () => {
    const { state } = await import('/src/lib/store.js');
    const c = state.candidates.find((x) => x.stage === 'apto' && x._silla) || state.candidates.find((x) => x.stage === 'apto');
    Object.assign(c, { vinculo_interno: 'Ramiro Ejemplo · Otro familiar', autorizacion_corporativa: null });
    const m = await import('/src/views/candidatos.js'); m.openCandidate(c.id);
  }); await p.waitForTimeout(700); await snap(p, '106-ficha-vinculo');
  await p.click('.etapas [data-etapa="proximo_ingreso"]'); await p.click('.ficha-acciones button.btn--primary[type=submit]'); await p.waitForTimeout(700); await snap(p, '106b-ficha-falta-autorizacion');
  await p.context().close();
  // Candidatos › Carga rápida de CVs (CV ficticios armados al vuelo)
  p = await page({});
  await go(p, 'cargacv', 1200); await snap(p, '107-carga-rapida-vacia');
  const libre = await p.evaluate(async () => { const { state } = await import('/src/lib/store.js'); const s = state.positions.find((x) => !x.candidato_nombre && x.stage !== 'ingresado'); const c = state.candidates.find((x) => String(x.dni || '').length >= 7); return { area: s.yacimiento, sector: s.sector, dni: c?.dni }; });
  const { cvsDemo } = require('./cvs-demo.cjs');
  const cvs = await cvsDemo(path.join(OUT, '_cvs'), libre.dni);
  await p.selectOption('#f-procedencia', 'Sindicato'); await p.waitForTimeout(200);
  await p.selectOption('#f-area', libre.area); await p.waitForTimeout(200);
  await p.selectOption('#f-servicio', libre.sector).catch(() => {}); await p.waitForTimeout(200);
  await p.setInputFiles('input[data-archivos]', cvs); await p.waitForFunction(() => !document.querySelector('.cr-leyendo'), null, { timeout: 20000 }); await p.waitForTimeout(400);
  await snap(p, '107b-carga-rapida-revision');
  console.log('  carga rápida:', await p.evaluate(() => [...document.querySelectorAll('.cr-tabla tbody tr')].map((tr) => [...tr.querySelectorAll('input')].map((i) => i.value).concat(tr.querySelector('.cr-est')?.textContent, tr.querySelector('.cr-dest')?.textContent).join(' | '))));
  // guardado con la base simulada: se registran los pedidos que haría la app
  const pedidos = []; let nid = 0;
  await p.route(/supabase\.co/, (r) => {
    const q = r.request(); const u = q.url(); const m = q.method();
    if (m === 'GET' || m === 'HEAD') return r.fallback();
    const corto = u.replace(/^.*?(rest\/v1|storage\/v1|rpc)\//, '$1/').split('?')[0];
    pedidos.push(m + ' ' + corto);
    const body = /rest\/v1\/candidates/.test(u) && m === 'POST' ? JSON.stringify({ id: 'nuevo-' + (++nid) }) : /storage/.test(u) ? JSON.stringify({ Key: 'cvs/x' }) : '[]';
    r.fulfill({ status: 200, contentType: 'application/json', body });
  });
  await p.click('#cr-guardar'); await p.waitForSelector('.cr-fin', { timeout: 20000 }); await p.waitForTimeout(400);
  await snap(p, '107c-carga-rapida-terminada');
  console.log('  carga rápida, pedidos:', pedidos.join(' · '));
  fs.rmSync(path.join(OUT, '_cvs'), { recursive: true, force: true });
  await p.context().close();
  p = await page({ mobile: true });
  await go(p, 'posiciones', 1200); await snap(p, '96-movil-resumen-dia');
  await p.evaluate(() => document.querySelector('.rd-hoy')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await snap(p, '96b-movil-para-hoy'); await p.evaluate(() => window.scrollTo(0, 0));
  await p.evaluate(async () => { const m = await import('/src/views/candidatos.js'); m.openCandidate('c-dup'); }); await p.waitForTimeout(700); await snap(p, '97-movil-ficha');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.evaluate(async () => { const m = await import('/src/views/candidatos.js'); const { state } = await import('/src/lib/store.js'); const ids = state.candidates.slice(0, 60).map((c) => c.id); m.openCandidate(ids[2], { lista: ids }); }); await p.waitForTimeout(700); await snap(p, '97b-movil-ficha-lista');
  await p.evaluate(() => { const d = document.querySelector('.drawer'); d.scrollTop = 420; }); await p.waitForTimeout(300); await snap(p, '97c-movil-ficha-abajo');
  await p.context().close();

  p = await page({ mobile: true });
  await go(p, 'mapa', 5000); await snap(p, '23-movil-mapa');
  await go(p, 'agenda'); await snap(p, '66-movil-agenda');
  await go(p, 'candidatos'); await tab(p, 'listado'); await snap(p, '24-movil-candidatos');
  await go(p, 'nomina'); await tab(p, 'resumen'); await snap(p, '25-movil-nomina');
  {
    const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    await p.context().route(/rpc\/dotacion_resumen/, (r) => json(r, DOT.resumen));
    await p.context().route(/rpc\/revisar_nomina_sap/, (r) => json(r, DOT.revisar));
    await p.context().route(/rest\/v1\/nomina_mensual/, (r) => {
      const u = decodeURIComponent(r.request().url());
      const mes = /mes=eq\.(\d{4}-\d{2}-\d{2})/.exec(u)?.[1];
      const off = Number(/offset=(\d+)/.exec(u)?.[1] || 0);
      return json(r, off ? [] : DOT.filas.filter((f) => !mes || f.mes === mes));
    });
  }
  await go(p, 'dotacion', 1200); await snap(p, '113e-movil-dotacion');
  await go(p, 'inicio', 900); await snap(p, '26-movil-inicio');
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(300); await snap(p, '26b-movil-inicio-abajo');
  await p.context().close();
  p = await page({ mobile: true, theme: 'dark' });
  await go(p, 'inicio', 900); await snap(p, '26c-movil-inicio-oscuro');
  await p.context().close();
  p = await page({ mobile: true, staff: false, entrev: true });
  await go(p, 'inicio', 1200); await snap(p, '26d-movil-inicio-supervisor');
  } finally {
    await b.close();
    srv.kill();
  }
  console.log(`${n} pantallas en ${OUT}`);
})().catch((e) => { console.error(e); process.exit(1); });
