// Usuarios: RRHH (edita y ve datos sensibles) y Lectores (supervisión/dirección,
// solo lectura, sin datos personales). Alta, nueva contraseña y baja sin entrar a Supabase.
// Lectores: solo correos @efis.com(.ar) / @tecpetrol.com(.ar) (la base también lo valida).
import '../views/novedades.css';
import { html } from '../lib/html.js';
import { state } from '../lib/store.js';
import { sb } from '../lib/supabase.js';
import { toast, confirmDialog, openDrawer, closeDrawer, opcionesDe } from '../components/ui.js';
import { mascot } from '../components/mascot.js';
import { SUBSECTORES } from '../lib/evaluacion.js';
import { mKpis } from '../components/moderno.js';
import { resumirUso, ROL_USO, nombrePantalla } from '../lib/uso.js';

// Contraseña temporal legible (sin caracteres ambiguos), generada en el navegador.
export function tempPassword(len = 14) {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const buf = crypto.getRandomValues(new Uint32Array(len));
  return [...buf].map((n) => abc[n % abc.length]).join('');
}

export function render(el) {
  if (!state.isStaff) { el.innerHTML = String(mascot('empty', { title: 'Solo RRHH', text: 'Iniciá sesión con un usuario de RRHH.' })); return; }
  if (el._init) return;
  el._init = true;
  el.innerHTML = String(html`
    <section class="m-head"><div><h1>Usuarios</h1></div></section>
    <section class="card">
      <form id="u-form" class="form-grid">
        <label class="field"><span>Correo corporativo</span><input name="email" type="email" required autocomplete="off" placeholder="nombre@tecpetrol.com"></label>
        <label class="field"><span>Nombre</span><input name="nombre" autocomplete="off"></label>
        <fieldset class="field--wide"><legend>Rol</legend><div class="checks">
          <label class="check"><input type="radio" name="rol" value="lector" checked> <span><b>Lectura</b> — supervisión y dirección: ve posiciones, candidatos e indicadores, sin datos personales ni sueldos. No edita.</span></label>
          <label class="check"><input type="radio" name="rol" value="entrevistador"> <span><b>Entrevistador</b> — supervisores: ve y evalúa solo a los candidatos de su sector y yacimiento, sin datos personales.</span></label>
          <label class="check"><input type="radio" name="rol" value="facilitador"> <span><b>Facilitador</b> — carga el parte diario de sus cuadrillas. No ve DNI, sueldos ni importes.</span></label>
          <label class="check"><input type="radio" name="rol" value="staff"> <span><b>RRHH</b> — edita todo y ve datos sensibles, nómina y legajos.</span></label>
        </div></fieldset>
        <div class="field--wide u-alcance" hidden></div>
        <div class="field--wide u-fac" hidden></div>
        <div class="form-actions field--wide"><span class="spacer"></span><button class="btn btn--primary" type="submit">Dar acceso</button></div>
      </form>
    </section>
    <section class="card"><h2 class="card-title">Uso de la app · últimos 30 días</h2><div id="uso-box">${mascot('loading', { compact: true, size: 90 })}</div></section>
    <section class="card"><h2 class="card-title">Facilitadores</h2><div id="f-list">${mascot('loading', { compact: true, size: 90 })}</div></section>
    <section class="card"><h2 class="card-title">Entrevistadores</h2><div id="e-list">${mascot('loading', { compact: true, size: 90 })}</div></section>
    <section class="card"><h2 class="card-title">Lectura (supervisión y dirección)</h2><div id="l-list">${mascot('loading', { compact: true, size: 90 })}</div></section>
    <section class="card"><h2 class="card-title">RRHH</h2><div id="u-list">${mascot('loading', { compact: true, size: 90 })}</div></section>
    <section class="card"><h2 class="card-title">Respaldo de datos</h2>
      <p class="muted">Descarga en un archivo todas las sillas, candidatos, ternas y la nómina completa. Guardalo en el OneDrive/Drive de RRHH (contiene datos personales: no lo compartas fuera del equipo). Con ese archivo se pueden restaurar los datos si algo saliera mal.</p>
      <div class="form-actions"><button class="btn btn--primary" data-act="respaldo">Descargar respaldo</button></div>
    </section>`);
  load(el);

  el.querySelector('#u-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const email = f.email.value.trim().toLowerCase();
    if (!/^[^@\s]+@(tecpetrol|efis)\.com(\.ar)?$/.test(email)) { toast('Solo correos @efis.com, @efis.com.ar, @tecpetrol.com o @tecpetrol.com.ar', 'error'); return; }
    const alc = f.rol.value === 'entrevistador' ? leerAlcance(f) : null;
    if (alc && !alc.sectores.length && !alc.sillas.length) { toast('Elegí al menos un sector o sillas puntuales para el entrevistador.', 'error'); return; }
    const fac = f.rol.value === 'facilitador' ? leerFac(f) : null;
    if (fac && !fac.yacimientos.length && !fac.cuadrillas.length && !fac.sectores.length) { toast('Elegí al menos un yacimiento, un sector o una cuadrilla para el facilitador.', 'error'); return; }
    await upsert(el, email, f.nombre.value.trim(), `Acceso creado para ${email}`, f.rol.value, alc || fac);
    f.reset(); el.querySelector('.u-alcance').hidden = true; el.querySelector('.u-fac').hidden = true;
  });
  el.querySelector('#u-form').addEventListener('change', (e) => {
    if (e.target.name !== 'rol') return;
    const box = el.querySelector('.u-alcance');
    box.hidden = e.target.value !== 'entrevistador';
    if (!box.hidden && !box.childElementCount) box.innerHTML = String(alcanceCampos());
    const bf = el.querySelector('.u-fac');
    bf.hidden = e.target.value !== 'facilitador';
    if (!bf.hidden && !bf.childElementCount) facCampos().then((h) => { bf.innerHTML = String(h); });
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { email, nombre, rol } = b.dataset;
    if (b.dataset.act === 'alcance') editarAlcance(el, email);
    if (b.dataset.act === 'fac-editar') editarFac(el, email);
    if (b.dataset.act === 'remove-fac') {
      if (!(await confirmDialog(`¿Quitarle el acceso de facilitador a ${email}? El parte que cargó queda guardado.`, { ok: 'Quitar acceso', danger: true }))) return;
      const { error } = await sb.rpc('facilitador_remove', { p_email: email });
      if (error) return toast(error.message, 'error');
      toast('Acceso quitado', 'ok'); load(el);
    }
    if (b.dataset.act === 'remove-entrev') {
      if (!(await confirmDialog(`¿Quitarle el acceso de entrevistador a ${email}? Sus evaluaciones quedan guardadas.`, { ok: 'Quitar acceso', danger: true }))) return;
      const { error } = await sb.rpc('entrevistador_remove', { p_email: email });
      if (error) return toast(error.message, 'error');
      toast('Acceso quitado', 'ok'); load(el);
    }
    if (b.dataset.act === 'reset') {
      if (!(await confirmDialog(`¿Generar una contraseña temporal nueva para ${email}? La actual deja de funcionar.`, { ok: 'Generar' }))) return;
      await upsert(el, email, nombre, `Contraseña restablecida para ${email}`, rol);
    }
    if (b.dataset.act === 'remove-lector') {
      if (!(await confirmDialog(`¿Quitarle el acceso de lectura a ${email}? No va a poder ver la app.`, { ok: 'Quitar acceso', danger: true }))) return;
      const { error } = await sb.rpc('lector_remove', { p_email: email });
      if (error) return toast(error.message, 'error');
      toast('Acceso quitado', 'ok'); load(el);
    }
    if (b.dataset.act === 'remove') {
      if (!(await confirmDialog(`¿Quitarle el acceso de RRHH a ${email}? Deja de editar y de ver datos sensibles.`, { ok: 'Quitar acceso', danger: true }))) return;
      const { error } = await sb.rpc('staff_remove', { p_email: email });
      if (error) return toast(error.message, 'error');
      toast('Acceso quitado', 'ok'); load(el);
    }
  });
}

