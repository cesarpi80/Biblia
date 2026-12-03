# Plan de trabajo — bibleapp

> Plan derivado de `CLAUDE.md`. Se trabaja una fase a la vez; cada fase termina con su criterio de "listo" demostrado y la aprobación de Cesar.

## Forma de trabajo

- Una fase a la vez. Al cerrar cada fase se muestra cómo verificar el criterio de "listo" y se espera aprobación.
- Commits pequeños en inglés e imperativo. Migraciones solo hacia adelante. TypeScript estricto, sin `any`.
- Toda decisión no cubierta por `CLAUDE.md` (sobre todo en la sección 3, licencia bíblica) se pregunta antes de asumirla.

## Fase 0 — Base

| #   | Paso                   | Entregable                                                                                                                                                                                                                                                                                              |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1 | Repositorio y monorepo | `git init`, pnpm workspaces, `tsconfig` base estricto, ESLint (`no-explicit-any` como error) y Prettier, `.gitignore`, `.nvmrc` (Node 22)                                                                                                                                                               |
| 0.2 | Infraestructura local  | `docker-compose.yml` con PostgreSQL 16; `.env.example` con todas las variables de la sección 16                                                                                                                                                                                                         |
| 0.3 | `packages/ui-tokens`   | Colores, tipografía (Inter / Source Serif 4), radios, espaciado base 4, puntos de corte 600 / 1024                                                                                                                                                                                                      |
| 0.4 | `packages/shared`      | Esquemas zod de autenticación, enums (roles, idioma, camino), `i18n/es.json` y `i18n/en.json`                                                                                                                                                                                                           |
| 0.5 | `apps/api`             | Fastify + Prisma; migración inicial (`users`, `churches`, `device_tokens`, `refresh_tokens`); rutas `register`, `login`, `refresh`, `logout`, `me`; argon2; JWT de acceso corto y token de renovación con rotación; límite de intentos; control de roles; pruebas con Vitest sobre PostgreSQL de prueba |
| 0.6 | `apps/web`             | Next.js (App Router) con i18next; registro e inicio de sesión; tokens en cookies `httpOnly`                                                                                                                                                                                                             |
| 0.7 | `apps/mobile`          | Expo + expo-router + i18next; registro e inicio de sesión; renovación en `expo-secure-store`; navegación adaptable (inferior en teléfono, lateral en tablet)                                                                                                                                            |
| 0.8 | Integración continua   | GitHub Actions: lint, revisión de tipos y pruebas con PostgreSQL como servicio                                                                                                                                                                                                                          |

**Listo cuando:** un usuario se registra en la app y entra en el panel (o al revés), y la CI está en verde.

## Fase 1 — Motor bíblico

- Confirmar en `docs.api.bible` la URL base, encabezados, IDs de RVR1960 y KJV, y el mecanismo actual de FUMS.
- Cliente de API con reintentos (máx. 3, espera creciente), `passage_cache`, contador `bible_api_calls` con tope en 4,500.
- Renovación diaria a los 28 días y sincronización al publicar (pg-boss), cola de FUMS, panel de uso para el super administrador.
- Pruebas solo con API simulada.

**Estado (2026-11-27):** construida y probada con la API simulada. Falta la clave de API.Bible para confirmar los IDs de RVR1960 y KJV (`pnpm --filter @bibleapp/api bible:list-bibles`) y verificar con la primera llamada real que el token de FUMS llega como `meta.fumsToken` y el formato de `content-type=json`.

**Listo cuando:** las pruebas demuestran que el tope detiene las llamadas, que ningún bloque en caché supera 500 versículos consecutivos y que los pasajes de más de 30 días no se sirven.

## Fase 2 — Estudios

- Temas, series, días y los 11 tipos de bloque; progreso, rachas y recordatorios.
- Editor de series en el panel con vista previa de teléfono, validador de reglas y contador de llamadas.
- Serie de ejemplo sobre ansiedad: 5 días, ambos caminos, solo referencias, en `draft`.

**Listo cuando:** se completa la serie de ejemplo en ambos caminos e idiomas, en teléfono y tablet.

