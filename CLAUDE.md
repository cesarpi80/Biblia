# CLAUDE.md — App de estudios bíblicos y comunidad de iglesias

> Documento de proyecto para Claude Code. Léelo completo antes de escribir código.
> Nombre de la app: **[NOMBRE POR DEFINIR]** (usa `bibleapp` como nombre interno hasta que se defina).
> Dueño: Cesar, Pinol Software. Idioma del código: inglés. Idioma de la interfaz: español e inglés.

---

## 1. Qué estamos construyendo

Una app móvil (Android, iOS, tablets y iPads) más un panel web, con dos partes:

1. **Estudios bíblicos por situación de vida.** El usuario no entra por un libro de la Biblia; entra por lo que está viviendo (ansiedad, duelo, deudas, matrimonio, etc.). Cada tema es una **serie de varios días** ("Día 1 de 5") con dos caminos:
   - **Explorando**: para personas no creyentes. Sin lenguaje de iglesia.
   - **Creciendo**: para creyentes. Más profundo.
2. **Comunidad de cada iglesia.** Cada iglesia registrada tiene su espacio propio: pizarrón de avisos, prédicas de YouTube, peticiones de oración, calendario de eventos y enlace de ofrendas.

Meta de escala: hasta unas 5,000 iglesias. La app es **gratuita y sin ingresos** en esta etapa (condición de la licencia bíblica, ver sección 3).

## 2. Decisiones ya tomadas (no las cambies sin preguntar)

| Tema | Decisión |
|---|---|
| Biblia en español | Reina-Valera 1960 (RVR1960), vía API.Bible |
| Biblia en inglés | King James Version (KJV), vía API.Bible |
| Plan de API.Bible | **Starter (gratis)**: 5,000 llamadas al mes, uso no comercial |
| Lectura libre de la Biblia | **No** en la versión 1. Solo estudios y "libro del mes" |
| Quién crea estudios | Equipo central (catálogo global) y pastores (series solo para su iglesia) |
| Comunidad v1 | Avisos, prédicas de YouTube, peticiones de oración, calendario de eventos, enlace de ofrendas |
| Fuera de v1 | Grupos pequeños, chat, pagos dentro de la app, lectura libre, generación de estudios con IA |
| Móvil | React Native con Expo (TypeScript), un solo código para teléfono y tablet |
| Panel web | Next.js (TypeScript) |
| Backend | Node.js propio (TypeScript) con PostgreSQL |
| Ingresos | Ninguno. Sin anuncios, sin suscripciones, sin funciones de pago |

## 3. Restricciones de licencia bíblica (CRÍTICO)

Todo el diseño del backend gira alrededor de estas reglas de API.Bible. Si una tarea las contradice, detente y avisa.

1. **La clave de la API vive solo en el servidor.** Nunca en la app móvil ni en el panel web.
2. **Los usuarios nunca llaman a API.Bible.** Solo el servidor, mediante un proceso programado (sección 7). La app lee los versículos desde nuestra base de datos.
3. **Tope mensual: 5,000 llamadas.** El servidor lleva su propio contador y se detiene en 4,500 (margen del 10%). Ver `bible_api_calls`.
4. **Caché: máximo 500 versículos consecutivos a la vez.** Los pasajes sueltos de los estudios no son consecutivos entre sí. El libro del mes se guarda en tramos de 500 o menos (sección 8).
5. **Refresco: cada pasaje en caché se renueva al menos cada 30 días.** Lo que ya no se usa se borra.
6. **Reporte de uso (FUMS).** Cada respuesta de la API trae un identificador de uso. Guárdalo con el pasaje y repórtalo cada vez que un usuario lo lee, según la documentación vigente. Diseña esto como una cola que el servidor despacha en lotes.
7. **Aviso de copyright.** Guarda el texto de copyright que devuelve la API y muéstralo en toda pantalla que tenga versículos. Para la RVR1960: *"Reina-Valera © 1960 Sociedades Bíblicas en América Latina; © renovado 1988 Sociedades Bíblicas Unidas. Utilizado con permiso."*
8. **Uso no comercial estricto.** No agregues anuncios, compras, niveles de pago ni funciones "premium".
9. **No copies textos bíblicos de otras fuentes** (archivos de GitHub, otras APIs, tu propio conocimiento). Los únicos textos bíblicos en la base son los que devuelve API.Bible.

