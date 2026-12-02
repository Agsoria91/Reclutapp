-- Contacto de emergencia (solo RRHH: tablas con RLS is_staff; no entra en candidates_public ni en las funciones del supervisor).
alter table public.candidates
  add column if not exists emergencia_nombre text,
  add column if not exists emergencia_parentesco text,
  add column if not exists emergencia_telefono text,
  add column if not exists emergencia_mail text;
alter table public.nomina
  add column if not exists emergencia_nombre text,
  add column if not exists emergencia_parentesco text,
  add column if not exists emergencia_telefono text,
  add column if not exists emergencia_mail text;

-- Al ingresar, el contacto pasa de la ficha a la nómina (como los talles)
create or replace function public.ensure_hire(p_position uuid, p_default_fecha date)
 returns void language plpgsql set search_path to ''
as $function$
declare
  p public.positions;
  c public.candidates;
  nid uuid;
  v_dni text;
begin
  select * into p from public.positions where id = p_position;
  if p.id is null or p.stage <> 'ingresado' then return; end if;
  if coalesce(p.candidato_nombre, '') = '' and p.candidate_id is null then return; end if;
  if p.candidate_id is not null then
    select * into c from public.candidates where id = p.candidate_id;
  end if;
  v_dni := nullif(regexp_replace(coalesce(c.dni, ''), '\D', '', 'g'), '');
  if c.id is not null then select id into nid from public.nomina where candidate_id = c.id; end if;
  if nid is null and v_dni is not null then select id into nid from public.nomina where dni = v_dni; end if;
  if nid is null then
    select id into nid from public.nomina where position_id = p.id and estado = 'activo'
       and public.norm_txt(nombre) = public.norm_txt(coalesce(c.nombre, p.candidato_nombre)) limit 1;
  end if;
  if nid is null then
    select id into nid from public.nomina
     where public.norm_txt(nombre) = public.norm_txt(coalesce(c.nombre, p.candidato_nombre)) limit 1;
  end if;
  update public.nomina set position_id = null
   where position_id = p.id and estado = 'activo' and id is distinct from nid;
  if nid is null then
    insert into public.nomina (nombre, dni, cuil, fecha_nacimiento, fecha_ingreso, encuadre, categoria, funcion,
      sector, yacimiento, diagrama, jefe, domicilio, localidad, provincia, telefono, mail, pos,
      talle_mameluco, talle_botas, talle_campera, position_id, candidate_id, puesto, puesto_convenio, convenio,
      basico, procedencia, tipo_cobertura, origen,
      emergencia_nombre, emergencia_parentesco, emergencia_telefono, emergencia_mail)
    values (coalesce(c.nombre, p.candidato_nombre), v_dni, c.cuil, c.fecha_nacimiento,
      coalesce(p.fecha_ingreso, c.fecha_ingreso, p_default_fecha), coalesce(p.encuadre, 'PP'), p.categoria,
      p.puesto_convenio, public.canon_sector(p.sector), p.yacimiento, p.diagrama, p.jefe_directo,
      c.domicilio, coalesce(c.localidad, p.localidad), c.provincia, c.telefono, c.mail, p.pos_sap,
      c.talle_mameluco, c.talle_botas, c.talle_campera, p.id, c.id, p.puesto, p.puesto_convenio, p.convenio,
      p.basico, coalesce(p.procedencia, c.procedencia), p.tipo_cobertura, 'app',
      c.emergencia_nombre, c.emergencia_parentesco, c.emergencia_telefono, c.emergencia_mail);
  else
    update public.nomina n set
      position_id = p.id, candidate_id = coalesce(c.id, n.candidate_id),
      yacimiento = p.yacimiento, sector = coalesce(public.canon_sector(p.sector), n.sector),
      puesto = p.puesto, puesto_convenio = coalesce(p.puesto_convenio, n.puesto_convenio),
      convenio = coalesce(p.convenio, n.convenio), categoria = coalesce(p.categoria, n.categoria),
      basico = coalesce(p.basico, n.basico), jefe = coalesce(p.jefe_directo, n.jefe),
      diagrama = coalesce(p.diagrama, n.diagrama), pos = coalesce(p.pos_sap, n.pos),
      procedencia = coalesce(p.procedencia, c.procedencia, n.procedencia), tipo_cobertura = coalesce(p.tipo_cobertura, n.tipo_cobertura),
      fecha_ingreso = coalesce(n.fecha_ingreso, p.fecha_ingreso, c.fecha_ingreso, p_default_fecha),
      dni = coalesce(n.dni, v_dni), cuil = coalesce(n.cuil, c.cuil),
      fecha_nacimiento = coalesce(n.fecha_nacimiento, c.fecha_nacimiento), domicilio = coalesce(n.domicilio, c.domicilio),
      localidad = coalesce(n.localidad, c.localidad), provincia = coalesce(n.provincia, c.provincia),
      telefono = coalesce(n.telefono, c.telefono), mail = coalesce(n.mail, c.mail),
      talle_mameluco = coalesce(n.talle_mameluco, c.talle_mameluco), talle_botas = coalesce(n.talle_botas, c.talle_botas),
      talle_campera = coalesce(n.talle_campera, c.talle_campera),
      emergencia_nombre = coalesce(n.emergencia_nombre, c.emergencia_nombre), emergencia_parentesco = coalesce(n.emergencia_parentesco, c.emergencia_parentesco),
      emergencia_telefono = coalesce(n.emergencia_telefono, c.emergencia_telefono), emergencia_mail = coalesce(n.emergencia_mail, c.emergencia_mail),
      estado = 'activo', fecha_baja = null, motivo_baja = null
    where n.id = nid;
  end if;
