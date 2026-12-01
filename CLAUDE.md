# Reclutamiento EFiS · contexto del proyecto

Documento de traspaso para retomar el trabajo en una conversación nueva.
**Mantenerlo actualizado con cada cambio** (sección "Historial de decisiones" y "Pendientes").
No incluir datos personales (nombres, DNI, mails, teléfonos, sueldos) en este archivo ni en el repositorio.

## Qué es

App web interna de Recursos Humanos de EFiS (Energy Field Services, grupo Tecpetrol, Neuquén) para el
plan de cobertura de posiciones: sillas (posiciones) → candidatos → entrevistas → examen médico →
ingreso → legajo/nómina. La usa RRHH a diario y jefaturas/gerencias como lectores.

- Publicada en **GitHub Pages**: https://agsoria91.github.io/Reclutapp/
- Repositorio: `Agsoria91/reclutapp` · rama de trabajo `claude/beautiful-curie-rtk40j`
- Base de datos: **Supabase**, proyecto `hganqfffgmicpmstqytm` (plan gratuito: 500 MB base, 1 GB archivos; hoy ~15 MB)

## Cómo trabajar (flujo de cada cambio)

1. Editar en la rama de trabajo. `npx vite build` y `node --test tests/*.test.js` deben pasar.
2. Si toca diseño: pruebas visuales (ver abajo) antes y después.
3. Cambios de base: archivo nuevo en `supabase/migrations/AAAAMMDDhhmmss_nombre.sql` **y** aplicarlo con la herramienta de migraciones de Supabase. Guardar respaldo en el esquema `respaldo` antes de tocar datos masivamente.
4. Commit → `git fetch origin main && git merge` → push → crear PR a `main` → merge (método "merge"). GitHub Actions publica solo en Pages (`.github/workflows`).
5. Verificar que esté en línea buscando un texto nuevo en los `assets/*.js|css` publicados.
6. Contarle al usuario qué cambió, en español rioplatense (voseo), claro y sin jerga técnica.

## Reglas y criterios del usuario (respetar siempre)

- **Privacidad**: Básico/sueldo, teléfono, mail y DNI nunca viajan al navegador sin sesión de RRHH. Se resuelve en la base: los lectores leen solo `positions_public` / `candidates_public`; las tablas completas tienen RLS `is_staff()`. Sin sesión habilitada no se lee nada (`puede_leer()`). Los entrevistadores no tienen `puede_leer()`: solo acceden por funciones que recortan a su alcance.
- Nada de datos personales en el repositorio (planillas `.csv/.xlsx` están en `.gitignore`). Las capturas y pruebas usan **datos ficticios** (`tests/visual/datos-demo.cjs`).
- **Nada que consuma tokens** ni servicios pagos.
- Lenguaje **profesional**, sin textos de ayuda en pantalla.
- **Consultar antes** de cambios de diseño grandes o de usar fotos.
- Explicar con evidencia; si algo no se pudo verificar, decirlo.

## Estructura del código

- Vite 5 + JavaScript (ES modules), sin framework. Plantillas `html\`\`` con escape automático (`src/lib/html.js`, `raw()` para HTML confiable).
- `src/main.js`: rutas (hash), barra lateral agrupada (Cobertura / Proceso / Dotación / Administración), barra superior (buscar, campanita, Excel, compacto, tema), barra inferior en celular, transiciones.
- `src/lib/store.js`: estado global y carga desde Supabase (qué datos viajan según el rol).
- `src/lib/kpis.js`: cálculos puros (cobertura, días en etapa con plazos, avance del período…). Tienen pruebas en `tests/`.
- Pantallas en `src/views/`: posiciones (Mapa de sillas · Por mes objetivo · Por etapa), mapa (Leaflet satelital, inicio alternativo), candidatos (ficha por pestañas con Evaluación, varias entrevistas por DNI, próximo paso, filtros rápidos), agenda (mes/semana, feriados), entrevistas (Evaluaciones para RRHH · embudo · efectividad), evaluaciones, exámenes, ingresos, legajos, nómina (Resumen · Gráficos · Perfil · Listado, diferencias con SAP, plazos fijos), dashboardpj, importar, revisar (Revisar datos: ya en nómina, duplicados sin DNI, fechas de ingreso, localidades con distinta grafía y unificar, sin DNI avanzados; lógica en `src/lib/revisar.js`), usuarios, reunión (diapositivas 16:9), presentar, historial, login.
- Componentes en `src/components/`: `ui.js` (paneles, avisos con Deshacer, filtros), `avisos.js` (plantillas WhatsApp/mail, incluye turnos por clínica), `paraHoy.js` (franja + campanita), `cumples.js` (cumpleaños y aniversarios), `buscador.js` (Ctrl+K), `tarjetaFlotante.js`, `detalleGrafico.js`, `moderno.js`, `iconos.js`, `examen.js`, `ingreso.js`, `folds.js`.
- Datos fijos en `src/data/`: `yacimientos.js` (códigos y coordenadas), `feriados.js` (2026 oficial, 2027 por ley; agregar días puente 2027 cuando se publiquen), `areas-neuquen.json` (áreas de concesión oficiales).
- Estilos: `src/styles/tokens.css` → `app.css` (base) → `iris.css` (estilo actual: IRIS con paleta EFiS, claro/oscuro/automático). `src/views/reunion.css` para las diapositivas. Colores por yacimiento en `src/lib/coloresYac.js`.

