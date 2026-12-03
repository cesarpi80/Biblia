# bibleapp

Monorepo de la app de estudios bíblicos y comunidad de iglesias. El documento de proyecto está en [`CLAUDE.md`](CLAUDE.md) y el plan de fases en [`PLAN.md`](PLAN.md).

| Carpeta              | Qué es                                            |
| -------------------- | ------------------------------------------------- |
| `apps/api`           | API en Fastify + Prisma + PostgreSQL              |
| `apps/web`           | Panel web en Next.js (pastores y super admin)     |
| `apps/mobile`        | App en Expo (teléfono y tablet)                   |
| `packages/shared`    | Esquemas zod, enums y textos i18n (`i18n/*.json`) |
| `packages/ui-tokens` | Colores, tipografía, espaciado y puntos de corte  |

## Requisitos

- Node 22 y pnpm 10
- Docker (para PostgreSQL)

## Puesta en marcha

```sh
pnpm install
cp .env.example .env            # luego llena JWT_ACCESS_SECRET, JWT_REFRESH_SECRET y DATA_ENCRYPTION_KEY
pnpm db:up                      # PostgreSQL en localhost:5436 (bases bibleapp y bibleapp_test)
pnpm --filter @bibleapp/api db:generate
pnpm --filter @bibleapp/api db:deploy
pnpm --filter @bibleapp/api db:seed  # temas y la serie de ejemplo sobre ansiedad (en borrador)
```

Para generar secretos: `openssl rand -hex 32`. `DATA_ENCRYPTION_KEY` cifra en reposo las respuestas de diario; si se pierde, esas respuestas ya no se pueden leer.

## Desarrollo

```sh
pnpm --filter @bibleapp/api dev      # API en http://localhost:4000
pnpm --filter @bibleapp/web dev      # Panel en http://localhost:3000
pnpm --filter @bibleapp/mobile start # Expo; escanea el QR con Expo Go
pnpm --filter @bibleapp/api worker   # Tareas: renovación bíblica (03:00 UTC), envío de FUMS,
                                     # avisos y recordatorios (cada 5 min) y prédicas (cada 6 h)
```

### Comunidad

- **Correo:** con `SMTP_HOST` (y `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) se envía por SMTP; sin él, el correo de aprobación se escribe en el registro del API. `WEB_URL` es el enlace del panel que va en el correo.
- **YouTube:** `YOUTUBE_API_KEY` solo se usa al conectar un canal (1 unidad de cuota). Los videos se leen del feed público, que no gasta cuota.
- **Imágenes:** `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. El navegador sube el archivo directo al almacenamiento con una URL firmada, así que el bucket necesita CORS que permita `PUT` desde el dominio del panel. Sin estas variables, la carga de imágenes responde "no configurada".
- **Push:** la app registra el token del teléfono cuando `EAS_PROJECT_ID` de `apps/mobile/app.config.ts` tiene el id que da `eas init`. `EXPO_ACCESS_TOKEN` es opcional.
- **Super administrador:** regístrate en la app o el panel y luego ejecuta `pnpm --filter @bibleapp/api admin:promote tu@correo.com`. La cuenta no debe pertenecer a ninguna iglesia.
- **Avisos legales y comentarios:** `PRIVACY_URL` y `TERMS_URL` se enlazan en el registro (app y panel) y en el perfil; `FEEDBACK_EMAIL` activa "Enviar comentarios" en el perfil.

### Libro del mes y crisis

- **Libro del mes:** el super administrador elige uno o varios libros por mes en el panel (`/dashboard/admin/monthly-book`). La vista previa muestra los días con lectura y los minutos al día antes de guardar. Las lecturas diarias y los tramos se calculan con la tabla de `packages/shared/src/bible/verse-counts.ts`.
- **Resumen del mes:** se escribe en `/dashboard/admin/monthly-book/AAAA-MM/summary` con los bloques del editor de estudios. La app lo abre el último día de lectura o cuando la persona termina todas sus lecturas.
- **Recursos de crisis:** se capturan en `/dashboard/admin/crisis`. Verifica cada número con una fuente oficial; la app no trae ninguno precargado.
- **Sin conexión:** la app guarda en el dispositivo la serie activa y el tramo vigente cada 6 horas mientras se usa. Para probarlo, abre la app con conexión, activa el modo avión y vuelve a abrirla.

### API.Bible

La clave vive solo en el `.env` del servidor. Con `API_BIBLE_KEY` puesta, este comando lista las Biblias de tu cuenta que parecen RVR1960 o KJV (gasta 1 llamada, que se cuenta en el tope mensual):

```sh
pnpm --filter @bibleapp/api bible:list-bibles
```

Copia los IDs a `API_BIBLE_ID_RVR1960` y `API_BIBLE_ID_KJV`. Si la cuenta aún no tiene la RVR1960, pon la Reina Valera 1909 en `API_BIBLE_ID_RVR1909`: el español la usa, con su nombre, hasta que `API_BIBLE_ID_RVR1960` tenga valor. Sin clave, la sincronización queda registrada como omitida y la app muestra solo las referencias.

En un teléfono físico, `localhost` apunta al propio teléfono. Crea `apps/mobile/.env` con la IP de tu computadora en la red local:

```sh
EXPO_PUBLIC_API_URL=http://192.168.x.x:4000
```

En el emulador de Android usa `http://10.0.2.2:4000`.

## Piloto

El servidor de producción es `deploy/docker-compose.yml`: PostgreSQL, migraciones, API, worker, panel, Caddy (HTTPS automático) y un respaldo diario. La app se compila con EAS (`apps/mobile/eas.json`). Los pasos completos, incluido el borrador de privacidad para las tiendas, están en [`docs/piloto.md`](docs/piloto.md).

## Verificaciones

```sh
pnpm lint
pnpm typecheck
pnpm test          # las pruebas de la API usan la base bibleapp_test
pnpm format:check
```

## Migraciones

Cambia `apps/api/prisma/schema.prisma` y ejecuta `pnpm --filter @bibleapp/api db:migrate --name <cambio>`. Nunca edites una migración ya aplicada.