**Estado (2026-11-27):** API, editor del panel y pantallas móviles construidos. Las pruebas completan la serie de ejemplo en ambos caminos e idiomas, y la app empaqueta para Android e iOS. Falta recorrerla en un teléfono y una tablet reales (Expo Go). Sin la clave de API.Bible, los pasajes muestran solo la referencia.

## Fase 3 — Comunidad

- Capa central de filtrado por `church_id` antes que cualquier tabla de comunidad.
- Registro y aprobación de iglesias, código y QR, avisos, prédicas de YouTube, peticiones, eventos, contacto de visitantes, moderación, notificaciones.
- Prueba de aislamiento entre iglesias en cada tabla.

**Listo cuando:** dos iglesias de prueba funcionan a la vez y las pruebas demuestran que ninguna ve datos de la otra.

**Estado (2026-11-30):** API, panel web y pantallas móviles construidos. Toda consulta de comunidad pasa por un cliente que inyecta `church_id` (`apps/api/src/community/scope.ts`); las pruebas recorren cada tabla con dos iglesias y confirman que ninguna ve ni cambia datos de la otra. Se probó en vivo el flujo de registro, aprobación, avisos, eventos, peticiones, contacto y todas las páginas del panel. Falta probar en teléfono real: notificaciones push (necesitan un `projectId` de EAS), el reproductor de YouTube incrustado y el diálogo del calendario. La carga de imágenes necesita un almacenamiento S3 con CORS que permita `PUT` desde el panel.

## Fase 4 — Libro del mes y pulido

- Tramos de 500 versículos o menos, modo sin conexión (30 días), accesibilidad, pantallas de tablet, pantalla de crisis (`crisis_resources`).

**Estado (2026-11-30):** construida.

- **Libro del mes:** el super administrador elige un libro por mes en el panel. El servidor lo divide en tramos de capítulos completos de 500 versículos o menos, con la menor cantidad de tramos y lo más parejos posible, y les reparte los días del mes según sus versículos. La sincronización diaria guarda solo el tramo vigente y borra el anterior antes de cargar el siguiente. Los bloques consecutivos se miden con la tabla de versículos por capítulo, así que un estudio pegado al tramo tampoco pasa de 500. El libro cuenta en el presupuesto mensual de llamadas y en el tope al publicar series.
- **Sin conexión:** la serie activa y el tramo vigente, con sus pasajes, se guardan en el dispositivo. Cada pasaje vence 30 días después de que el servidor lo obtuvo de API.Bible. Las respuestas de diario escritas sin conexión esperan en el almacén seguro del sistema y se envían al volver la conexión. Las lecturas hechas sin conexión se reportan a FUMS después. Al cerrar sesión o borrar la cuenta se borra todo lo guardado.
- **Crisis:** los temas sensibles muestran primero el aviso de emergencias, luego la iglesia del usuario y las líneas de ayuda de su país (el de su iglesia o el del teléfono). El super administrador captura las líneas en el panel; la tabla empieza vacía.
- **Borrado de cuenta:** desde el perfil, con contraseña. El último pastor de una iglesia no puede borrarse sin nombrar a otro, y una solicitud de iglesia pendiente se retira.
- **Tablet:** Estudios y Mi iglesia muestran la lista a la izquierda y el detalle a la derecha.
- **Accesibilidad:** los títulos se anuncian como encabezados, los botones conservan su nombre mientras cargan, los objetivos táctiles miden 44 puntos o más y las referencias se leen como "Mateo 6:25-34".

Falta probar en teléfono y tablet reales: el modo sin conexión (modo avión), la pantalla dividida en iPad y los lectores de pantalla (VoiceOver y TalkBack).

## Fase 4b — Lecturas guiadas del libro del mes

Pedida por Cesar el 2026-11-30 para que la gente lea guiada día a día.