async function upsert(el, email, nombre, title, rol = 'staff', alc = null) {
  const pass = tempPassword();
  if (rol === 'entrevistador' && !alc) alc = entrevistadores.find((x) => x.email === email) || null;
  if (rol === 'facilitador' && !alc) alc = facilitadores.find((x) => x.email === email) || null;
  const { error } = rol === 'facilitador'
    ? await sb.rpc('facilitador_upsert', { p_email: email, p_nombre: nombre || null, p_password: pass, p_yacimientos: alc?.yacimientos || [], p_cuadrillas: alc?.cuadrillas || [], p_ver_historial: !!alc?.ver_historial, p_sectores: alc?.sectores || [] })
    : rol === 'entrevistador'
    ? await sb.rpc('entrevistador_upsert', { p_email: email, p_nombre: nombre || null, p_password: pass, p_sectores: alc?.sectores || [], p_yacimientos: alc?.yacimientos || [], p_puestos: alc?.puestos || [], p_subsectores: alc?.subsectores || [], p_sillas: alc?.sillas || [] })
    : await sb.rpc(rol === 'lector' ? 'lector_upsert' : 'staff_upsert_user', { p_email: email, p_nombre: nombre || null, p_password: pass });
  if (error) { toast(error.message, 'error'); return; }
  showPassword(title, email, pass);
  load(el);
}