10. **Atribución del plan Starter.** Las condiciones exigen "a visible citation and hyperlink to https://api.bible" dentro de la interfaz. Va junto al aviso de copyright.

**Confirmado en docs.api.bible (2026-11-27):** URL base `https://rest.api.bible/v1`, encabezado `api-key`, pasajes en `GET /bibles/{bibleId}/passages/{passageId}` (máx. 200 versículos por llamada), FUMS desde servidor con `GET https://fums.api.bible/f3?t=…&dId=…&sId=…&uId=…` (admite varios `t`). Los IDs de RVR1960 y KJV no están publicados: salen de `GET /bibles` con la clave de la cuenta. La documentación no confirma si el token de FUMS llega como `meta.fumsToken` en las respuestas de pasajes; verificarlo con la primera llamada real.

**Antes de implementar el cliente de la API**, consulta `https://docs.api.bible` para confirmar la URL base, los encabezados, los identificadores de las Biblias (RVR1960 y KJV) y el mecanismo actual de FUMS. No los asumas.

### Pendientes que Cesar debe confirmar con support@api.bible

- Que la regla de caché se cuenta por bloque consecutivo y no como tope total (el diseño guarda cerca de 1,000 versículos dispersos más un bloque de hasta 500).
- Que el enlace de ofrendas hacia la página propia de cada iglesia no convierte la app en uso comercial.
- Cómo reportar FUMS desde un servidor que sirve contenido en caché a una app móvil.

Hasta tener respuesta, el enlace de ofrendas queda detrás de una bandera de configuración (`FEATURE_GIVING_LINK`), apagada por defecto.

## 4. Arquitectura

Monorepo con pnpm workspaces:

```
/apps
  /mobile     Expo (React Native, TypeScript, expo-router)
  /web        Next.js (panel para pastores y super administrador)
  /api        Node.js + Fastify, PostgreSQL, Prisma
/packages
  /shared     Tipos, esquemas zod, constantes, textos i18n
  /ui-tokens  Colores, tipografía y espaciado compartidos
```

- **Base de datos:** una sola PostgreSQL. Multi-inquilino por columna `church_id` en toda tabla de comunidad. Toda consulta de comunidad filtra por `church_id` en una capa central del backend, nunca a mano en cada ruta.
- **Autenticación:** correo y contraseña, token de acceso corto más token de renovación. Contraseñas con argon2.
- **Notificaciones:** Expo Notifications. Guarda los tokens de dispositivo por usuario.
- **Tareas programadas:** `pg-boss` sobre la misma PostgreSQL (sincronización bíblica, videos de YouTube, recordatorios, cola de FUMS).
- **Archivos (logos, imágenes de avisos):** almacenamiento compatible con S3, con URL firmadas.
- **Idiomas:** `i18next` en móvil y web. Textos en `/packages/shared/i18n/{es,en}.json`. Nada de texto fijo en los componentes.
- **Validación:** esquemas zod compartidos entre API, móvil y web.

## 5. Roles

| Rol | Alcance | Puede |
|---|---|---|
| `super_admin` | Global | Aprobar iglesias, crear series globales, ver uso de la API, moderar todo |
| `pastor` | Su iglesia | Administrar su iglesia, crear series propias, publicar avisos y eventos, ver peticiones privadas, nombrar líderes |
| `leader` | Su iglesia | Publicar avisos y eventos, moderar peticiones públicas |
| `member` | Su iglesia | Ver comunidad, enviar peticiones, hacer estudios |
| `visitor` | Sin iglesia | Hacer estudios globales, buscar iglesia, pedir contacto |

Un usuario pertenece a una sola iglesia a la vez en v1. Se une con código o QR.

