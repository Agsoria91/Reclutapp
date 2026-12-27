---
name: senales-escritura-ia
description: >-
  Señales de que un texto fue escrito por IA, para detectarlas y evitarlas al
  redactar o revisar textos en castellano (rioplatense). Usala cuando escribas o
  revises texto que leen personas —pantallas de la app, mensajes de WhatsApp/mail,
  propuestas, diapositivas, reportes o un mensaje al usuario— y quieras que suene
  natural y no genérico/"a IA". Lista adaptada del ensayo de Wikipedia
  "Signs of AI writing" (WikiProject AI Cleanup).
---

# Señales de escritura con IA

Catálogo de patrones que delatan texto generado por IA. Dos usos:

1. **Al redactar**: evitá estos patrones para que el texto suene humano, profesional y propio (criterio del proyecto: "diseño moderno y propio, nada genérico"; lenguaje profesional, sin relleno).
2. **Al revisar**: pasá el texto por esta lista y marcá lo que caiga en cada patrón.

Fuente: <https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing>. Son indicios, no pruebas: ningún patrón por sí solo confirma IA, y un texto humano puede tener alguno. Pesan en conjunto.

> Nota de uso en este proyecto: no hay detectores de IA confiables; esta lista es para **mejorar la redacción**, no para acusar a nadie. Los textos de la app son en castellano rioplatense (voseo), profesionales y sin textos de ayuda en pantalla.

---

## 1. Contenido

- **Énfasis indebido en importancia, legado y tendencias generales**: inflar la trascendencia del tema.
  - *Afirmar que algo "influyó en los debates" sobre temas relacionados.*
- **Énfasis indebido en notabilidad, atribución y cobertura mediática.**
  - *Apoyarse en fuentes primarias o terciarias para probar relevancia.*
  - *Énfasis indebido en la presencia online* (ej.: "mantiene una presencia activa en redes").
- **Análisis superficiales**: descripción sin sustancia que parece análisis.
- **Expresión vaga de conexión o asociación** ("está vinculado a", "se asocia con") sin decir cómo.
- **Atribuciones vagas y sobregeneralización de opiniones** ("los expertos coinciden", "muchos sostienen").
- **Conclusiones tipo esquema sobre desafíos y perspectivas futuras** (cierre genérico "de cara al futuro…").
- **Secciones/encabezados con formato "X e Y"** (clásico: "Premios y reconocimientos").

## 2. Lenguaje y gramática

- **Alta densidad de "vocabulario IA"**: palabras y muletillas recurrentes. En inglés: *delve, tapestry, testament, stands as, crucial, pivotal, underscores, moreover, notably*. En castellano, sus equivalentes forzados: *cabe destacar, en resumen, es importante señalar, un claro testimonio de, desempeña un papel crucial, en el vertiginoso mundo de, no solo… sino también*.
- **Evitar la cópula "es/son"**: reemplazar "es" por verbos recargados en vez de afirmar derecho.
- **Paralelismos negativos:**
  - *"No solo X, sino también Y."*
  - *"No es X, es Y."*
  - *"Y, más que X."* / *"Y en lugar de X."*
- **Tratar títulos de listas o títulos amplios como nombres propios** en la primera oración.
- **Regla de tres**: enumerar todo en tríadas de forma sistemática ("rápido, simple y confiable").

## 3. Comunicación dirigida al usuario (se cuela en el texto final)

- **Comunicación colaborativa**: el texto le habla al usuario ("¡Claro!", "Avisame si querés que…", "Espero que esto te sirva").
- **Descargos/hedging sobre fuentes y uso recomendado** ("según la información disponible", "no se encontró información pública sobre…").
- **Plantillas y texto de relleno (placeholders):**
  - *Fechas placeholder* (ej.: `2026-xx-xx`, "[fecha]").
  - *URLs placeholder* ("[enlace]", `example.com`).
- **Instrucciones de edición en comentarios HTML** (`<!-- verificar este dato -->`, "reemplazar placeholder antes de publicar").

## 4. Citas y referencias

- **Enlaces rotos** (sitios inexistentes o 404) en varias citas.
- **Citas completas con enlaces incompletos**: linkean a la home del sitio, no al artículo citado.
- **DOI e ISBN inválidos.**
- **DOIs que llevan a artículos no relacionados.**
- **Citas de libros sin número de página ni URL.**
- **Uso incorrecto o poco convencional de referencias.**
- **Rastro `utm_source=`** copiado del chatbot (ej.: `utm_source=chatgpt.com`); enlaces que en realidad son búsquedas.
- **Referencias declaradas pero nunca usadas** en el cuerpo.

## 5. Resúmenes de edición y mensajes de cambio

(Aplica a *commit messages*, descripciones de PR y notas de cambio.)

- **Garantía enlatada de cumplir normas/políticas** ("este cambio respeta las buenas prácticas y mantiene la consistencia").
- **Mención de lo que se "preservó", "retuvo" o "evitó"**: detallar lo que NO se tocó, algo que un humano no suele aclarar.
- **Sobreénfasis en la presencia/fiabilidad de las citas o fuentes.**
- **Sobreénfasis en nombres de parámetros/plantillas y peculiaridades del marcado** (itemizar cada corchete y signo igual).
- **Referencia explícita a una revisión previa** ("para atender el feedback del revisor").

## 6. Misceláneos

- **Cambio brusco de estilo** dentro de un mismo texto o respecto de otros del mismo autor (de golpe gramática impecable).
- **"Declaraciones de envío"** que explican por qué el tema es importante, dirigidas a un revisor.
- **Plantillas o avisos pre-colocados** que el texto se pone a sí mismo.
- **Textos "enlatados"** que parecen rellenar un molde.
- **Sesgos de contenido** propios del modelo.

## 7. Señales de escritura humana (contraindicadores)

Si aparecen, bajan la sospecha de IA:

- **Antigüedad**: texto anterior a fines de 2022 (lanzamiento de ChatGPT).
- **Capacidad de explicar las propias decisiones** de redacción o un error.
- **Sintaxis humana**: variaciones, errores y giros naturales.

## 8. Indicadores históricos (modelos viejos; hoy menos frecuentes)

- **Lenguaje promocional/publicitario** (2023–2025).
- **Declaraciones sobre el límite de conocimiento** ("mi conocimiento llega hasta…").
- **Resúmenes de sección** repetitivos.
- **Rechazo del prompt** ("como modelo de lenguaje, no puedo…").
- **Abuso de rayas (—, em dash)** (2022 – septiembre 2026).
- **Cortes abruptos** del texto (se cortaba al agotar tokens).
- **Parámetros de fecha de acceso desactualizados** en citas.
- **Variación elegante forzada**: evitar repetir una palabra con sinónimos rebuscados.

---

## Checklist rápida al revisar un texto

1. ¿Abre o cierra con frases grandilocuentes vacías ("en el vertiginoso mundo de…", "de cara al futuro…")?
2. ¿Tiene muletillas de "vocabulario IA" o paralelismos "no solo… sino también"?
3. ¿Enumera todo de a tres?
4. ¿Hay hedging ("según la información disponible") o descargos de fuente?
5. ¿Quedó algún placeholder, comentario de edición o `utm_source=`?
6. ¿Le habla al usuario cuando no corresponde ("¡Espero que te sirva!")?
7. ¿Suena a molde genérico en vez de a la voz del proyecto (profesional, rioplatense, concreto)?

Si algo cae en la lista: reescribir corto, directo y concreto, con datos y sin relleno.