function showPassword(title, email, pass) {
  const root = openDrawer(html`
    <p>Pasale estos datos a la persona por un canal privado. <b>No se van a volver a mostrar.</b></p>
    <div class="secret"><span class="muted">Usuario</span><code>${email}</code>
      <span class="muted">Contraseña temporal</span><code id="tmp-pass">${pass}</code></div>
    <p class="muted small">Entra con su correo en la página de ingreso y la cambia desde <b>Mi contraseña</b>.</p>
    <div class="form-actions"><button class="btn" data-copy>Copiar</button><span class="spacer"></span><button class="btn btn--primary" data-close>Listo</button></div>`,
  { title });
  root.querySelector('[data-copy]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(`Usuario: ${email}\nContraseña temporal: ${pass}\n${location.origin + location.pathname}`); toast('Copiado', 'ok'); }
    catch { toast('No se pudo copiar; seleccioná el texto a mano', 'error'); }
  });
}

async function load(el) {
  loadUso(el);
  loadLectores(el);
  loadFacilitadores(el);
  loadEntrevistadores(el);
  const { data, error } = await sb.from('staff').select('*').order('email');
  const box = el.querySelector('#u-list');
  if (!box) return;
  if (error) { box.innerHTML = String(mascot('error', { compact: true, size: 90, text: error.message })); return; }
  const me = state.session?.user?.email?.toLowerCase();
  if (!box._liq) {
    box._liq = true;
    box.addEventListener('change', async (e) => {
      const i = e.target.closest('[data-liq-email]'); if (!i) return;
      const em = i.dataset.liqEmail;
      if (em === me && !i.checked && !(await confirmDialog('¿Quitarte el permiso Liquidador? Solo otro liquidador puede volver a dártelo.', { ok: 'Quitar', danger: true }))) { i.checked = true; return; }
      const { error: er } = await sb.rpc('set_liquidador', { p_email: em, p_valor: i.checked });
      if (er) { toast(er.message, 'error'); i.checked = !i.checked; return; }
      toast(i.checked ? `${em} ahora es Liquidador` : `${em} ya no es Liquidador`, 'ok');
    });
  }
  box.innerHTML = String(html`<ul class="user-list">${data.map((u) => html`<li>
    <span><strong>${u.nombre || u.email}</strong> <small class="muted">${u.email}</small> ${u.email === me ? html`<span class="tag">vos</span>` : ''}</span>
    <span class="user-actions">
      ${state.isLiquidador ? html`<label class="nv-sw" title="Liquidación estimada y parámetros con importes"><input type="checkbox" data-liq-email="${u.email}" ${u.liquidador ? html`checked` : ''}><span></span>Liquidador</label>` : u.liquidador ? html`<span class="tag">Liquidador</span>` : ''}
      <button class="btn btn--ghost btn--sm" data-act="reset" data-rol="staff" data-email="${u.email}" data-nombre="${u.nombre || ''}">Nueva contraseña</button>
      ${u.email === me ? '' : html`<button class="btn btn--danger-ghost btn--sm" data-act="remove" data-email="${u.email}">Quitar acceso</button>`}
    </span></li>`)}</ul>`);
}

