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
- Sincronización mensual y al publicar (pg-boss), cola de FUMS, panel de uso para el super administrador.
- Pruebas solo con API simulada.

**Listo cuando:** las pruebas demuestran que el tope detiene las llamadas, que ningún bloque en caché supera 500 versículos consecutivos y que los pasajes de más de 30 días no se sirven.

## Fase 2 — Estudios

- Temas, series, días y los 11 tipos de bloque; progreso, rachas y recordatorios.
- Editor de series en el panel con vista previa de teléfono, validador de reglas y contador de llamadas.
- Serie de ejemplo sobre ansiedad: 5 días, ambos caminos, solo referencias, en `draft`.

**Listo cuando:** se completa la serie de ejemplo en ambos caminos e idiomas, en teléfono y tablet.

## Fase 3 — Comunidad

- Capa central de filtrado por `church_id` antes que cualquier tabla de comunidad.
- Registro y aprobación de iglesias, código y QR, avisos, prédicas de YouTube, peticiones, eventos, contacto de visitantes, moderación, notificaciones.
- Prueba de aislamiento entre iglesias en cada tabla.

**Listo cuando:** dos iglesias de prueba funcionan a la vez y las pruebas demuestran que ninguna ve datos de la otra.

## Fase 4 — Libro del mes y pulido

- Tramos de 500 versículos o menos, modo sin conexión (30 días), accesibilidad, pantallas de tablet, pantalla de crisis (`crisis_resources`).

## Fase 5 — Piloto

- Compilaciones EAS para TestFlight y prueba interna de Google Play con 1 a 3 iglesias reales.

## Decisiones tomadas al arrancar (fuera de `CLAUDE.md`)

| Tema             | Decisión                                              | Estado              |
| ---------------- | ----------------------------------------------------- | ------------------- |
| PostgreSQL local | Docker (`docker-compose.yml`)                         | Asumida por defecto |
| Sesiones         | Tabla `refresh_tokens` para rotación y revocación     | Asumida por defecto |
| CI               | GitHub Actions (requiere crear el repositorio remoto) | Asumida por defecto |
| Pruebas          | Vitest                                                | Asumida por defecto |

## Puntos abiertos detectados en `CLAUDE.md`

1. **Presupuesto de llamadas y series de iglesia.** Las series propias de los pastores comparten el tope global de 4,500. 50 iglesias con una serie de 5 días ya suman 2,500 llamadas al mes. Decidir antes de la Fase 2: cupo por iglesia, aprobación previa o pasajes solo del catálogo.
2. **Tablas o campos que faltan en la sección 6:** `refresh_tokens`, `crisis_resources`, marca `is_sensitive` en `topics`, hora del recordatorio en `users`.
3. **Referencia cruzada:** la sección 3, punto 2, dice "sección 7"; el proceso programado está en la sección 8.
4. **Correo saliente:** la aprobación de iglesias envía correo al pastor; falta elegir proveedor (Fase 3).
