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
pnpm --filter @bibleapp/api worker   # Tareas: renovación bíblica (03:00 UTC) y envío de FUMS
```

### API.Bible

La clave vive solo en el `.env` del servidor. Con `API_BIBLE_KEY` puesta, este comando lista las Biblias de tu cuenta que parecen RVR1960 o KJV (gasta 1 llamada, que se cuenta en el tope mensual):

```sh
pnpm --filter @bibleapp/api bible:list-bibles
```

Copia los IDs a `API_BIBLE_ID_RVR1960` y `API_BIBLE_ID_KJV`. Sin clave, la sincronización queda registrada como omitida y la app muestra solo las referencias.

En un teléfono físico, `localhost` apunta al propio teléfono. Crea `apps/mobile/.env` con la IP de tu computadora en la red local:

```sh
EXPO_PUBLIC_API_URL=http://192.168.x.x:4000
```

En el emulador de Android usa `http://10.0.2.2:4000`.

## Verificaciones

```sh
pnpm lint
pnpm typecheck
pnpm test          # las pruebas de la API usan la base bibleapp_test
pnpm format:check
```

## Migraciones

Cambia `apps/api/prisma/schema.prisma` y ejecuta `pnpm --filter @bibleapp/api db:migrate --name <cambio>`. Nunca edites una migración ya aplicada.