async function loadLectores(el) {
  const box = el.querySelector('#l-list');
  if (!box) return;
  const { data, error } = await sb.from('lectores').select('*').order('email');
  if (error) {
    box.innerHTML = String(html`<p class="note">Falta aplicar en la base el cambio de acceso corporativo (archivo 20261115001200_acceso_corporativo.sql).</p>`);
    return;
  }
  if (!box._seg) {
    box._seg = true;
    box.addEventListener('change', async (e) => {
      const i = e.target.closest('[data-seg-email]'); if (!i) return;
      const em = i.dataset.segEmail;
      const { error: er } = await sb.rpc('set_seguimiento', { p_email: em, p_valor: i.checked });
      if (er) { toast(er, 'error'); i.checked = !i.checked; return; }
      toast(i.checked ? `${em} ahora tiene Seguimiento` : `${em} ya no tiene Seguimiento`, 'ok');
    });
    box.addEventListener('change', async (e) => {
      const i = e.target.closest('[data-dot-email]'); if (!i) return;
      const em = i.dataset.dotEmail;
      const { error: er } = await sb.rpc('set_dotacion', { p_email: em, p_valor: i.checked });
      if (er) { toast(er, 'error'); i.checked = !i.checked; return; }
      toast(i.checked ? `${em} ahora ve la Nómina y la Evolución de la dotación` : `${em} ya no ve la Nómina ni la Evolución con nombres`, 'ok');
    });
    box.addEventListener('change', async (e) => {
      const i = e.target.closest('[data-ot-email]'); if (!i) return;
      const em = i.dataset.otEmail;
      const { error: er } = await sb.rpc('set_ot', { p_email: em, p_valor: i.checked });
      if (er) { toast(er, 'error'); i.checked = !i.checked; return; }
      toast(i.checked ? `${em} ahora tiene permiso OT` : `${em} ya no tiene permiso OT`, 'ok');
    });
    box.addEventListener('change', async (e) => {
      const i = e.target.closest('[data-lab-email]'); if (!i) return;
      const em = i.dataset.labEmail;
      const { error: er } = await sb.rpc('set_laborales', { p_email: em, p_valor: i.checked });
      if (er) { toast(er, 'error'); i.checked = !i.checked; return; }
      toast(i.checked ? `${em} ahora tiene permiso Laborales` : `${em} ya no tiene permiso Laborales`, 'ok');
    });
  }
  box.innerHTML = String(data.length ? html`<ul class="user-list">${data.map((u) => html`<li>
    <span><strong>${u.nombre || u.email}</strong> <small class="muted">${u.email}</small></span>
    <span class="user-actions">
      <label class="nv-sw" title="Abre el caso de cada persona: proceso, turno médico e ingreso, sin datos personales"><input type="checkbox" data-seg-email="${u.email}" ${u.seguimiento ? html`checked` : ''}><span></span>Seguimiento</label>
      <label class="nv-sw" title="Nómina completa y Evolución de la dotación con nombres y movimientos, sin DNI, contacto ni sueldo"><input type="checkbox" data-dot-email="${u.email}" ${u.dotacion ? html`checked` : ''}><span></span>Dotación</label>
      <label class="nv-sw" title="Ve todo lo de RRHH en solo lectura (incluidos datos personales y sueldos, sin observaciones médicas) y pide abrir o cerrar sillas y movimientos internos"><input type="checkbox" data-ot-email="${u.email}" ${u.ot ? html`checked` : ''}><span></span>OT</label>
      <label class="nv-sw" title="Relaciones Laborales: ve candidatos, entrevistas y motivos de caída en solo lectura, para reportes de avances. Sin datos personales ni sueldos"><input type="checkbox" data-lab-email="${u.email}" ${u.laborales ? html`checked` : ''}><span></span>Laborales</label>
      <button class="btn btn--ghost btn--sm" data-act="reset" data-rol="lector" data-email="${u.email}" data-nombre="${u.nombre || ''}">Nueva contraseña</button>
      <button class="btn btn--danger-ghost btn--sm" data-act="remove-lector" data-email="${u.email}">Quitar acceso</button>
    </span></li>`)}</ul>` : html`<p class="muted small vacio">Todavía no diste acceso de lectura a nadie.</p>`);
}