## Base de datos (tablas principales)

`positions` (sillas), `candidates`, `position_candidates` (ternas), `position_history`, `nomina`, `sap_posiciones` (maestro SAP, solo RRHH), `stages` (etapas), `avisos` y `plantillas_aviso`, `vacantes_pj` (+ `_importaciones`), `staff` (RRHH), `lectores`, `entrevistadores`, `evaluaciones`, `tabla_salarial`, `puestos_convenio`, `stage_aliases`. Vistas para lectores: `positions_public`, `candidates_public`.
Triggers relevantes: `tg_candidates_hitos` (las fechas adelantan la etapa salvo que la etapa se elija a mano), `tg_candidates_after` (sincroniza la silla: etapa, nombre, localidad y procedencia salen siempre de la ficha del candidato), `tg_touch` (updated_by), historial de sillas. Función `nombre_de_usuario(uuid)` para "Modificado por" (solo RRHH).

## Pruebas

- Unitarias: `npm test` (`tests/*.test.js`).
- Visuales: `npm run visual:base` (antes) → `npm run visual:nuevo` (después) → `npm run visual:comparar`. 99 pantallas con datos ficticios; ver `tests/visual/README.md`. Al agregar una pantalla, sumarla en `tests/visual/pantallas.cjs`.
- Lección aprendida: al "limpiar" CSS no basta con las capturas (hay elementos transitorios: avisos, estados vacíos, diálogos). Solo quitar reglas que nombran clases inexistentes en el código.

## Historial de decisiones