- **Lecturas por día:** el mes se reparte en lecturas diarias de capítulos completos (nunca se parte un capítulo), lo más parejas posible en versículos. Un mes puede tener varios libros seguidos (por ejemplo 1, 2 y 3 Juan y Judas). Si hay menos capítulos que días, los días sobrantes quedan para ponerse al día.
- **Tramos:** se forman agrupando días seguidos que sumen 500 versículos o menos, así que el cambio de tramo siempre cae entre dos días. La caché sigue guardando capítulos completos.
- **Tiempo de lectura:** 180 palabras por minuto. Antes de tener el texto se estiman 25 palabras por versículo; cuando el servidor ya tiene el texto en caché, cuenta sus palabras reales (guarda solo el número). Se muestra por día, por libro y por mes. El panel rechaza un mes de más de 15 minutos diarios en promedio.
- **Progreso:** "Leí la lectura de hoy" se guarda en el servidor, con barra de progreso del mes y racha de días. Solo se pueden leer y marcar los días del tramo vigente, hasta hoy (límite de la licencia).
- **Premios:** insignias digitales por completar el mes, terminar un libro y rachas de 7 y 30 días. Sin valor comercial.
- **Resumen del mes:** lo escribe Cesar en el panel, en español e inglés, con bloques del editor de estudios (idea, pregunta para descubrir, pasaje, versículo para memorizar, paso para hoy, oración). Unos 5 minutos de lectura y hasta 5 pasajes clave de los libros del mes, que cuentan en el presupuesto de llamadas. Se abre el último día de lectura del mes o antes si la persona terminó todas sus lecturas.

**Listo cuando:** las pruebas demuestran que ningún día parte un capítulo, que cada capítulo de los libros del mes se lee exactamente una vez, que ningún tramo pasa de 500 versículos y que las insignias se otorgan una sola vez.

**Estado (2026-11-30):** construida. Las pruebas recorren los 66 libros y confirman que cada capítulo se lee una sola vez y en orden, sin partir ninguno, y que ningún tramo pasa de 500 versículos. Las insignias se otorgan una sola vez aunque se desmarque y se vuelva a marcar. Se probó en vivo: plan de cuatro libros cortos, rechazo de un mes demasiado largo, marcar lecturas, insignias, resumen publicado y las páginas del panel.

- Cambiar los libros de un mes borra el progreso de ese mes (los números de día cambian) y regresa a borrador un resumen cuyos pasajes ya no son de esos libros. Volver a guardar los mismos libros no borra nada.
- Los planes que existían antes de esta fase se borraron con la migración; hay que elegir los libros de nuevo.
- Los tiempos usan el conteo real de palabras de cada versión en cuanto el servidor descarga el capítulo; solo se guarda el número.
- Marcar una lectura necesita conexión; leer sin conexión sí funciona.

## Fase 5 — Piloto

- Compilaciones EAS para TestFlight y prueba interna de Google Play con 1 a 3 iglesias reales.

**Estado (2026-11-30):** preparada en el código; falta lo que depende de las cuentas de Cesar (VPS, dominio, Apple, Google, Expo, API.Bible). Guía completa en [`docs/piloto.md`](docs/piloto.md).

- **Servidor:** `deploy/docker-compose.yml` con PostgreSQL, migraciones automáticas, API, worker, panel, Caddy con HTTPS y un respaldo diario (14 días). Se probó completo en local: migraciones, temas iniciales, API y panel detrás de Caddy, el respaldo y el límite de intentos con IPs falsificadas.
- **Límite por persona:** el API confía en un solo proxy (`TRUST_PROXY=1`) y el panel le reenvía la IP de quien lo usa, así que los límites de intentos cuentan a cada persona y no al panel entero.
- **App:** `app.config.ts` y `eas.json` (perfiles `production` y `preview`). La compilación falla si la dirección del servidor no es `https://`. Icono, pantalla de inicio e icono de notificaciones provisionales.
- **Avisos legales y comentarios:** `PRIVACY_URL`, `TERMS_URL` y `FEEDBACK_EMAIL` se leen de `GET /app-info`. Se enlazan en el registro (app y panel) y en el perfil. "Enviar comentarios" abre el correo con la versión de la app y el sistema del teléfono, sin datos de la cuenta.
- **Super administrador:** `admin:promote` (o `node dist/promote-admin.js` en el servidor) promueve una cuenta ya registrada sin pasar contraseñas por la terminal.
- **CI:** valida la configuración de Expo y compila las dos imágenes Docker en cada push.