export function openChangePassword() {
  const root = openDrawer(html`<form id="pw-form" class="form-grid">
    <label class="field field--wide"><span>Nueva contraseña</span><input name="p1" type="password" minlength="10" required autocomplete="new-password"></label>
    <label class="field field--wide"><span>Repetila</span><input name="p2" type="password" minlength="10" required autocomplete="new-password"></label>
    <p class="muted small field--wide">Mínimo 10 caracteres.</p>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button class="btn btn--primary" type="submit">Guardar</button></div>
  </form>`, { title: 'Mi contraseña' });
  root.querySelector('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { p1, p2 } = e.target;
    if (p1.value !== p2.value) return toast('Las contraseñas no coinciden', 'error');
    const { error } = await sb.auth.updateUser({ password: p1.value });
    if (error) return toast(error.message, 'error');
    toast('Contraseña actualizada', 'ok'); closeDrawer();
  });
}

// ---------------------------------------------------------------------------
// Entrevistadores: alcance por sector (obligatorio), yacimiento y puesto (vacíos = todos)
// ---------------------------------------------------------------------------
let entrevistadores = [];

function opcionesAlcance() {
  return {
    sectores: opcionesDe(state.candidates.map((c) => c.servicio), state.positions.map((p) => p.sector)),
    subsectores: opcionesDe(SUBSECTORES, state.candidates.map((c) => c.subsector)),
    yacimientos: opcionesDe(state.candidates.map((c) => c.area), state.positions.map((p) => p.yacimiento)),
    puestos: opcionesDe(state.candidates.map((c) => c.posicion)),
  };
}

function alcanceCampos(a = {}) {
  const o = opcionesAlcance();
  const marcado = (lista, v) => (lista || []).some((x) => x.toLowerCase() === v.toLowerCase());
  const grupo = (name, titulo, vals, sel) => html`<fieldset class="u-grupo"><legend>${titulo}</legend><div class="checks">
    ${vals.map((v) => html`<label class="check chip-check"><input type="checkbox" name="${name}" value="${v}" ${marcado(sel, v) ? html`checked` : ''}> ${v}</label>`)}</div></fieldset>`;
  return html`${grupo('a_sector', 'Sectores', o.sectores, a.sectores)}
    ${grupo('a_sub', 'Especialidad (sin marcar = todas)', o.subsectores, a.subsectores)}
    ${grupo('a_yac', 'Yacimientos (sin marcar = todos)', o.yacimientos, a.yacimientos)}
    <details class="u-puestos" ${(a.puestos || []).length ? html`open` : ''}><summary>Limitar a puestos (sin marcar = todos)</summary>${grupo('a_puesto', 'Puestos', o.puestos, a.puestos)}</details>
    ${sillasCampos(a.sillas || [])}`;
}

