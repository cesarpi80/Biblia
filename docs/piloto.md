# Guía del piloto (fase 5)

Pasos para poner el servidor en un VPS, compilar la app y llevarla a TestFlight y a la prueba interna de Google Play con 1 a 3 iglesias. Nombre provisional de la app: **Biblia Pinol** (se cambia en `apps/mobile/app.config.ts` y en `common.appName` de `packages/shared/i18n`).

## 1. Lo que necesitas antes

| Qué                               | Para qué                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| VPS Linux (Ubuntu 24.04)          | API, panel, PostgreSQL y respaldos. Mínimo 2 vCPU y 4 GB de RAM: las imágenes se compilan ahí |
| Dominio con dos registros A       | `api.TUDOMINIO` y `panel.TUDOMINIO`, ambos a la IP del VPS                                    |
| Cuenta de Apple Developer         | TestFlight (99 USD al año)                                                                    |
| Cuenta de Google Play Console     | Prueba interna (25 USD, un solo pago)                                                         |
| Cuenta de Expo                    | Compilaciones en la nube (EAS) y notificaciones push                                          |
| Clave de API.Bible                | Textos bíblicos (solo va en el servidor)                                                      |
| Cuenta SMTP                       | Correos de aprobación de iglesias                                                             |
| Política de privacidad y términos | Publicados en una dirección web; la app y el panel los enlazan                                |
| Correo para comentarios           | Recibe los comentarios de los probadores                                                      |
| Almacenamiento S3 (opcional)      | Logos e imágenes de avisos                                                                    |

## 2. Servidor

En el VPS, instala Docker siguiendo https://docs.docker.com/engine/install/ubuntu/ y abre solo los puertos 22, 80 y 443 (`ufw allow OpenSSH`, `ufw allow 80`, `ufw allow 443`, `ufw enable`).

```sh
git clone https://github.com/cesarpi80/Biblia.git bibleapp
cd bibleapp/deploy
cp .env.example .env
nano .env                      # llena cada valor; secretos con: openssl rand -hex 32
docker compose up -d --build   # la primera vez tarda varios minutos
docker compose ps              # todo en "running"; migrate en "exited (0)"
```

Caddy obtiene los certificados HTTPS solo, en cuanto los dominios apuntan al VPS.

### Servidor compartido con otro sistema

Si otro sistema del VPS ya tiene su propio proxy en los puertos 80 y 443, como pasa con `reloj.lmxt.app`, ese proxy atiende también a Biblia. El Caddy incluido se queda apagado, y el API y el panel solo escuchan dentro del VPS. Antes del `docker compose up`, agrega esto a `deploy/.env`:

```sh
COMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml
API_PORT=4100     # cámbialos si el otro sistema ya los usa
PANEL_PORT=3100
```

Después agrega estos dos sitios al Caddyfile del otro sistema y recarga ese Caddy:

```
api.biblia.lmxt.app {
	encode zstd gzip
	reverse_proxy 127.0.0.1:4100
}

biblia.lmxt.app {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:3100
}
```

Si ese Caddy corre dentro de Docker, `127.0.0.1` es su propio contenedor y no llega a Biblia. En ese caso:

1. En el `docker-compose.yml` del otro sistema, une su servicio de Caddy a la red `bibleapp_default`. Declárala como externa (`networks: bibleapp_default: external: true`).
2. En el Caddyfile cambia las direcciones por `bibleapp-api-1:4000` y `bibleapp-web-1:3000`.

Biblia tiene que arrancar primero para que esa red exista.

Pon `API_DOMAIN` y `PANEL_DOMAIN` en `deploy/.env` aunque el Caddy incluido esté apagado: el API usa `PANEL_DOMAIN` para los enlaces de los correos.

**Primer arranque:**

```sh
docker compose run --rm api node dist/seed.js          # temas y la serie de ejemplo (en borrador)
docker compose run --rm api node dist/list-bibles.js   # gasta 1 llamada; muestra los IDs de RVR1960 y KJV
nano .env                                              # pon API_BIBLE_ID_RVR1960 y API_BIBLE_ID_KJV
docker compose up -d                                   # reinicia con los IDs
```

Después crea tu cuenta en `https://panel.TUDOMINIO/register` y hazla super administrador:

```sh
docker compose run --rm api node dist/promote-admin.js tu@correo.com
```

Usa una cuenta que no pertenezca a ninguna iglesia. Luego, en el panel:

1. Elige los libros del mes actual y del siguiente. La migración de la fase 4b borró los planes anteriores.
2. Captura los recursos de crisis verificados.
3. Aprueba las iglesias del piloto.

**Actualizar a una versión nueva:** `git pull && docker compose up -d --build`. Las migraciones corren solas antes de que arranquen el API y el worker.

**Registros:** `docker compose logs -f api worker`. Al arrancar, el API avisa qué configuración falta (`production settings not configured yet`).

**Respaldos:** cada día se guarda un archivo en `deploy/backups` y se conservan 14 días. Copia esa carpeta fuera del VPS con regularidad. Guarda también `DATA_ENCRYPTION_KEY` en un lugar seguro: sin ella no se pueden leer las respuestas de diario ni las peticiones privadas de un respaldo.

Para restaurar un respaldo:

