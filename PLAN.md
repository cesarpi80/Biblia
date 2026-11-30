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

## Fase 5 — Piloto

- Compilaciones EAS para TestFlight y prueba interna de Google Play con 1 a 3 iglesias reales.

## Decisiones tomadas al arrancar (fuera de `CLAUDE.md`)

| Tema                    | Decisión                                                                                                                       | Estado               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| PostgreSQL local        | Docker (`docker-compose.yml`), puerto 5436                                                                                     | Asumida por defecto  |
| Sesiones                | Tabla `refresh_tokens` para rotación y revocación                                                                              | Asumida por defecto  |
| CI                      | GitHub Actions en `cesarpi80/Biblia`                                                                                           | Confirmada           |
| Pruebas                 | Vitest                                                                                                                         | Asumida por defecto  |
| Refresco del caché      | Proceso diario que renueva a los 28 días (no el día 1 de cada mes)                                                             | Confirmada por Cesar |
| FUMS                    | Se reportan las lecturas de la app y del panel, con `device_id` y `session_id`                                                 | Confirmada por Cesar |
| Pasajes requeridos      | Los citados por series publicadas                                                                                              | Fase 2               |
| Cupo de iglesias        | 4 series nuevas por iglesia al mes calendario (UTC), contadas por su primera publicación; volver a publicar no cuenta otra vez | Confirmada por Cesar |
| Tope al publicar        | No se publica si el peor caso mensual (pares pasaje-versión × 2) supera 4,500                                                  | Asumida por defecto  |
| Pasajes de un estudio   | Un solo capítulo por pasaje; los rangos entre capítulos se rechazan                                                            | Asumida por defecto  |
| Recordatorios           | Notificación local diaria en el dispositivo (sin token de push en la Fase 2)                                                   | Asumida por defecto  |
| Correo                  | SMTP genérico con nodemailer; sin `SMTP_HOST` el correo se escribe en el registro del servidor                                 | Confirmada por Cesar |
| Cuenta del pastor       | Se crea en el formulario público; queda como visitante y pasa a `pastor` al aprobarse la iglesia                               | Confirmada por Cesar |
| Prédicas                | YouTube Data API (`YOUTUBE_API_KEY`) solo para resolver el canal; los videos salen del feed público cada 6 horas               | Confirmada por Cesar |
| Peticiones de oración   | Texto cifrado en reposo; las `pastor_only` solo las ven el pastor y el autor; el aviso al pastor no incluye el texto           | Asumida por defecto  |
| Moderación              | Líderes moderan peticiones compartidas; el pastor resuelve reportes; el autor puede marcar la suya como respondida             | Asumida por defecto  |
| Unirse con QR           | El QR contiene `bibleapp://join/CÓDIGO`; se escanea con la cámara del teléfono (sin lector dentro de la app)                   | Asumida por defecto  |
| Calendario              | "Agregar a mi calendario" abre el diálogo del sistema; no pide permiso de leer el calendario                                   | Asumida por defecto  |
| Vista previa del editor | Muestra solo referencias; el texto bíblico aparece únicamente en la app                                                        | Asumida por defecto  |
| Respuestas de diario    | Cifradas en reposo con AES-256-GCM (`DATA_ENCRYPTION_KEY`)                                                                     | Asumida por defecto  |
| Conteo de versículos    | Tabla de versículos por capítulo en el código (solo números, versificación KJV) para armar los tramos sin gastar llamadas      | Confirmada por Cesar |
| Líneas de crisis        | La tabla `crisis_resources` empieza vacía; las captura el super administrador después de verificarlas                          | Confirmada por Cesar |
| Diario sin conexión     | Las respuestas pendientes van al almacén seguro del sistema (Keychain / Keystore) y se borran al enviarse                      | Confirmada por Cesar |
| Fechas de los tramos    | Los tramos cambian por día UTC; la sincronización de las 03:00 UTC carga el nuevo tramo                                        | Asumida por defecto  |
| Libro del mes actual    | Cambiar o quitar el libro del mes en curso lanza una sincronización manual en vez de esperar a las 03:00 UTC                   | Asumida por defecto  |

## Puntos abiertos detectados en `CLAUDE.md`

1. **Presupuesto de llamadas y series de iglesia.** Resuelto con un cupo de 4 series nuevas por iglesia al mes, más el tope global: ninguna publicación pasa si el peor caso mensual superaría 4,500. A escala, el tope global es el límite real: con 5,000 iglesias, el cupo permitiría miles de series, pero el plan Starter solo alcanza para unas 45 series con pasajes distintos. Las condiciones de ministerio con licensing@americanbible.org siguen pendientes.
2. **Tablas o campos que faltan en la sección 6:** `refresh_tokens` y `crisis_resources` (agregada en la Fase 4). Ya agregados en la Fase 2: `topics.is_sensitive`, `users.reminder_time` y `users.time_zone`.
3. **Referencia cruzada:** la sección 3, punto 2, dice "sección 7"; el proceso programado está en la sección 8.
4. **Atribución del plan Starter:** resuelto en la Fase 2. Toda pantalla de día con pasajes muestra el copyright de la API y el enlace a https://api.bible.
5. **Alerta al super administrador:** una sincronización omitida por presupuesto queda en la bitácora del panel y en el registro del servidor. El correo ya existe (Fase 3); falta decidir si esta alerta también se envía por correo.
6. **Correo saliente:** resuelto en la Fase 3 con SMTP genérico.
7. **Borrado de cuenta (sección 13):** resuelto en la Fase 4.
8. **Política de privacidad y términos (sección 13):** deben enlazarse desde el registro y el perfil, pero aún no existen los documentos (tarea 6 de la sección 17). Falta la dirección donde se publicarán.