## Decisiones tomadas al arrancar (fuera de `CLAUDE.md`)

| Tema                    | Decisión                                                                                                                                                                                                                   | Estado               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| PostgreSQL local        | Docker (`docker-compose.yml`), puerto 5436                                                                                                                                                                                 | Asumida por defecto  |
| Sesiones                | Tabla `refresh_tokens` para rotación y revocación                                                                                                                                                                          | Asumida por defecto  |
| CI                      | GitHub Actions en `cesarpi80/Biblia`                                                                                                                                                                                       | Confirmada           |
| Pruebas                 | Vitest                                                                                                                                                                                                                     | Asumida por defecto  |
| Refresco del caché      | Proceso diario que renueva a los 28 días (no el día 1 de cada mes)                                                                                                                                                         | Confirmada por Cesar |
| FUMS                    | Se reportan las lecturas de la app y del panel, con `device_id` y `session_id`                                                                                                                                             | Confirmada por Cesar |
| Pasajes requeridos      | Los citados por series publicadas                                                                                                                                                                                          | Fase 2               |
| Cupo de iglesias        | 4 series nuevas por iglesia al mes calendario (UTC), contadas por su primera publicación; volver a publicar no cuenta otra vez                                                                                             | Confirmada por Cesar |
| Tope al publicar        | No se publica si el peor caso mensual (pares pasaje-versión × 2) supera 4,500                                                                                                                                              | Asumida por defecto  |
| Pasajes de un estudio   | Un solo capítulo por pasaje; los rangos entre capítulos se rechazan                                                                                                                                                        | Asumida por defecto  |
| Recordatorios           | Notificación local diaria en el dispositivo (sin token de push en la Fase 2)                                                                                                                                               | Asumida por defecto  |
| Correo                  | SMTP genérico con nodemailer; sin `SMTP_HOST` el correo se escribe en el registro del servidor                                                                                                                             | Confirmada por Cesar |
| Cuenta del pastor       | Se crea en el formulario público; queda como visitante y pasa a `pastor` al aprobarse la iglesia                                                                                                                           | Confirmada por Cesar |
| Prédicas                | YouTube Data API (`YOUTUBE_API_KEY`) solo para resolver el canal; los videos salen del feed público cada 6 horas                                                                                                           | Confirmada por Cesar |
| Peticiones de oración   | Texto cifrado en reposo; las `pastor_only` solo las ven el pastor y el autor; el aviso al pastor no incluye el texto                                                                                                       | Asumida por defecto  |
| Moderación              | Líderes moderan peticiones compartidas; el pastor resuelve reportes; el autor puede marcar la suya como respondida                                                                                                         | Asumida por defecto  |
| Unirse con QR           | El QR contiene `bibleapp://join/CÓDIGO`; se escanea con la cámara del teléfono (sin lector dentro de la app)                                                                                                               | Asumida por defecto  |
| Calendario              | "Agregar a mi calendario" abre el diálogo del sistema; no pide permiso de leer el calendario                                                                                                                               | Asumida por defecto  |
| Vista previa del editor | Muestra solo referencias; el texto bíblico aparece únicamente en la app                                                                                                                                                    | Asumida por defecto  |
| Respuestas de diario    | Cifradas en reposo con AES-256-GCM (`DATA_ENCRYPTION_KEY`)                                                                                                                                                                 | Asumida por defecto  |
| Conteo de versículos    | Tabla de versículos por capítulo en el código (solo números, versificación KJV) para armar los tramos sin gastar llamadas                                                                                                  | Confirmada por Cesar |
| Líneas de crisis        | La tabla `crisis_resources` empieza vacía; las captura el super administrador después de verificarlas                                                                                                                      | Confirmada por Cesar |
| Diario sin conexión     | Las respuestas pendientes van al almacén seguro del sistema (Keychain / Keystore) y se borran al enviarse                                                                                                                  | Confirmada por Cesar |
| Fechas de los tramos    | Los tramos cambian por día UTC; la sincronización de las 03:00 UTC carga el nuevo tramo                                                                                                                                    | Asumida por defecto  |
| Lecturas diarias        | Capítulos completos por día; varios libros por mes; 180 palabras por minuto                                                                                                                                                | Confirmada por Cesar |
| Progreso y premios      | Progreso de lectura en el servidor; insignias digitales (mes completo, libro terminado, rachas de 7 y 30 días)                                                                                                             | Confirmada por Cesar |
| Resumen                 | Uno por mes, escrito por Cesar con el editor de bloques; sin bloques que guarden respuestas                                                                                                                                | Asumida por defecto  |
| Libro del mes actual    | Cambiar o quitar el libro del mes en curso lanza una sincronización manual en vez de esperar a las 03:00 UTC                                                                                                               | Asumida por defecto  |
| Servidor del piloto     | Un VPS con Docker Compose y Caddy; las imágenes se compilan en el propio VPS                                                                                                                                               | Confirmada por Cesar |
| Nombre provisional      | "Biblia Pinol" en la app, las tiendas y el panel hasta definir el nombre final                                                                                                                                             | Confirmada por Cesar |
| Errores en el piloto    | Solo los registros del servidor y "Enviar comentarios"; sin servicios externos de reportes                                                                                                                                 | Confirmada por Cesar |
| Icono                   | Provisional: libro abierto de trazo en blanco sobre el color de Explorando                                                                                                                                                 | Confirmada por Cesar |
| Español sin RVR1960     | La cuenta de API.Bible no tiene la RVR1960: el español usa la Reina Valera 1909 (`API_BIBLE_ID_RVR1909`) con su nombre real hasta que la aprueben; con `API_BIBLE_ID_RVR1960` puesto, la 1909 se apaga y su caché se borra | Confirmada por Cesar |
| Servidor compartido     | El VPS de reloj: su Caddy en Docker atiende `biblia.lmxt.app` y `api.biblia.lmxt.app`; las imágenes se compilan fuera del VPS                                                                                              | Confirmada por Cesar |
| Recordatorio diario     | Encendido a las 08:00 hora local para todos; se cambia o se apaga en Perfil. El permiso se pide una vez al abrir la app                                                                                                    | Confirmada por Cesar |
| Series iniciales        | Claude escribe las de los 7 temas que no son de crisis, en borrador; el pastor revisor las aprueba antes de publicar                                                                                                       | Confirmada por Cesar |