## 6. Modelo de datos

Usa UUID como llave primaria y `created_at` / `updated_at` en todas las tablas.

**Identidad e iglesias**
- `users`: email, password_hash, display_name, locale (`es`|`en`), track (`exploring`|`growing`), church_id (nullable), role
- `churches`: name, slug, city, country, language_mode (`es`|`en`|`bilingual`), join_code, logo_url, youtube_channel_id, giving_url, contact_email, status (`pending`|`approved`|`suspended`)
- `device_tokens`: user_id, expo_token, platform

**Estudios**
- `topics`: slug, name_es, name_en, icon, sort_order (ansiedad, duelo, deudas...)
- `series`: topic_id, track, scope (`global`|`church`), church_id (nullable), title_es, title_en, summary_es, summary_en, days_count, status (`draft`|`published`), author_id
- `series_days`: series_id, day_number, title_es, title_en, minutes
- `day_blocks`: day_id, sort_order, type, content_es (jsonb), content_en (jsonb)
- `passages`: reference (formato de API.Bible, ej. `MAT.6.25-MAT.6.34`), testament (`OT`|`NT`), verse_count
- `block_passages`: block_id, passage_id
- `user_series_progress`: user_id, series_id, current_day, started_at, completed_at
- `user_day_completions`: user_id, day_id, completed_at
- `user_block_answers`: user_id, block_id, answer (jsonb). **Privado: solo el propio usuario lo lee.**

**Caché bíblico**
- `bible_versions`: code (`RVR1960`|`KJV`), api_bible_id, language, copyright_text
- `passage_cache`: passage_id, bible_version_id, content, fums_token, fetched_at. Llave única (passage_id, bible_version_id).
- `bible_api_calls`: month (`YYYY-MM`), count. Se incrementa en cada llamada real.
- `fums_queue`: fums_token, user_ref, device_id, session_id, viewed_at, sent_at. Se reportan las lecturas de la app y del panel web (decisión de Cesar, 2026-11-27) con `GET https://fums.api.bible/f3`.
- `monthly_book`: month, book_code, segment_number, from_chapter, to_chapter, active_from, active_to

**Comunidad** (todas con `church_id`)
- `announcements`: title, body, image_url, pinned, publish_at, expires_at, author_id
- `sermons`: youtube_video_id, title, thumbnail_url, published_at (se llena solo, sección 9)
- `prayer_requests`: user_id, body, visibility (`church`|`pastor_only`), anonymous, status (`open`|`answered`|`hidden`)
- `prayer_reactions`: request_id, user_id ("estoy orando")
- `events`: title, description, location, starts_at, ends_at, all_day
- `contact_requests`: user_id, church_id, message, status. Para visitantes que piden hablar con alguien.
- `reports`: target_type, target_id, reporter_id, reason, status. Para moderación.

## 7. Estudios bíblicos: estructura y dinámica

### Reglas de contenido

- Cada serie tiene **5 a 7 días**. Cada día dura 8 a 12 minutos.
- Cada día cita **4 a 6 pasajes**, con **al menos uno del Antiguo Testamento y uno del Nuevo**. El editor del panel web valida esta regla antes de publicar.
- Un pasaje es un rango corto (1 a 12 versículos). El editor rechaza rangos de más de 20.
- Cada serie existe en los dos caminos (`exploring` y `growing`) como series separadas del mismo `topic`.
- Las series se escriben en español y en inglés. Si falta un idioma, la serie no se muestra a iglesias de ese idioma.

### Tipos de bloque (`day_blocks.type`)

El día se arma como una secuencia de bloques para que sea dinámico, no un texto largo:

| Tipo | Qué muestra |
|---|---|
| `hook` | Situación de la vida diaria que abre el día (2 a 4 frases) |
| `passage` | Tarjeta con el texto bíblico, la referencia y la versión |
| `insight` | Idea corta con título en negrita |
| `reveal` | Pregunta con respuesta oculta; se toca para descubrirla |
| `choice` | Pregunta de opción múltiple para reflexionar (sin respuesta correcta) |
| `journal` | Pregunta abierta con campo de texto privado |
| `compare` | Dos pasajes lado a lado (AT y NT) con una pregunta de conexión |
| `action` | "Un paso para hoy": acción concreta |
| `prayer` | Oración sugerida (solo camino `growing`) |
| `memory` | Versículo para memorizar, con modo de práctica que oculta palabras |
| `connect` | Botón "¿Quieres hablar con alguien?" (solo camino `exploring`, último día obligatorio) |

Orden recomendado de un día: `hook` → `passage` → `insight` → `reveal` o `choice` → `passage` → `compare` → `journal` → `action` → cierre (`prayer`, `memory` o `connect`).

### Experiencia de serie

- Barra de progreso "Día 3 de 5". Los días se desbloquean uno por día calendario, con opción de adelantar.
- Recordatorio diario por notificación a la hora que elija el usuario.
- Racha de días consecutivos y pantalla de serie completada.
- Al terminar una serie se sugiere la siguiente del mismo tema o un tema relacionado.

### Temas de crisis

Los temas marcados como sensibles (por ejemplo pensamientos de hacerse daño, violencia en el hogar) **no tienen serie de estudio como primera respuesta**. Muestran una pantalla con ayuda humana: contacto del pastor de su iglesia si tiene una, y líneas de ayuda según el país. Deja esto como una tabla `crisis_resources` (country, name, phone, url) editable por el super administrador.

### Contenido inicial

Cesar y un pastor revisor proveen el contenido. Crea el esquema, el editor y **una serie de ejemplo de 5 días sobre ansiedad en ambos caminos** usando solo referencias (los textos llegan por la API). Marca la serie de ejemplo como `draft`.

**Decidido por Cesar el 2026-12-03:** Claude escribe las series iniciales de todos los temas que no son de crisis (duelo, deudas, matrimonio, soledad, trabajo, crianza y perdón), en los dos caminos y los dos idiomas, con el mismo formato que la de ansiedad (`apps/api/prisma/seed-data/<tema>-series.json`). Entran como `draft`; el pastor revisor las aprueba antes de publicarlas. `pnpm --filter @bibleapp/api seed:check` comprueba las reglas de la sección 7.

## 8. Servicio de sincronización bíblica

Proceso programado en `/apps/api/src/bible-sync`.

**Renovación diaria (03:00 UTC).** Decidido por Cesar el 2026-11-27: una sincronización el día 1 de cada mes dejaría huecos de 31 días, y API.Bible exige renovar al menos cada 30.
1. Reúne todas las referencias de `passages` usadas por series publicadas.
2. Calcula las llamadas necesarias hoy: pares pasaje × versión activa (RVR1960 y KJV) que faltan en caché o que cumplen **28 días**, más los capítulos del libro del mes.
3. Si el uso del mes más esas llamadas supera 4,500, **no ejecuta nada** y alerta al super administrador con el desglose.
4. Pide cada pasaje, guarda contenido, token de FUMS y copyright; incrementa `bible_api_calls`.
5. Borra de `passage_cache` lo que ya no pertenece a ninguna serie publicada.

Con renovación cada 28 días, un pasaje puede pedirse dos veces en un mismo mes calendario. La proyección mensual cuenta ese peor caso.

**Sincronización al publicar:** cuando una serie pasa a `published`, pide solo sus pasajes faltantes, respetando el tope.

**Libro del mes:**
- El super administrador elige el libro. El servicio lo divide en tramos de capítulos completos que sumen **500 versículos o menos** cada uno.
- Solo un tramo está en caché a la vez. Al cambiar de tramo, borra el anterior y carga el siguiente.
- Un libro de menos de 500 versículos es un solo tramo para todo el mes.
- La app muestra el plan de lectura por calendario y solo permite abrir los capítulos del tramo vigente.

**Presupuesto de referencia:** 20 series × 5 días × 5 pasajes × 2 versiones = 1,000 llamadas al mes. El panel del super administrador muestra uso actual, proyección y cuántas series más caben.

