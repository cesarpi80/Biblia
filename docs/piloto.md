# Guía del piloto (fase 5)

Pasos para poner el servidor en un VPS, compilar la app y llevarla a TestFlight y a la prueba interna de Google Play con 1 a 3 iglesias. Nombre provisional de la app: **Biblia Pinol** (se cambia en `apps/mobile/app.config.ts` y en `common.appName` de `packages/shared/i18n`).

## 1. Lo que necesitas antes

| Qué                               | Para qué                                                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| VPS Linux (Ubuntu 24.04)          | API, panel, PostgreSQL y respaldos. Mínimo 2 vCPU y 4 GB de RAM: las imágenes se compilan ahí                        |
| Dominio con dos registros A       | `api.TUDOMINIO` y `panel.TUDOMINIO`, ambos a la IP del VPS                                                           |
| Cuenta de Apple Developer         | TestFlight (99 USD al año)                                                                                           |
| Cuenta de Google Play Console     | Prueba interna (25 USD, un solo pago)                                                                                |
| Cuenta de Expo                    | Compilaciones en la nube (EAS) y notificaciones push                                                                 |
| Clave de API.Bible                | Textos bíblicos (solo va en el servidor)                                                                             |
| Cuenta SMTP                       | Correos de aprobación de iglesias                                                                                    |
| Política de privacidad y términos | El panel los publica en `/privacy` y `/terms` (textos en `packages/shared/i18n`); van en `PRIVACY_URL` y `TERMS_URL` |
| Correo para comentarios           | Recibe los comentarios de los probadores                                                                             |
| Almacenamiento S3 (opcional)      | Logos e imágenes de avisos                                                                                           |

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

En el VPS de `reloj.lmxt.app`, el contenedor `reloj_caddy` ya ocupa los puertos 80 y 443, así que ese Caddy atiende también a Biblia. El Caddy de Biblia se queda apagado. El API y el panel se unen a la red de Docker de reloj (`reloj_default`) con los nombres `biblia-api` y `biblia-web`. No se toca el `docker-compose` de reloj, solo su Caddyfile.

1. En el DNS, `biblia.lmxt.app` y `api.biblia.lmxt.app` apuntan a la IP del VPS.
2. En `deploy/.env` de Biblia, antes del `docker compose up`:

   ```sh
   COMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml
   PROXY_NETWORK=reloj_default
   API_DOMAIN=api.biblia.lmxt.app
   PANEL_DOMAIN=biblia.lmxt.app
   ```

   El API usa `PANEL_DOMAIN` para los enlaces de los correos.

3. Arranca Biblia (`docker compose up -d --build`) y confirma que `docker compose ps` muestra `api` y `web` en "running".
4. Agrega al final de `/root/reloj/Caddyfile`:

   ```
   api.biblia.lmxt.app {
   	encode zstd gzip
   	reverse_proxy biblia-api:4000
   	tls {$TLS_EMAIL}
   }

   biblia.lmxt.app {
   	encode zstd gzip
   	header Strict-Transport-Security "max-age=31536000"
   	reverse_proxy biblia-web:3000
   	tls {$TLS_EMAIL}
   }
   ```

5. Aplica el cambio **sin reiniciar** el contenedor:

   ```sh
   docker exec reloj_caddy cat /etc/caddy/Caddyfile    # debe mostrar los bloques nuevos
   docker exec -w /etc/caddy reloj_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
   ```

   `caddy reload` revisa el archivo antes de aplicarlo. Si tiene un error, lo dice y Caddy sigue con la configuración anterior: reloj no se cae. No uses `docker restart reloj_caddy` para esto. Con un error en el archivo, Caddy se reinicia una y otra vez y se caen todos los dominios.

   Si `cat` muestra el archivo viejo, el editor reemplazó el archivo en lugar de modificarlo, y el contenedor sigue viendo la versión anterior. Ocurre con algunos editores; con `nano` no. En ese caso:
   - revisa el archivo nuevo con un contenedor aparte: `cd /root/reloj && docker run --rm --env-file .env.prod -v ./Caddyfile:/etc/caddy/Caddyfile:ro caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile`;
   - solo si dice "Valid configuration", corre `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --force-recreate caddy`.

Mientras Biblia esté corriendo, `docker compose down` en reloj no puede borrar la red `reloj_default` y muestra un aviso. Reloj se detiene igual, y `up` funciona como siempre. Si algún día se quita reloj, Biblia necesita otro proxy: quita las dos líneas de servidor compartido de `deploy/.env` y el Caddy de Biblia vuelve a encenderse.

**Primer arranque:**

```sh
docker compose run --rm api node dist/seed.js          # temas y las series iniciales (en borrador)
docker compose run --rm api node dist/list-bibles.js   # gasta 1 llamada; muestra los IDs de RVR1960 y KJV
nano .env                                              # pon API_BIBLE_ID_RVR1960 (o _RVR1909) y API_BIBLE_ID_KJV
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
eas env:set --environment production --name EXPO_PUBLIC_API_URL --value https://api.biblia.lmxt.app --visibility plaintext
eas env:set --environment preview --name EXPO_PUBLIC_API_URL --value https://api.biblia.lmxt.app --visibility plaintext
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
   `eas env:set --environment production --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility sensitive`.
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