## Puntos abiertos detectados en `CLAUDE.md`

1. **Presupuesto de llamadas y series de iglesia.** Resuelto con un cupo de 4 series nuevas por iglesia al mes, más el tope global: ninguna publicación pasa si el peor caso mensual superaría 4,500. A escala, el tope global es el límite real: con 5,000 iglesias, el cupo permitiría miles de series, pero el plan Starter solo alcanza para unas 45 series con pasajes distintos. Las condiciones de ministerio con licensing@americanbible.org siguen pendientes.
2. **Tablas o campos que faltan en la sección 6:** `refresh_tokens` y `crisis_resources` (agregada en la Fase 4). Ya agregados en la Fase 2: `topics.is_sensitive`, `users.reminder_time` y `users.time_zone`.
3. **Referencia cruzada:** la sección 3, punto 2, dice "sección 7"; el proceso programado está en la sección 8.
4. **Atribución del plan Starter:** resuelto en la Fase 2. Toda pantalla de día con pasajes muestra el copyright de la API y el enlace a https://api.bible.
5. **Alerta al super administrador:** una sincronización omitida por presupuesto queda en la bitácora del panel y en el registro del servidor. El correo ya existe (Fase 3); falta decidir si esta alerta también se envía por correo.
6. **Correo saliente:** resuelto en la Fase 3 con SMTP genérico.
7. **Borrado de cuenta (sección 13):** resuelto en la Fase 4.
8. **Política de privacidad y términos (sección 13):** los enlaces ya existen en el registro y el perfil y se activan con `PRIVACY_URL` y `TERMS_URL`. Faltan los documentos (tarea 6 de la sección 17).