// Sillas puntuales: si se marcan, el entrevistador ve solo esas sillas (titular, terna e historial)
function sillasCampos(sel) {
  const grupos = new Map();
  [...state.positions].sort((x, y) => `${x.yacimiento} ${x.sector} ${x.puesto}`.localeCompare(`${y.yacimiento} ${y.sector} ${y.puesto}`, 'es', { numeric: true }))
    .forEach((p) => { const k = [p.yacimiento, p.sector].filter(Boolean).join(' · ') || 'Sin área'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
  return html`<details class="u-sillas" ${sel.length ? html`open` : ''}><summary>Limitar a sillas puntuales${sel.length ? ` · ${sel.length} elegidas` : ''} (reemplaza al sector)</summary>
    <input type="search" class="u-sillas-buscar" placeholder="Filtrar sillas" aria-label="Filtrar sillas" autocomplete="off">
    <div class="u-sillas-lista">${[...grupos.entries()].map(([g, ps]) => html`<fieldset class="u-grupo" data-u-grupo><legend>${g}</legend><div class="checks">
      ${ps.map((p) => html`<label class="check chip-check" data-u-silla="${[g, p.puesto].join(' ').toLowerCase()}"><input type="checkbox" name="a_silla" value="${p.id}" ${sel.includes(p.id) ? html`checked` : ''}> ${p.puesto}</label>`)}</div></fieldset>`)}</div>
  </details>`;
}
if (typeof document !== 'undefined' && !document._uSillas) {
  document._uSillas = true;
  document.addEventListener('input', (e) => {
    if (!e.target.matches?.('.u-sillas-buscar')) return;
    const q = e.target.value.trim().toLowerCase();
    const box = e.target.closest('.u-sillas');
    box.querySelectorAll('[data-u-silla]').forEach((l) => { l.hidden = q && !l.dataset.uSilla.includes(q) && !l.querySelector('input').checked; });
    box.querySelectorAll('[data-u-grupo]').forEach((g) => { g.hidden = ![...g.querySelectorAll('[data-u-silla]')].some((l) => !l.hidden); });
  });
}

function leerAlcance(form) {
  const v = (n) => [...form.querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
  return { sectores: v('a_sector'), subsectores: v('a_sub'), yacimientos: v('a_yac'), puestos: v('a_puesto'), sillas: v('a_silla') };
}

const resumenAlcance = (u) => ((u.sillas || []).length ? `${u.sillas.length} ${u.sillas.length === 1 ? 'silla puntual' : 'sillas puntuales'}: ${u.sillas.map((id) => state.positions.find((p) => p.id === id)?.puesto).filter(Boolean).join(', ')}` : [u.sectores.join(', '), (u.subsectores || []).join(', '), u.yacimientos.length ? u.yacimientos.join(', ') : 'todos los yacimientos', u.puestos.length ? u.puestos.join(', ') : ''].filter(Boolean).join(' · '));

async function loadEntrevistadores(el) {
  const box = el.querySelector('#e-list');
  if (!box) return;
  const { data, error } = await sb.from('entrevistadores').select('*').order('email');
  if (error) { box.innerHTML = String(mascot('error', { compact: true, size: 90, text: error.message })); return; }
  entrevistadores = data;
  box.innerHTML = String(data.length ? html`<ul class="user-list">${data.map((u) => html`<li>
    <span><strong>${u.nombre || u.email}</strong> <small class="muted">${u.email}</small><small class="muted block">${resumenAlcance(u)}</small></span>
    <span class="user-actions">
      <button class="btn btn--ghost btn--sm" data-act="alcance" data-email="${u.email}">Editar alcance</button>
      <button class="btn btn--ghost btn--sm" data-act="reset" data-rol="entrevistador" data-email="${u.email}" data-nombre="${u.nombre || ''}">Nueva contraseña</button>
      <button class="btn btn--danger-ghost btn--sm" data-act="remove-entrev" data-email="${u.email}">Quitar acceso</button>
    </span></li>`)}</ul>` : html`<p class="muted small vacio">Todavía no hay entrevistadores.</p>`);
}

function editarAlcance(el, email) {
  const u = entrevistadores.find((x) => x.email === email);
  if (!u) return;
  const root = openDrawer(html`<form id="alc-form" class="form-grid">
    <label class="field field--wide"><span>Nombre</span><input name="nombre" value="${u.nombre || ''}" autocomplete="off"></label>
    <div class="field--wide">${alcanceCampos(u)}</div>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button class="btn btn--primary" type="submit">Guardar</button></div>
  </form>`, { title: u.nombre || u.email });
  root.querySelector('#alc-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = leerAlcance(e.target);
    if (!a.sectores.length && !a.sillas.length) { toast('Elegí al menos un sector o sillas puntuales para el entrevistador.', 'error'); return; }
    const { error } = await sb.rpc('entrevistador_upsert', { p_email: email, p_nombre: e.target.nombre.value.trim() || null, p_password: null, p_sectores: a.sectores, p_yacimientos: a.yacimientos, p_puestos: a.puestos, p_subsectores: a.subsectores, p_sillas: a.sillas });
    if (error) { toast(error.message, 'error'); return; }
    toast('Alcance actualizado', 'ok'); closeDrawer(); loadEntrevistadores(el);
  });
}

// ---------------------------------------------------------------------------
// Facilitadores: cargan el parte diario de sus cuadrillas (yacimientos y/o cuadrillas)
// ---------------------------------------------------------------------------
let facilitadores = [];
let cuadrillasCache = null; let sectoresCache = null;
const sectorClave = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/s$/, '');
// sectores del organigrama (Nómina y sillas), uno por nombre: se prefiere la grafía de la Nómina
async function sectoresOrg() {
  if (sectoresCache) return sectoresCache;
  const { data } = await sb.rpc('sectores_organigrama');
  const m = new Map();
  for (const r of data || []) {
    const k = sectorClave(r.sector); const x = m.get(k) || { sector: r.sector, personas: 0, sillas: 0, yacs: new Set() };
    if (x.sector === x.sector.toUpperCase() && r.sector !== r.sector.toUpperCase()) x.sector = r.sector;
    x.personas += r.personas; x.sillas += r.sillas; x.yacs.add(r.yacimiento); m.set(k, x);
  }
  sectoresCache = [...m.values()].sort((a, b) => b.personas - a.personas || a.sector.localeCompare(b.sector, 'es'));
  return sectoresCache;
}
async function facCampos(a = {}) {
  if (!cuadrillasCache) { const { data } = await sb.from('nov_cuadrillas').select('*'); cuadrillasCache = data || []; }
  const yacs = opcionesDe(cuadrillasCache.map((x) => x.yacimiento), state.nomina.map((n) => n.yacimiento), a.yacimientos || []);
  const cuads = opcionesDe(cuadrillasCache.map((x) => x.cuadrilla), a.cuadrillas || []);
  const marcado = (lista, v) => (lista || []).some((x) => sectorClave(x) === sectorClave(v));
  const secs = await sectoresOrg();
  const otrosSec = (a.sectores || []).filter((x) => !secs.some((y) => sectorClave(y.sector) === sectorClave(x)));
  const grupo = (name, titulo, vals, sel) => html`<fieldset class="u-grupo"><legend>${titulo}</legend><div class="checks">
    ${vals.map((v) => html`<label class="check chip-check"><input type="checkbox" name="${name}" value="${v}" ${marcado(sel, v) ? html`checked` : ''}> ${v}</label>`)}</div></fieldset>`;
  return html`${grupo('f_yac', 'Yacimientos (sin marcar = los de sus cuadrillas)', yacs, a.yacimientos)}
    <fieldset class="u-grupo"><legend>Sectores (sin marcar = todos los de sus yacimientos)</legend><div class="checks">
      ${[...secs.map((x) => [x.sector, `${x.personas} personas · ${x.sillas} sillas · ${[...x.yacs].join(', ')}`]), ...otrosSec.map((x) => [x, ''])].map(([v, t]) => html`<label class="check chip-check" title="${t}"><input type="checkbox" name="f_sec" value="${v}" ${marcado(a.sectores, v) ? html`checked` : ''}> ${v}</label>`)}</div></fieldset>
    ${grupo('f_cua', 'Cuadrillas (sin marcar = todas las de sus yacimientos y sectores)', cuads, a.cuadrillas)}`;
}
function leerFac(form) {
  const v = (n) => [...form.querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
  return { yacimientos: v('f_yac'), cuadrillas: v('f_cua'), sectores: v('f_sec') };
}
async function loadFacilitadores(el) {
  const box = el.querySelector('#f-list');
  if (!box) return;
  const { data, error } = await sb.from('facilitadores').select('*').order('email');
  if (error) { box.innerHTML = String(mascot('error', { compact: true, size: 90, text: error.message })); return; }
  facilitadores = data;
  box.innerHTML = String(data.length ? html`<ul class="user-list">${data.map((u) => html`<li>
    <span><strong>${u.nombre || u.email}</strong> <small class="muted">${u.email}</small><small class="muted block">${[u.yacimientos.join(', '), (u.sectores || []).join(', '), u.cuadrillas.join(', ')].filter(Boolean).join(' · ')}</small></span>
    <span class="user-actions">
      <button class="btn btn--ghost btn--sm" data-act="fac-editar" data-email="${u.email}">Editar alcance</button>
      <button class="btn btn--ghost btn--sm" data-act="reset" data-rol="facilitador" data-email="${u.email}" data-nombre="${u.nombre || ''}">Nueva contraseña</button>
      <button class="btn btn--danger-ghost btn--sm" data-act="remove-fac" data-email="${u.email}">Quitar acceso</button>
    </span></li>`)}</ul>` : html`<p class="muted small vacio">Todavía no hay facilitadores.</p>`);
}
async function editarFac(el, email) {
  const u = facilitadores.find((x) => x.email === email);
  if (!u) return;
  const campos = await facCampos(u);
  const root = openDrawer(html`<form id="fac-form" class="form-grid">
    <label class="field field--wide"><span>Nombre (como figura en la planilla de novedades)</span><input name="nombre" value="${u.nombre || ''}" autocomplete="off"></label>
    <div class="field--wide">${campos}</div>
    <div class="form-actions field--wide"><span class="spacer"></span><button type="button" class="btn btn--ghost" data-close>Cancelar</button><button class="btn btn--primary" type="submit">Guardar</button></div>
  </form>`, { title: u.nombre || u.email });
  root.querySelector('#fac-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = leerFac(e.target);
    if (!a.yacimientos.length && !a.cuadrillas.length && !a.sectores.length) { toast('Elegí al menos un yacimiento, un sector o una cuadrilla para el facilitador.', 'error'); return; }
    const { error } = await sb.rpc('facilitador_upsert', { p_email: email, p_nombre: e.target.nombre.value.trim() || null, p_password: null, p_yacimientos: a.yacimientos, p_cuadrillas: a.cuadrillas, p_ver_historial: !!u.ver_historial, p_sectores: a.sectores });
    if (error) { toast(error.message, 'error'); return; }
    toast('Alcance actualizado', 'ok'); closeDrawer(); loadFacilitadores(el);
  });
}

const fechaCorta = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');

async function loadUso(el) {
  const box = el.querySelector('#uso-box');
  const { data, error } = await sb.rpc('uso_resumen', { p_dias: 30 });
  if (!box) return;
  if (error) { box.innerHTML = String(mascot('error', { compact: true, size: 90, text: error.message })); return; }
  const r = resumirUso(data || []);
  box.innerHTML = String(html`
    ${mKpis([
      { id: 'uso-consultas', label: 'Consultas fuera de RRHH', valor: r.consultas, icono: 'buscar', sub: r.porDia ? `${String(r.porDia).replace('.', ',')} por día con uso` : 'sin registros todavía' },
      { id: 'uso-activos', label: 'Personas que entraron', valor: r.activos, icono: 'personas', sub: `Visitas: Lectura ${r.porRol.lectura || 0} · Supervisores ${r.porRol.supervisor || 0} · Facilitadores ${r.porRol.facilitador || 0}` },
      { id: 'uso-top', label: 'Pantalla más consultada', valor: r.pantallaTop ? nombrePantalla(r.pantallaTop) : '—', icono: 'cobertura' },
    ])}
    ${r.personas.length ? html`<div class="table-wrap"><table class="tbl">
      <thead><tr><th>Usuario</th><th>Rol</th><th>Visitas</th><th>Días con uso</th><th>Última vez</th><th>Pantalla más vista</th></tr></thead>
      <tbody>${r.personas.map((p) => html`<tr><td>${p.usuario}</td><td>${ROL_USO[p.rol] || p.rol}</td><td>${p.visitas}</td><td>${p.dias}</td><td>${fechaCorta(p.ultima)}</td><td>${nombrePantalla(p.pantalla)}</td></tr>`)}</tbody>
    </table></div>` : html`<p class="vacio">Todavía no hay visitas registradas.</p>`}`);
}