end $function$;

-- Si se completa en la ficha después del ingreso, también llega a la nómina (sin pisar lo que ya tenga)
create or replace function public.tg_candidates_propagar()
 returns trigger language plpgsql set search_path to ''
as $function$
begin
  if new.fecha_ingreso is not null and new.fecha_ingreso is distinct from old.fecha_ingreso then
    update public.positions set fecha_ingreso = new.fecha_ingreso
     where candidate_id = new.id and fecha_ingreso is distinct from new.fecha_ingreso;
    update public.nomina set fecha_ingreso = new.fecha_ingreso
     where candidate_id = new.id and origen = 'app' and fecha_ingreso is distinct from new.fecha_ingreso;
  end if;
  update public.nomina n set
    dni = coalesce(n.dni, nullif(regexp_replace(coalesce(new.dni, ''), '\D', '', 'g'), '')), cuil = coalesce(n.cuil, new.cuil),
    fecha_nacimiento = coalesce(n.fecha_nacimiento, new.fecha_nacimiento),
    domicilio = coalesce(n.domicilio, new.domicilio), localidad = coalesce(n.localidad, new.localidad),
    provincia = coalesce(n.provincia, new.provincia), telefono = coalesce(n.telefono, new.telefono),
    mail = coalesce(n.mail, new.mail), talle_mameluco = coalesce(n.talle_mameluco, new.talle_mameluco),
    talle_botas = coalesce(n.talle_botas, new.talle_botas), talle_campera = coalesce(n.talle_campera, new.talle_campera),
    emergencia_nombre = coalesce(n.emergencia_nombre, new.emergencia_nombre), emergencia_parentesco = coalesce(n.emergencia_parentesco, new.emergencia_parentesco),
    emergencia_telefono = coalesce(n.emergencia_telefono, new.emergencia_telefono), emergencia_mail = coalesce(n.emergencia_mail, new.emergencia_mail)
  where n.candidate_id = new.id
    and (n.dni is null and new.dni is not null or n.cuil is null and new.cuil is not null
      or n.fecha_nacimiento is null and new.fecha_nacimiento is not null or n.domicilio is null and new.domicilio is not null
      or n.localidad is null and new.localidad is not null or n.provincia is null and new.provincia is not null
      or n.telefono is null and new.telefono is not null or n.mail is null and new.mail is not null
      or n.talle_mameluco is null and new.talle_mameluco is not null or n.talle_botas is null and new.talle_botas is not null
      or n.talle_campera is null and new.talle_campera is not null
      or n.emergencia_nombre is null and new.emergencia_nombre is not null or n.emergencia_parentesco is null and new.emergencia_parentesco is not null
      or n.emergencia_telefono is null and new.emergencia_telefono is not null or n.emergencia_mail is null and new.emergencia_mail is not null);
  return null;
end $function$;