**Cupo de iglesias (decidido por Cesar el 2026-11-27):** cada iglesia publica como máximo 4 series nuevas por mes calendario, contadas por su primera publicación. Además, ninguna serie se publica si el peor caso mensual de llamadas superaría 4,500.

**Reglas del cliente de API:**
- Reintentos con espera creciente, máximo 3.
- Si la API falla, se sigue sirviendo el caché existente mientras tenga menos de 30 días.
- Si un pasaje tiene más de 30 días y no se pudo refrescar, se deja de servir y la app muestra solo la referencia.
- Pruebas automáticas con la API simulada; ninguna prueba consume llamadas reales.

## 9. Comunidad de la iglesia

- **Avisos:** lista con fijados arriba, imagen opcional, fecha de vencimiento. Notificación al publicar.
- **Prédicas:** el pastor pega la dirección de su canal. El servidor resuelve el `channel_id` y revisa cada 6 horas el feed público de videos del canal de YouTube. Se reproducen con el reproductor incrustado de YouTube; no se descargan videos.
- **Peticiones de oración:** el miembro elige visibilidad (`church` o `pastor_only`) y si es anónima. Botón "Estoy orando". El pastor puede marcar como respondida u ocultar. Las privadas nunca aparecen en listas ni notificaciones generales.
- **Eventos:** calendario mensual y lista. Recordatorio 24 horas y 1 hora antes. Botón para agregar al calendario del teléfono.
- **Ofrendas:** botón que abre en el navegador el `giving_url` de la iglesia. Detrás de `FEATURE_GIVING_LINK`. La app no procesa ni registra pagos.
- **Contacto de visitantes:** un visitante que termina una serie `exploring` puede buscar iglesias por ciudad y enviar una solicitud de contacto. El pastor la ve en su panel.
- **Moderación:** todo contenido de usuarios tiene botón de reportar. Filtro básico de palabras. El pastor resuelve los reportes de su iglesia; el super administrador puede suspender iglesias.

**Decidido por Cesar el 2026-11-30:** el correo sale por SMTP genérico (`SMTP_*`); la cuenta del pastor se crea en el formulario público de registro y pasa a rol `pastor` cuando el super administrador aprueba la iglesia; el canal de YouTube se resuelve con YouTube Data API (`YOUTUBE_API_KEY`, solo en el servidor) y los videos se leen del feed público.

**Decidido por Cesar el 2026-11-30 (fase 4):** los tramos del libro del mes se calculan con una tabla de versículos por capítulo en el código (solo números, sin texto bíblico); `crisis_resources` empieza vacía y la llena el super administrador; las respuestas de diario escritas sin conexión esperan en el almacén seguro del sistema.

**Decidido por Cesar el 2026-11-30 (fase 4b):** el libro del mes se lee en lecturas diarias de capítulos completos (sin partir capítulos); un mes puede tener varios libros seguidos; el tiempo de lectura usa 180 palabras por minuto; el progreso se guarda en el servidor y da insignias; Cesar escribe un resumen de unos 5 minutos al final de cada mes.

**Decidido por Cesar el 2026-12-03 (recordatorio):** el recordatorio diario de lectura empieza encendido a las 08:00 hora local para todas las cuentas, nuevas y existentes; cada persona lo cambia o lo apaga en Perfil. La app pide el permiso de notificaciones una sola vez, al abrirse.

**Decidido por Cesar el 2026-12-03:** la cuenta de API.Bible no tiene la RVR1960; mientras se pide, el español usa la Reina Valera 1909 (`API_BIBLE_ID_RVR1909`), mostrada con su propio nombre. En cuanto `API_BIBLE_ID_RVR1960` tenga valor, el servidor deja de usar la 1909 y borra su caché. La KJV es `de4e12af7f28f599-02`.

**Decidido por Cesar el 2026-11-30 (fase 5):** el piloto corre en un VPS con Docker (`deploy/`); la app usa el nombre provisional "Biblia Pinol" y un icono provisional; durante el piloto no hay servicios externos de reportes de errores, solo los registros del servidor y el botón "Enviar comentarios".