```sh
docker compose stop api worker
docker compose exec -T postgres pg_restore --clean --no-owner -U bibleapp -d bibleapp < backups/bibleapp-AAAA-MM-DD.dump
docker compose start api worker
```

## 3. Compilaciones de la app

Se compila en la nube de Expo (EAS); iOS no necesita una Mac. La app ya está ligada al proyecto `@csaenz101/biblia` (`owner`, `slug` y `EAS_PROJECT_ID` en `apps/mobile/app.config.ts`). En tu computadora:

```sh
npm install -g eas-cli
cd apps/mobile
eas login       # con la cuenta csaenz101
```

Dirección del servidor para las compilaciones (la compilación falla si no es `https://`):

```sh
eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://api.TUDOMINIO --visibility plaintext
eas env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://api.TUDOMINIO --visibility plaintext
```

| Perfil       | Uso                                                                                    |
| ------------ | -------------------------------------------------------------------------------------- |
| `production` | TestFlight y prueba interna de Google Play. El número de compilación sube solo         |
| `preview`    | APK de Android para instalar directo en un teléfono de prueba, sin pasar por la tienda |

### iOS → TestFlight

```sh
eas build --platform ios --profile production   # EAS pide tu cuenta de Apple y crea los certificados y la llave de push
eas submit --platform ios --latest              # sube la compilación a App Store Connect
```

En App Store Connect, en la pestaña TestFlight:

- **Probadores internos:** hasta 100 personas de tu equipo en App Store Connect. No necesitan revisión de Apple.
- **Probadores externos:** las iglesias del piloto, por correo o con un enlace público. La primera compilación pasa por la revisión beta de Apple, que pide:
  - una descripción de lo que se prueba;
  - un correo de contacto;
  - una cuenta de demostración con su contraseña. Créala tú en la app; no la compartas en el chat.

### Android → prueba interna

```sh
eas build --platform android --profile production   # genera un .aab firmado por EAS
```

1. En Play Console crea la app con el paquete `com.pinolsoftware.bibleapp`.
2. Sube a mano el primer `.aab` en **Pruebas → Prueba interna**. Google exige que el primero se suba así. Los siguientes pueden ir con `eas submit`, que necesita una cuenta de servicio de Google.
3. Agrega a los probadores por correo; hasta 100 personas.
4. Llena **Contenido de la app**: política de privacidad, seguridad de los datos (borrador abajo), clasificación de contenido y público objetivo (13 años o más).

Si tu cuenta de Play es **personal** y se creó después de noviembre de 2023, Google pide una prueba cerrada con al menos 12 probadores durante 14 días antes de publicar en producción. No afecta a la prueba interna, pero conviene planearlo. Verifica la regla vigente en Play Console.

**Push en Android:**

1. Crea un proyecto en Firebase con el paquete `com.pinolsoftware.bibleapp` y descarga `google-services.json`.
2. Súbelo a EAS como variable de archivo:
   `eas env:create --environment production --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility sensitive`.
3. En `eas credentials`, sube la llave de cuenta de servicio para FCM V1.

En iOS, EAS configura la llave de push en el paso de `eas build`.

## 4. Borrador de privacidad para las tiendas

Respuestas sugeridas para "Privacidad de la app" (Apple) y "Seguridad de los datos" (Google). Revísalas con quien redacte la política de privacidad.

**Datos que se recogen, ligados a la cuenta y solo para que la app funcione:**

| Dato                        | Para qué                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| Correo electrónico y nombre | Cuenta e inicio de sesión                                                                     |
| Contenido del usuario       | Respuestas de diario (cifradas en el servidor), peticiones de oración, reportes de moderación |
| Actividad en la app         | Progreso de estudios, lecturas del libro del mes, rachas, insignias                           |
| Identificadores             | Token de notificaciones del teléfono, identificador aleatorio creado por la app               |

**Lo que no se hace:**

- No hay rastreo, anuncios ni venta de datos. La app no necesita el aviso de rastreo de iOS.
- No se recoge ubicación. El país para las líneas de ayuda sale de la iglesia o de la región del teléfono.
- No se recogen diagnósticos: no hay reportes automáticos de errores.

**Con quién se comparte, como proveedores:**

| Proveedor               | Qué recibe                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| API.Bible               | Reportes de lectura (FUMS) con un identificador cifrado del usuario y el identificador aleatorio del teléfono; lo exige la licencia |
| Expo                    | El token de notificaciones y el texto de cada aviso                                                                                 |
| YouTube                 | Ve lo que reproduce quien abre una prédica                                                                                          |
| Correo y almacenamiento | El proveedor de correo y el de almacenamiento, si se usan                                                                           |

**Seguridad:**

- Todo viaja cifrado (HTTPS).
- La cuenta se borra desde la app (Perfil → Borrar mi cuenta). Se borran las respuestas, las peticiones y el progreso.
- Edad mínima de 13 años.

## 5. Durante el piloto

- Los probadores mandan comentarios desde Perfil → Enviar comentarios. Se abre su correo hacia `FEEDBACK_EMAIL`, con la versión de la app y el sistema del teléfono.
- No hay reportes automáticos de errores (decisión de Cesar). Si algo falla en el servidor, revisa `docker compose logs api worker`.
- El panel de uso de la API bíblica muestra las llamadas del mes. Revísalo la primera semana.