- Diseño actual: estilo IRIS con paleta EFiS, barra lateral fija agrupada, tira de indicadores, barras graduadas, ficha por pestañas, barra inferior en celular. Inicio en Posiciones.
- Descartado por el usuario: diseño bento, fotos de fondo, animaciones "SCADA/telemetría", mapa dibujado (se mantiene el satelital real), cierre de mes, gráfico de residentes en Neuquén por yacimiento.
- Cumpleaños/aniversarios: fijos según el día (no se pueden ocultar); en Agenda, Nómina y campanita.
- Avisos de turno por clínica: plantillas `turno_synergys` y `turno_cmit` (se ofrecen al guardar un turno; usan `{fecha_turno}` con la hora de `turno_hora`). Cualquier clínica con plantilla `turno_<clínica>` funciona igual.
- "Días en etapa": CV recibido no cuenta; un turno agendado a futuro no es demora. Plazos en `PLAZOS_ETAPA` (kpis.js).
- Cargas masivas desde planilla (ej. 27/11/2026, Well Services LT2E enero): si el candidato ya existe solo se completan campos vacíos (no se pisa nada), los nuevos entran en CV recibido, se sientan en sillas libres sin ocupar relevos; sobrantes van a la terna. Respaldo previo en `respaldo.*_AAAAMMDD`.
- "Próximos ingresos" (pantalla Ingresos y diapositiva de reunión): solo sillas en etapa Próximo ingreso; una fecha de ingreso cargada por adelantado no alcanza.
- Fecha de ingreso: `positions.ingreso_previsto` (planificada) separada de `fecha_ingreso` (confirmada, solo en Próximo ingreso/Ingresado). La importación de sillas manda la fecha a prevista si la silla no está en esas etapas. Los previstos se ven en Agenda ("Ingreso previsto", color suave) y al pasar a Próximo ingreso se ofrece confirmarlos (ficha, silla y botón "Confirmar fecha" en Ingresos).
- 24/12 (Nochebuena) y 31/12 (Fin de año) se marcan como no laborables en la Agenda todos los años (criterio del usuario).
- Formularios: errores técnicos traducidos a castellano en `src/lib/errores.js` (se aplica solo en `toast(..., 'error')` y en las pantallas de error); al cerrar un panel a mano con cambios sin guardar se pregunta antes (`openDrawer`); los obligatorios llevan * y, si faltan, se marcan en rojo con el motivo debajo del campo (validación global en `ui.js`).
- Evaluación de entrevista: tabla `evaluaciones` (una por entrevistador y candidato; autor, rol y nombre los pone el trigger `tg_evaluaciones_autor`). Cuatro habilidades 1 a 5 (actitud y predisposición, conocimiento técnico, experiencia en oil & gas, seguridad y trabajo en equipo), puntaje = promedio de lo calificado en %, niveles Destacado ≥80 / Adecuado ≥60 / A desarrollar; varias evaluaciones = promedio. Observaciones rápidas y comentario. RRHH ve todas (pestaña "Evaluación" de la ficha: la suya editable + las de otros) y en Entrevistas › Evaluaciones (por entrevistar, evaluados, destacados, historial por entrevistador). La columna vieja `candidates.evaluacion` quedó sin uso. Lógica en `src/lib/evaluacion.js`. Ítems por puesto: descartado por ahora.
- Rol **Entrevistador** (supervisores): tabla `entrevistadores` (sectores obligatorios; especialidades `subsectores`, yacimientos y puestos opcionales, vacío = todos), alta en Usuarios. Especialidad del candidato en `candidates.subsector` (Mantenimiento: Mecánico, Eléctrico, Generación, Instrumentación; se completó desde "Posición" el 28/11/2026, respaldo en `respaldo.candidates_subsector_20261128`). Solo entra a "Mis entrevistas" (`src/views/misEntrevistas.js`): pendientes + historial de todos los entrevistados de su alcance (aunque no tengan resultado), vía `mis_entrevistas()` (sin DNI/teléfono/mail/sueldo; CV con política `cvs_entrevistador_select`). Carga su evaluación, categoría sugerida del convenio de petroleros (Ingresante sin experiencia / Ayudante / Medio oficial / Oficial / Especializado) y una **recomendación** (avanzar / no continuar con motivo) que NO cambia la etapa: queda `revision = 'pendiente'` hasta que RRHH la confirma (aplica el cambio) o no (`src/components/auditoria.js`). El trigger `tg_evaluaciones_autor` impide que el entrevistador toque la auditoría. Aviso en la campanita ("resultados de entrevista para revisar"). Entrevistas › **Centro de control** (`src/views/controlEntrevistas.js`): recomendaciones para revisar y desempeño por entrevistador (entrevistados de su alcance, devoluciones, sin devolución, calidad = % de evaluaciones completas, puntaje, días de devolución, confirmadas/no confirmadas); cada fila se despliega con sus candidatos (etapa, fecha de entrevista, puntaje, semáforo y revisión, nivel sugerido, días de devolución). "Mis entrevistas" muestra motivos y fecha de baja (filtro por motivo) y permite "Descargar reporte" en Excel (candidatos, embudo, motivos; sin datos personales). Resumen (gráficos: embudo del proceso, motivos de baja, entrevistas por mes, torta de dónde están hoy, torta de resultados, promedio por habilidad y recomendaciones), Listado (filtros por etapa, mes de entrevista, yacimiento y especialidad; % de avance del candidato con `avanceProceso()`) y Agenda del mes (fechas de entrevista que carga RRHH), más puntaje promedio. Candidatos sin sector/especialidad: solo RRHH. Alcance en `en_mi_alcance()` y `enAlcance()` (lib). **Sillas puntuales** (`entrevistadores.sillas`, 01/12/2026): si un entrevistador tiene sillas asignadas, ve solo a los candidatos de esas sillas (titular, terna e historial) y se ignora el alcance por sector; se eligen en Usuarios › "Limitar a sillas puntuales". El historial no cuenta asignaciones que se deshicieron el mismo día (correcciones de carga). Sección "Mis sillas" del entrevistador (barra lateral, debajo de Mis entrevistas; `src/views/misSillas.js`, filtros por etapa y área·sector, mes objetivo como desplegable con casillas y botones Todos / Ninguno, botón "Mostrar solo pendientes" que oculta las cubiertas, indicadores Cubiertas / En proceso / Vacantes / Vencidas que filtran). "Mi agenda" es ítem propio de la barra lateral del entrevistador (debajo de Mis sillas; `src/views/miAgenda.js` → `renderAgenda` de misEntrevistas.js), ya no es pestaña de Mis entrevistas: `mis_sillas()` (sus sillas puntuales o, si no tiene, las de su sector/yacimiento; con especialidad por palabra clave en el puesto), agrupadas por yacimiento y sector con cobertura; solo datos generales (sin básico ni POS).
- **Campanita y cumpleaños del supervisor** (01/12/2026): `mis_cumples()` devuelve solo día y mes (`MM-DD`, sin año) del personal ingresado o por ingresar en sus sillas (de nómina activa o de la ficha). Mi agenda los muestra en el calendario y en el detalle del día (color `ag--cumple`). La campanita del supervisor (`src/lib/avisosSupervisor.js`, con pruebas) avisa: entrevistas nuevas asignadas, entrevistas hoy y mañana, en espera vencidas, recomendaciones que RRHH revisó, ingresos de la semana en sus sillas y cumpleaños de hoy y mañana. "Nuevas" y "revisadas" se dan por vistas al abrir la campanita (localStorage por usuario, `reclutapp.sup.vistos.<uid>`). Cada aviso lleva a Mis entrevistas (vista correspondiente), Mi agenda o Mis sillas.
- Semáforo de la entrevista (supervisor): verde Avanza / amarillo En espera / rojo No continúa (`evaluaciones.decision` = aprobado / espera / rechazado). Verde y rojo van a RRHH para confirmar; "en espera" no (queda del supervisor) y al abrir la app se le avisa cuántos tiene en espera (una vez por sesión). El supervisor ve las entrevistas de RRHH del candidato (`mis_entrevistas().rrhh`, sin la remuneración). La entrevista de RRHH tiene **Remuneración bruta pretendida** (`remuneracion_pretendida`, solo RRHH: el trigger la borra si la manda un entrevistador y nunca viaja al supervisor). **Referir**: el supervisor elige sector (lista de `sectores_disponibles()`) y especialidad (si el sector es Mantenimiento); queda `referido_estado = 'pendiente'`, aviso en la campanita y sección "Referidos a otro sector" en el Centro de control, donde RRHH crea la nueva entrevista (`nuevaEntrevista(c, pre)`, exportada de candidatos) o la descarta.
- "En espera" vence a los 15 días (`ESPERA_DIAS`, desde `evaluaciones.decision_fecha`, la pone un trigger): aviso al supervisor al abrir la app, ítem en la campanita de RRHH y sección en el Centro de control. **Comparador** (`src/components/comparador.js`, solo RRHH): 2 a 4 candidatos lado a lado; se abre desde Entrevistas › Evaluaciones (tildar y "Comparar") o desde la terna de la silla ("Comparar terna"). **Tabla salarial del convenio 644/12** (reemplazó a las bandas manuales, 30/11/2026): `tabla_salarial` (vigencia/paritaria, título, categoría, diagrama → bruto; solo RRHH; los montos NO van al repositorio) y `puestos_convenio` (310 puestos → categoría y título, de la planilla "Referencia Categorías"). Título II = letras (Mantenimiento y Producción), Título III = números romanos (Servicios Especiales); la "I" sola se toma como letra salvo que el puesto o el convenio digan III. Diagramas: 1x1 = 7x7, 2x1 = 10x5, 5x2 = Lun a Vie 8 h; 12 o 24 h según el turno de la silla (`diagramaDe`). La entrevista de RRHH elige puesto de convenio y diagrama (por defecto los de la silla) y la pretensión se marca por encima / por debajo / dentro con tolerancia ±10 % (`src/lib/salarial.js`, `src/components/salario.js`). Pestaña propia Entrevistas › **Tabla salarial** (`src/views/tablaSalarial.js`): solo muestra valores cargados (sin celdas vacías), selector de vigencia, buscador que resalta y lleva a la fila (categoría exacta o puesto de convenio), "Agregar valor" (agrega o actualiza una celda) y "Nueva vigencia" (copia la elegida con un % de aumento opcional). El supervisor marca "Nivel sugerido" (Ingresante…Especializado); la categoría real la define RRHH.
- Legajos: los indicadores "Sin DNI" y "Sin fecha de ingreso" filtran la lista para completarlos.
- Pantalla de ingreso sin leyenda de dominios; si alguien usa un correo no corporativo se muestra un aviso (`avisoDialog` en `ui.js`).
- POS SAP: el maestro SAP manda; si quien figura en SAP está de baja en nómina, la POS se considera libre.

## Pendientes

- Plantillas de turno para **Santa Cruz** y **Dients** (esperar texto y dirección del usuario).
- Qué significa **"G"** en el campo sexo de la nómina (hoy se muestra como "Otro" en Perfil).
- Días puente (no laborables turísticos) de **2027** en `src/data/feriados.js` cuando se publiquen.
- Ideas en evaluación del usuario (en armado del área): habilitaciones de campo con vencimientos, diagramas y relevos, solicitud de personal por jefaturas, seguimiento de primeros 90 días, entrevista de salida.