## 10. Panel web

**Pastor y líderes**
- Inicio: miembros activos, series más usadas, peticiones abiertas, solicitudes de contacto.
- Avisos, eventos y peticiones: crear, editar, moderar.
- Prédicas: conectar canal, ocultar videos sueltos.
- Editor de series: constructor de bloques con vista previa en formato de teléfono, validador de reglas (sección 7) y contador de llamadas que la serie consumirá.
- Miembros: lista, roles, código y QR para unirse (imprimible).
- Ajustes: idioma de la iglesia, logo, enlace de ofrendas, datos de contacto.

**Super administrador**
- Aprobación de iglesias nuevas (revisión manual antes de activar).
- Catálogo global: temas, series, traducciones.
- Uso de la API bíblica: llamadas del mes, proyección, bitácora de sincronizaciones, estado de la cola de FUMS.
- Libro del mes y sus tramos.
- Recursos de crisis por país. Reportes y suspensiones.

Registro de una iglesia: formulario público → estado `pending` → aprobación → correo al pastor con acceso.

## 11. App móvil

**Navegación inferior (teléfono):** Hoy · Estudios · Mi iglesia · Perfil.

- **Hoy:** el día pendiente de la serie activa, libro del mes, último aviso y próxima prédica.
- **Estudios:** "¿Qué estás viviendo hoy?" con los temas; mis series en curso y completadas.
- **Mi iglesia:** avisos, prédicas, oración, eventos, ofrendas. Si no tiene iglesia: unirse con código o QR, o buscar una.
- **Perfil:** idioma, camino (Explorando o Creciendo), hora del recordatorio, racha, borrar cuenta.

**Primer uso:** idioma → una pregunta ("¿Cómo describirías tu relación con la fe?") que asigna el camino → opcional: unirse a una iglesia. Se puede usar sin iglesia.

**Tablets y iPads**
- Diseño adaptable con puntos de corte: teléfono (< 600), tablet (600 a 1023), tablet grande (≥ 1024).
- En tablet: navegación lateral en lugar de inferior; listas con panel de detalle a la derecha; texto de estudio con ancho máximo de 680 para que se lea cómodo.
- Soporta orientación vertical y horizontal, y pantalla dividida en iPad.
- Objetivos táctiles de 44 puntos o más. Respeta el tamaño de letra del sistema.

**Sin conexión:** la serie activa y el tramo vigente del libro del mes se guardan en el dispositivo por un máximo de 30 días. Las respuestas de diario se guardan localmente y se sincronizan al volver la conexión.

## 12. Identidad visual

Colores (definidos en `/packages/ui-tokens`):

| Uso | Color |
|---|---|
| Fondo | `#F4F7F6` |
| Superficie (tarjetas) | `#FFFFFF` |
| Texto principal | `#12262B` |
| Texto secundario | `#4F6367` |
| Borde | `#B9C7C6` |
| Explorando | `#1F6F78`, fondo suave `#DDEBEA`, oscuro `#16535A` |
| Creciendo | `#8A4B12`, fondo suave `#F3E4D3`, oscuro `#6B3A0E` |
| Comunidad e iglesia | `#3B4E9A`, fondo suave `#E1E5F5`, oscuro `#2C3B78` |

- Tipografía: **Inter** para la interfaz, **Source Serif 4** para el texto bíblico.
- Tarjetas con radio 16, botones principales de alto 52 y radio 26, espaciado base de 4.
- Iconos de trazo (lucide). Sin emojis en la interfaz.
- Contraste mínimo 4.5:1 en todo texto.
- Modo oscuro: fuera de v1, pero usa siempre los tokens, nunca colores escritos a mano.

## 13. Seguridad y privacidad

- Las respuestas de diario y las peticiones `pastor_only` son datos sensibles: cifrado en reposo y nunca en registros ni analíticas.
- Edad mínima de 13 años declarada en el registro. Sin mensajes privados entre usuarios en v1.
- Borrado de cuenta dentro de la app (requisito de las tiendas), que elimina respuestas y peticiones del usuario.
- Política de privacidad y términos de uso enlazados desde el registro y el perfil.
- Límite de intentos en inicio de sesión y en toda ruta de escritura.
- Analíticas solo agregadas (series iniciadas y completadas, iglesias activas). Sin rastreadores publicitarios.

## 14. Fases de construcción

Trabaja una fase a la vez. No empieces la siguiente sin que Cesar apruebe la anterior.

**Fase 0 — Base**
Monorepo, PostgreSQL con Prisma y migraciones, autenticación, roles, i18n, tokens de diseño, integración continua con pruebas y linter.
*Listo cuando:* un usuario se registra e inicia sesión desde la app y el panel.

**Fase 1 — Motor bíblico**
Cliente de API.Bible, `passage_cache`, contador de llamadas con tope, sincronización mensual, cola de FUMS, panel de uso.
*Listo cuando:* las pruebas demuestran que el tope de 4,500 detiene las llamadas, que ningún bloque en caché supera 500 versículos consecutivos y que los pasajes de más de 30 días no se sirven.

**Fase 2 — Estudios**
Temas, series, días, bloques, progreso, rachas, recordatorios, editor de series en el panel, serie de ejemplo sobre ansiedad.
*Listo cuando:* se completa la serie de ejemplo de 5 días en ambos caminos y en ambos idiomas, en teléfono y tablet.

**Fase 3 — Comunidad**
Registro y aprobación de iglesias, código y QR, avisos, prédicas, peticiones, eventos, contacto de visitantes, moderación, notificaciones.
*Listo cuando:* dos iglesias de prueba funcionan a la vez y las pruebas demuestran que ninguna ve datos de la otra.

**Fase 4 — Libro del mes y pulido**
Tramos del libro del mes, modo sin conexión, accesibilidad, pantallas de tablet, pantalla de crisis.

**Fase 5 — Piloto**
Compilaciones de prueba (TestFlight y prueba interna de Google Play) con 1 a 3 iglesias reales.

## 15. Convenciones de trabajo

- TypeScript estricto en todo. Sin `any`.
- Cada ruta del backend tiene esquema zod de entrada y salida, y prueba de permisos por rol.
- Cada tabla de comunidad tiene prueba de aislamiento entre iglesias.
- Migraciones siempre hacia adelante; nunca edites una migración ya aplicada.
- Secretos solo en variables de entorno. Mantén `.env.example` al día.
- Commits pequeños con mensaje en inglés, en imperativo.
- Si una decisión no está en este documento, **pregunta antes de asumir**, sobre todo en lo relacionado con la sección 3.

## 16. Variables de entorno

```
DATABASE_URL=
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
API_BIBLE_KEY=
API_BIBLE_BASE_URL=
API_BIBLE_ID_RVR1960=
API_BIBLE_ID_RVR1909=
API_BIBLE_ID_KJV=
BIBLE_API_MONTHLY_HARD_LIMIT=4500
S3_ENDPOINT=
S3_BUCKET=
S3_ACCESS_KEY=
S3_SECRET_KEY=
S3_REGION=us-east-1
EXPO_ACCESS_TOKEN=
FEATURE_GIVING_LINK=false
DATA_ENCRYPTION_KEY=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
WEB_URL=
YOUTUBE_API_KEY=
```

## 17. Tareas de Cesar fuera del código

1. Crear la cuenta Starter en API.Bible, elegir RVR1960 y KJV, y aceptar sus acuerdos de licencia.
2. Enviar a support@api.bible las tres preguntas de la sección 3.
3. Escribir a licensing@americanbible.org para pedir condiciones de ministerio a mayor escala.
4. Definir el nombre de la app y la declaración de fe básica para las series globales.
5. Conseguir un pastor revisor para todo el contenido antes de publicarlo.
6. Cuentas de desarrollador de Apple y Google, política de privacidad y términos de uso.
