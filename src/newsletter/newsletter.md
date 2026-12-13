# Funcionalidad newsletter

## 1. Estado actual

La funcionalidad se llama **“Recibir newsletter”** y forma parte de la cabecera de la portada. El repositorio implementa un **double opt-in**:

1. La persona introduce su correo.
2. Acepta las condiciones.
3. Envía el formulario.
4. El worker envía un correo de confirmación.
5. La persona pulsa el enlace recibido.
6. El worker valida el token.
7. El worker crea o reactiva el contacto en Resend.
8. Se muestra una página web con el mensaje:

> Tu suscripción a El Panoramax se ha confirmado correctamente

La implementación incluye formulario accesible, validación en navegador y servidor (incluyendo honeypot y tiempo mínimo de envío), tokens HMAC-SHA256 con expiración y purpose, correo de confirmación, ruta `/confirm`, integración con Resend, páginas de éxito y error, CORS, límite anti-abuso por correo (1 solicitud/24 h) con Cloudflare KV, despliegue en Cloudflare Workers y workflow de GitHub Actions.

**No significa todavía que la funcionalidad esté activa en producción.** Para que funcione con usuarios reales hay que:

- desplegar el worker actualizado;
- configurar todos los secrets obligatorios;
- verificar un dominio de envío en Resend;
- usar una dirección `RESEND_FROM_EMAIL` autorizada;
- ejecutar una prueba real con una bandeja independiente;
- comprobar que la audiencia/segmento de Resend sea la correcta.

No se ha verificado en esta documentación un envío real, una recepción real, una entrega real, una inserción real en Resend ni un despliegue final. Las pruebas del repositorio usan Resend simulado.

### Estado de implementación frente a pendientes

| Elemento | Estado |
|---|---|
| Formulario de correo y consentimiento | Implementado |
| Validación frontend | Implementada |
| Validación server-side | Implementada |
| `POST /subscribe` | Implementado; no crea contacto |
| Confirmación por correo | Implementada |
| Token HMAC-SHA256 | Implementado |
| Payload `email`, `exp`, `purpose` | Implementado |
| `GET /confirm` | Implementado |
| Verificación de firma | Implementada |
| Verificación de `purpose` | Implementada |
| Verificación de expiración | Implementada |
| Crear contacto en Resend tras confirmar | Implementado |
| Contacto ya confirmado | Respuesta idempotente |
| Contacto `unsubscribed` | Reactivación con `unsubscribed: false` |
| Página final | Implementada; texto exacto solicitado |
| Replay de un solo uso | **No implementado** |
| Rate limiting (por email, 1/24 h con KV) | **Implementado parcialmente** (falta por IP, ráfagas y endurecimiento) |
| Evidencia permanente de consentimiento | **No implementada** |
| Versión de condiciones aceptadas | **No implementada** |
| Envío diario de la newsletter | **No implementado** |
| Baja / unsubscribe completo de la newsletter | **No implementado en esta funcionalidad** |
| Tests end-to-end con Resend real | **No realizados** |

---

## 2. Arquitectura y archivos

### Frontend React

Directorio: `src/newsletter/`

| Archivo | Responsabilidad |
|---|---|
| `NewsletterDialog.tsx` | Botón, diálogo `<dialog>`, formulario, estados, accesibilidad, envío y mensajes |
| `NewsletterDialog.css` | Estilos del botón, diálogo, campos, consentimiento, errores, acciones y responsive |
| `newsletterApi.ts` | Validación previa, construcción del `POST`, `fetch`, errores y mapeo de mensajes |
| `newsletterValidation.ts` | Normalización y validación de correo, longitud, consentimiento y errores por campo |
| `newsletter.md` | Esta documentación |

Integración:

- `src/SearchPage.tsx`
  - importa `NewsletterDialog`;
  - lo renderiza dentro de `.header-actions`, junto al buscador;
  - aparece en la portada cuando `SearchPage` está visible.

### Cloudflare Worker

Directorio: `src/newsletter/worker/`

| Archivo | Responsabilidad |
|---|---|
| `src/index.js` | CORS, `/subscribe`, `/confirm`, token HMAC, correo Resend, contacto Resend, páginas HTML y errores |
| `test/index.test.js` | Pruebas unitarias con Resend simulado; 30 pruebas en el estado actual |
| `wrangler.toml` | Worker `newsletter-api`, `src/index.js`, `compatibility_date`, `ALLOWED_ORIGIN`, binding KV `NEWSLETTER_RATE_LIMIT_KV` |
| `package.json` | Dependencia `resend`, script `npm test` |
| `.gitignore` | Excluye `.env`, `.dev.vars`, `.wrangler`, etc. |

Rutas implementadas:

```text
POST   /subscribe
OPTIONS /subscribe
GET    /confirm?token=...
```

Métodos no permitidos devuelven `405`. Cualquier otra ruta devuelve `404`. `GET /subscribe` no crea contacto ni envía correo; solo `POST /subscribe` inicia el flujo.

### Resend

Resend se utiliza mediante el SDK `resend`, no mediante claves en el navegador.

Operaciones implementadas:

- `resend.emails.send(...)`: enviar el correo de confirmación.
- `resend.contacts.get(...)`: buscar el contacto por correo en una audiencia.
- `resend.contacts.create(...)`: crear el contacto tras verificar el token.
- `resend.contacts.update(...)`: poner `unsubscribed: false` si el contacto existía como `unsubscribed`.

La implementación actual usa el `audienceId` legacy. El SDK instalado todavía acepta `LegacyCreateContactOptions`, aunque marca `audienceId` como deprecado en favor de `segments`. Si la cuenta de Resend migra a segments, hay que adaptar las tres operaciones y la configuración.

### CI / despliegue

#### Worker: `.github/workflows/deploy-newsletter.yml`

- Disparador `push` a `main` si cambian `src/newsletter/worker/**` o el propio workflow.
- Disparador `workflow_dispatch`.
- `cloudflare/wrangler-action@v4`.
- `workingDirectory: src/newsletter/worker`.
- `preCommands: npm install`.
- Credenciales Cloudflare:
  - `CLOUDFLARE_API_TOKEN`
  - `CLOUDFLARE_ACCOUNT_ID`
- Secrets inyectados al worker:
  - `RESEND_API_KEY`
  - `RESEND_AUDIENCE_ID`
  - `RESEND_FROM_EMAIL`
  - `NEWSLETTER_CONFIRMATION_SECRET`
- La integración necesita que esos nombres existan en GitHub Actions y tengan valores válidos. Un secret en GitHub no llega a Cloudflare si no aparece en `secrets` y `env` del workflow; en el repo, los cuatro aparecen.

#### Frontend: `.github/workflows/gh-pages.yml`

- Build y despliegue en GitHub Pages.
- `VITE_NEWSLETTER_API_URL`:
  - repository variable opcional;
  - fallback actual `https://newsletter-api.el-panorama-noticias.workers.dev/subscribe`.
- `VITE_CONDITIONS_URL`, opcional.
- Estas variables son públicas y se insertan al construir el bundle.
- **No se leen secrets server-side desde `.env`, `src/config/.env`, `RESEND_*` ni `CLOUDFLARE_*` en el frontend.**
- Un cambio solo en el worker requiere redesplegar el worker; un cambio solo en `VITE_*` requiere reconstruir/redesplegar el frontend.

### Variables locales

- Raíz `.env`, ignorado por Git.
- Vite lee desde `.env` las variables `VITE_*`.
- `src/config/.env`, si existe, no es leído por esta funcionalidad; el contenido que había se trasladó a `.env`, sin incluirlo en commits.
- No se deben guardar `RESEND_API_KEY`, `RESEND_AUDIENCE_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `NEWSLETTER_CONFIRMATION_SECRET` como `VITE_*`.
- No se deben poner API keys ni secretos en `src/`, commits, logs, documentación ni respuestas.

---

## 3. Flujo completo paso a paso

### Paso 0. Llegada a la página

`SearchPage` renderiza `NewsletterDialog`.

Estado inicial:

```text
email = ''
acceptedConditions = false
fieldErrors = {}
submitError = ''
status = 'idle'
```

El botón principal abre el diálogo.

### Paso 1. Apertura del diálogo

`openDialog()`:

- limpia correo;
- desmarca condiciones;
- limpia errores;
- limpia error general;
- pone `status = 'idle'`;
- abre el `<dialog>` con `showModal()` si no está abierto.

El botón que abre el diálogo dice **“Recibir newsletter”**; el título del diálogo es **“Recibir newsletter”**. En estado `success`, cambia a **“Solicitud recibida”**.

La condición `VITE_CONDITIONS_URL`, si está configurada, muestra un enlace **“Consultar las condiciones”**. El destino no tiene valor por defecto. El checkbox obligatorio dice:

> Acepto las condiciones para recibir la newsletter.

No hay un checkbox separado llamado “confirmar correo”; la confirmación de propiedad del correo ocurre pulsando el enlace enviado por email.

### Paso 2. Introducción del correo

Campo:

- `id="newsletter-email"`
- `name="email"`
- `type="email"`
- `autoComplete="email"`
- `inputMode="email"`
- `spellCheck={false}`
- `maxLength={320}`
- `required`
- `placeholder="tu@correo.es"`

El frontend normaliza con `trim().toLowerCase()`, pero conserva el valor original en el input mientras se escribe. Antes de enviar, `handleSubmit` pasa `normalizeEmail(email)`.

Validación frontend:

- correo vacío;
- correo demasiado largo;
- correo no válido;
- condiciones no aceptadas.

Patrón:

```text
^[^\s@]+@[^\s@]+\.[^\s@]+$
```

Longitud máxima: **320**.

Mensajes actuales:

```text
Introduce tu correo electrónico.
El correo electrónico es demasiado largo.
Introduce un correo electrónico válido.
Debes aceptar las condiciones para unirte a la newsletter.
```

`isValidEmail` también vuelve a normalizar internamente. No se comprueba si el dominio existe, si el buzón existe, si el correo es temporal ni si ya está suscrito en el frontend. No se piden nombre, apellidos ni otros datos.

### Paso 3. Consentimiento inicial

Checkbox `newsletter-consent`.

- `checked={acceptedConditions}`.
- `required`.
- Es un consentimiento inicial para recibir la newsletter.
- Debe ser `true`.
- Se desmarca al abrir el diálogo y al confirmar con éxito.
- Se puede consultar la URL de condiciones si `VITE_CONDITIONS_URL` existe.
- El worker exige `consent === true`, no `"true"`, `1`, `"1"` ni otro valor.
- Un `consent` ausente, `false`, `null`, `1`, `"true"` u otro valor se rechaza.

El checkbox inicial **no sustituye** la confirmación del correo. Hacen falta:

1. consentimiento expresado en el formulario; y
2. verificación posterior de acceso al correo mediante el enlace.

**No se registra actualmente una versión de condiciones ni un timestamp permanente de consentimiento.**

### Paso 4. Validación antes del `fetch`

`handleSubmit`:

1. `event.preventDefault()`.
2. Evita envíos concurrentes si `status === 'submitting'`.
3. Ejecuta `validateNewsletterInput(email, acceptedConditions)`.
4. Reemplaza `fieldErrors`.
5. Limpia `submitError`.
6. Si hay error de correo o condiciones, vuelve a `idle` sin llamar al servidor.
7. Si no hay errores locales, pone `status = 'submitting'`.
8. Llama a `subscribeToNewsletter(normalizeEmail(email), acceptedConditions)`.

Mientras `isSubmitting`:

- botón **“Unirme”** pasa a **“Enviando…”**;
- controles se deshabilitan;
- cierre se deshabilita;
- cancelación se deshabilita;
- `Escape`/cancelación se impiden con `cancelDialog`;
- `onCancel` se previene;
- clic en backdrop no cierra;
- el formulario `aria-busy={true}`.

### Paso 5. `subscribeToNewsletter`

Función frontend:

```ts
subscribeToNewsletter(email: string, consent: boolean): Promise<void>
```

Vuelve a validar correo y consentimiento.

Errores locales:

```text
Introduce un correo electrónico válido.
Debes aceptar las condiciones para unirte a la newsletter.
```

Configuración:

```text
VITE_NEWSLETTER_API_URL
```

- Se hace `.trim()`.
- Si no hay endpoint efectivo, lanza `NewsletterUnavailableError` con:

```text
La suscripción no está disponible todavía. Falta conectar el servicio de newsletter.
```

- En GitHub Pages, el workflow proporciona actualmente el endpoint `/subscribe`, con `VITE_NEWSLETTER_API_URL` como sobreescritura.
- El valor debe ser la URL completa del `POST`, normalmente terminada en `/subscribe`, no la URL base del worker.
- No se envían API keys.

Request:

```http
POST /subscribe
Content-Type: application/json
Accept: application/json
```

Body:

```json
{
  "email": "persona@example.com",
  "consent": true,
  "source": "home",
  "website": "",
  "formStartedAt": 1730000000000
}
```

`website` es un campo honeypot (debe ir vacío) y `formStartedAt` es la marca de tiempo cliente para la comprobación de tiempo mínimo de envío; el servidor puede devolver una respuesta de éxito silenciosa si detecta comportamiento de bot.

Propiedades del body en `NewsletterSubmission`:

```ts
{
  email: string;
  consent: true;
  source: 'home';
}
```

- `credentials: 'omit'`.
- No se envían cookies, tokens de sesión, condiciones URL, `conditionsVersion`, `consentAt`, idioma ni metadatos adicionales.
- El worker actual recibe `source`, pero **lo ignora**.
- Si `fetch` rechaza por red, CORS u otro error, el error no es necesariamente `NewsletterUnavailableError`; `getNewsletterErrorMessage` devuelve el mensaje genérico.
- Si `response.ok === false`, se lanza `NewsletterUnavailableError` con:

```text
No se ha podido completar la suscripción. Inténtalo de nuevo.
```

- **No se lee `response.body`, `response.status`, `error`, `message`, `status` ni `code` del servidor.** Por eso el usuario no ve la causa concreta en el diálogo.
- No hay timeout, `AbortController`, retry, idempotency key, tracking ni cola frontend.
- No hay persistencia local de correo ni token.
- No hay validación `Content-Type` de la respuesta; basta con `response.ok`.
- No se comprueba `status === 'confirmation_required'` en el frontend.

### Paso 6. `POST /subscribe` en el worker

#### Origen y CORS

- Ruta `/subscribe`.
- Método `POST`.
- `OPTIONS` responde `204` si el origen está permitido.
- `Origin` ausente se permite para clientes no navegador.
- Si `Origin` existe, debe estar en `ALLOWED_ORIGIN`.
- `ALLOWED_ORIGIN` es lista separada por comas.
- Valor actual en `wrangler.toml`: `https://elpanoramax.com`.
- La app puede estar bajo `/El-Panorama/`; `Origin` no incluye el path, por lo que `https://alfesito.github.io` basta.
- `Access-Control-Allow-Methods`: `POST, OPTIONS`.
- `Access-Control-Allow-Headers`: `Content-Type`.
- `Vary`: `Origin`.
- `Access-Control-Allow-Origin` devuelve el origen permitido o, si no coincide, el primer origen configurado. Rechazar la petición se hace aparte con `originIsAllowed`.
- Una prueba desde `localhost`, `127.0.0.1`, `null`, otro hosting u otro scheme se rechaza si no se añade ese origen.
- No hay CSRF token aparte; la restricción de origen protege peticiones de navegador, pero no sustituye rate limiting ni verificación server-side.

#### JSON y validación server-side

- Body debe ser objeto JSON no nulo y no array.
- JSON inválido devuelve `Invalid JSON`.
- Objeto incorrecto devuelve `Invalid request`.
- `email` debe ser string.
- `email` se hace `trim().toLowerCase()`.
- Longitud máxima `320`.
- Patrón server-side igual que frontend.
- `consent` debe ser `true`.
- Correo inválido devuelve `Invalid email`.
- Consentimiento ausente o incorrecto devuelve `Consent required`.
- El resto de campos se ignora.
- No se comprueba todavía `source`, condiciones aceptadas con versión, `iat`, `jti`, IP, user agent, idioma, `conditionsUrl`, `conditionsVersion`, `consentAt`, ni si ya se envió recientemente un correo.
- No hay límite de tamaño explícito del body, rate limit, bloqueo antiabuso ni supresión por dominio/bounce/complaint.
- No se impide que una misma persona pida varios correos de confirmación dentro de la expiración.

#### Configuración obligatoria

Antes de enviar, `/subscribe` exige:

```text
RESEND_API_KEY
RESEND_AUDIENCE_ID
RESEND_FROM_EMAIL
NEWSLETTER_CONFIRMATION_SECRET
```

Si falta cualquiera, devuelve:

```json
{ "error": "Newsletter service is not configured" }
```

con HTTP `500`, sin llamar a Resend.

No hay valor por defecto para el remitente ni para el secret HMAC. `RESEND_AUDIENCE_ID` se exige aunque `/subscribe` no cree contacto, porque la confirmación posterior no funcionaría sin él.

### Paso 7. Token de confirmación

#### Estructura

Token `payloadB64Url.signatureB64Url`.

Payload JSON mínimo y completo generado por la implementación:

```json
{
  "email": "persona@example.com",
  "exp": 1799999999,
  "purpose": "newsletter_confirmation"
}
```

- `email`: correo normalizado `trim().toLowerCase()`.
- `exp`: timestamp Unix en **segundos**, entero seguro.
- `purpose`: constante `newsletter_confirmation`.
- No se incluye `iat`.
- No se incluye `jti`.
- No se incluye `source`.
- No se incluye versión de condiciones.
- No se incluye nombre.
- No se incluye timestamp textual ISO; `exp` es la expiración.
- `exp = floor(Date.now() / 1000) + expiresInSeconds`.

Base64URL:

- Sin `=`.
- `+` → `-`.
- `/` → `_`.
- Se firma el string `payloadB64Url`, no el JSON original byte a byte.
- Payload JSON generado por el worker.
- Firma HMAC-SHA256.
- Firma Base64URL sin `=`.
- Secret `NEWSLETTER_CONFIRMATION_SECRET`.
- Secret `.trim()`.
- Web Crypto `crypto.subtle`.
- Algoritmo `{ name: 'HMAC', hash: 'SHA-256' }`.
- `crypto.subtle.sign('HMAC', key, payloadB64Url bytes)`.
- `crypto.subtle.verify('HMAC', key, signature, payloadB64Url bytes)`, verificación criptográfica, no comparación con `===`.
- `secret`, `purpose`, `email`, `exp`, `token` no se registran en logs por esta implementación.

#### Caducidad

Variable opcional:

```text
CONFIRMATION_TTL_SECONDS
```

- Debe ser entero seguro positivo.
- Valor por defecto: **86.400 segundos** = **24 horas**.
- Valor inválido, `0`, negativo o vacío hace usar el valor por defecto.
- El token se rechaza cuando `exp <= nowSeconds`.
- No se implementa renovación automática.
- No se implementa lista de revocación.
- No se implementa one-time-use.
- Un token sigue siendo reutilizable antes de `exp` si la firma, purpose y payload siguen siendo válidos.
- La idempotencia reduce efectos al repetir la confirmación si el contacto ya está `unsubscribed=false`.
- Repetir un token después de una baja puede volver a poner `unsubscribed=false`, porque no hay revocación de token ni registro de consumo. Este escenario depende del estado externo de Resend.
- Rotar `NEWSLETTER_CONFIRMATION_SECRET` invalida tokens pendientes firmados con la clave anterior; no hay `kid` ni rotación por key id.

### Paso 8. Enlace de confirmación

Construcción:

```ts
new URL('/confirm', base).searchParams.set('token', token)
```

`base`:

1. `PUBLIC_WORKER_URL`, opcional, si está configurada; o
2. `new URL(request.url).origin`.

Enlace resultante conceptual:

```text
https://newsletter-api.el-panorama-noticias.workers.dev/confirm?token=...
```

- `PUBLIC_WORKER_URL`, si se usa, debe ser el origen/base del worker; `/confirm` se coloca en la raíz.
- No debe contener `/subscribe`, salvo que se quiera sustituir el path; lo correcto es indicar el origen o la propia URL `/confirm`.
- `PUBLIC_WORKER_URL` no se exige si el worker puede usar el origen de la petición.
- El query param `token` se codifica con `URLSearchParams`.
- La URL `/confirm` no incluye `email` por separado; el correo va firmado dentro del token.
- No se añade `source`, `consent`, `conditionsVersion`, `iat`, `jti` ni `returnTo`.
- No hay enlace `unsubscribe`.
- No hay enlace de reemisión automático; la página de error pide solicitar uno nuevo.

### Paso 9. Correo de confirmación

`confirmationEmail(confirmationUrl, expiresInSeconds)`

Correo enviado con:

```ts
{
  from: RESEND_FROM_EMAIL,
  to: normalizedEmail,
  subject: 'Confirma tu suscripción a El Panoramax',
  html,
  text,
}
```

El nombre exacto del secret es:

```text
RESEND_FROM_EMAIL
```

Remitente:

- `RESEND_FROM_EMAIL`.
- Puede ser `correo@dominio.es` o `El Panoramax <correo@dominio.es>`.
- No hay `RESEND_FROM_NAME` separado.
- No hay `replyTo`.
- No hay CC/BCC.
- No hay attachments.
- No hay tag/metadata.
- No hay `List-Unsubscribe`.
- No hay `List-Unsubscribe-Post`.
- No hay enlace a condiciones dentro del correo.
- No hay nombre de la persona.
- No hay `source` registrado en el contacto.

Contenido texto plano actual:

```text
Has solicitado recibir la newsletter de El Panoramax.

Confirma tu suscripción abriendo este enlace:
[URL de confirmación]

Este enlace caduca en N segundos.
Si no has solicitado esta suscripción, puedes ignorar este correo.
```

Contenido HTML actual:

```html
<p>Has solicitado recibir la newsletter de El Panoramax.</p>
<p><a href="[URL escapada]">Confirmar suscripción</a></p>
<p>Este enlace caduca en N segundos.</p>
<p>Si no has solicitado esta suscripción, puedes ignorar este correo.</p>
```

- La URL se escapa con `escapeHtml`.
- `&`, `<`, `>`, `"`, `'` se escapan en HTML.
- El enlace texto plano no necesita escapado HTML.
- La duración actual se expresa en **segundos**, no en horas ni días.
- Con el TTL por defecto dirá `86400 segundos`.
- No hay plantilla HTML de marca, logo, estilos inline, firma, dirección postal, privacy link, `Reply-To`, soporte ni versión de condiciones.
- El correo es un correo transaccional de confirmación, no se añade el contacto a Resend antes de enviarlo.
- Si `resend.emails.send` devuelve `error`, responde `502 Confirmation email failed`.
- Si `resend.emails.send` lanza excepción, el `catch` responde `500 Internal server error`.
- En caso de error al enviar no se crea contacto por esta ruta.
- Si el correo fue aceptado por Resend pero no llega por problemas externos, el worker no puede saberlo; no hay webhook de bounce/delivery.

#### Respuesta `POST /subscribe`

HTTP `200`:

```json
{
  "success": true,
  "status": "confirmation_required"
}
```

Importante:

- `success: true` significa que la petición inicial ha sido aceptada, no que el contacto esté confirmado.
- `status` actual es `confirmation_required`.
- El frontend solo comprueba `response.ok`; no inspecciona `status`.
- El mensaje actual en `NewsletterDialog` dice **“Solicitud recibida”** y:

```text
Solicitud enviada correctamente. Revisa tu correo si se requiere confirmación para completar la suscripción.
```

- El servidor actual siempre requiere confirmación en este flujo, pero el copy del frontend dice “si se requiere confirmación”, no “se ha confirmado”.
- El copy podría mejorarse para decir explícitamente que se ha enviado un correo de confirmación y que hay que pulsar el enlace.
- La pantalla `success` inicial no es la pantalla `/confirm`; la confirmación final la renderiza el worker.

### Paso 10. Pulsar el enlace

La persona abre `GET /confirm?token=...`, normalmente desde el correo.

No hay checkbox adicional en `/confirm`. No se pide volver a aceptar condiciones en la página web. La verificación del correo se combina con el consentimiento inicial del formulario, pero **no se persiste evidencia del consentimiento inicial en el token**.

Si `GET /confirm` recibe otro método, responde `405`.

No se exige `Origin` permitido para `/confirm`, porque normalmente el correo abre una navegación sin `Origin` o con un `Origin` no permitido; la autorización se basa en la firma del token. `/confirm` no usa `originIsAllowed`. Los headers CORS se incluyen pero no son necesarios para una navegación normal.

### Paso 11. Verificación server-side

`verifyConfirmationToken(token, secret, nowSeconds = now)`.

Comprobaciones en orden:

1. `token` es string no vacío.
2. `secret` es string no vacío.
3. Exactamente dos partes no vacías separadas por `.`.
4. `signatureB64Url` tiene caracteres Base64URL válidos.
5. Firma HMAC-SHA256 válida sobre `payloadB64Url`.
6. `payloadB64Url` se decodifica y se parsea como JSON.
7. Payload es objeto no nulo y no array.
8. `payload.purpose === 'newsletter_confirmation'`.
9. `payload.exp` es entero seguro.
10. `payload.email` es string.
11. `payload.email` ya está normalizado.
12. `payload.email` es un correo válido.
13. `payload.exp > nowSeconds`.

Resultados:

```ts
{ ok: true, email }
{ ok: false, reason: 'invalid' }
{ ok: false, reason: 'expired' }
```

- Token malformado, payload inválido, firma incorrecta, payload manipulado, correo inválido, purpose incorrecto, exp incorrecto, firma generada con otro secret → `invalid`.
- Firma, purpose, payload y correo válidos pero `exp` pasado → `expired`.
- Errores inesperados se capturan y devuelven `invalid`.
- No se revela al usuario si falló firma, purpose, correo, formato u otra causa; `invalid` y `expired` tienen páginas distintas.
- Si `exp` es inválido, no se interpreta como `expired`, sino `invalid`.
- Si `purpose` es incorrecto, no se comprueba `exp` como condición de éxito.
- Si la firma no es válida, no se procesa el payload.
- No se permite `purpose` alternativo.
- No se verifica `iat`, `nbf`, `iss`, `aud`, `sub`, `jti`, `kid`, `source`, `conditionsVersion`, `consentAt`, ni `email_verified`.
- No se verifica `exp` contra una fecha `iat`, ni una expiración mínima/máxima en `verifyConfirmationToken`.
- No se aplica margen de reloj / leeway; se usa `floor(Date.now()/1000)`.
- No se normaliza `secret` aparte de `.trim()`; los espacios internos forman parte de la clave.
- La secret no se revela en páginas ni errores.

### Paso 12. Contacto en Resend

Configuración obligatoria:

```text
RESEND_API_KEY
RESEND_AUDIENCE_ID
```

`audienceId` se pasa al SDK. Nombre interno `RESEND_AUDIENCE_ID`. El correo pasado a Resend es `verification.email`, normalizado y previamente verificado.

`ensureContactConfirmed(resend, email, audienceId)`:

#### Contacto inexistente

1. `resend.contacts.get({ email, audienceId })`.
2. `data === null`, `data` ausente, o `error.name === 'not_found'`.
3. `resend.contacts.create({
     email,
     audienceId,
     unsubscribed: false,
   })`.
4. `created.error` ausente/null → éxito.

#### Contacto existente y confirmado

1. `existing.data` existe.
2. `existing.data.unsubscribed === false`.
3. No se llama a `contacts.create`.
4. No se cambian nombre, apellidos, propiedades, consentimiento ni preferencias.
5. Se responde con éxito.

#### Contacto existente pero `unsubscribed`

1. `existing.data.unsubscribed === true`.
2. `resend.contacts.update({
     email,
     audienceId,
     unsubscribed: false,
   })`.
3. `updated.error` ausente/null → éxito.
4. No se crea un contacto duplicado.
5. No se verifica una nueva versión de condiciones; la verificación es la validez del token.

#### Otros errores

- `existing.error` con nombre distinto de `not_found` → no se intenta crear; respuesta de error.
- Error en `contacts.create` → respuesta `502`.
- Error en `contacts.update` → respuesta `502`.
- Excepción lanzada → respuesta `500`.
- El `error.message`, `error.name`, `statusCode`, headers y detalles del proveedor no se devuelven ni se imprimen.
- No se revelan al usuario `invalid_api_key`, `validation_error`, supresiones, duplicados, cuotas, bounces ni detalles de Resend.
- No se implementa recuperación específica si `contacts.create` falla por duplicado en una carrera concurrente.
- No se implementa reintento.
- No se implementa locking / atomic check-and-create.
- No se implementa transacción.
- No se añade `firstName`, `lastName`, `properties`, `segments`, `topics`, `source`, `consent`, `consentAt`, `conditionsVersion`, `ip`, `userAgent`, `createdAt`, `confirmedAt`.
- No se elimina la condición `unsubscribed` de contactos anteriores antes de la confirmación.
- No se comprueba `unsubscribed` antes de emitir el token; solo se evalúa al confirmar.
- No se comprueba si el contacto ya está suscrito antes de enviar el correo.
- No se preserva una baja anterior salvo que se pulse un enlace válido, que activa la reactivación implementada.

### Paso 13. Página final

Renderizador `renderConfirmationPage`.

Éxito:

```html
<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Suscripción confirmada</title>
  </head>
  <body>
    <main>
      <h1>Suscripción confirmada</h1>
      <p role="status">Tu suscripción a El Panoramax se ha confirmado correctamente</p>
    </main>
  </body>
</html>
```

Mensaje exacto solicitado:

```text
Tu suscripción a El Panoramax se ha confirmado correctamente
```

- No tiene punto final.
- `Content-Type: text/html; charset=utf-8`.
- HTTP `200`.
- No hace `redirect` a GitHub Pages.
- No necesita ruta React `/confirm`.
- No se añade checkbox, botón, formulario ni acción adicional.
- No se muestra correo, token ni datos personales.
- `role="status"` en éxito; `role="alert"` en error.
- `lang="es"`.
- `meta name="robots" content="noindex"`.
- `Cache-Control: no-store`.
- `Referrer-Policy: no-referrer`.
- `X-Content-Type-Options: nosniff`.
- `Content-Security-Policy: default-src 'none'; base-uri 'none'; form-action 'none'`.
- HTML title, message se escapan con `escapeHtml`; los mensajes usados son internos.
- No hay CSS externo; la página es HTML simple, pero responsive básica con `viewport`.
- No hay acceso a `VITE_CONDITIONS_URL`, marca, logo, enlace home ni enlace de baja en esta página.

Páginas de error:

| Situación | Status | Mensaje actual |
|---|---:|---|
| Token ausente, malformado, firma incorrecta, purpose incorrecto, payload inválido | `400` | `El enlace de confirmación no es válido. Solicita uno nuevo.` |
| Token con firma válida pero `exp` pasado | `410` | `El enlace de confirmación ha caducado. Solicita uno nuevo.` |
| `NEWSLETTER_CONFIRMATION_SECRET` no configurado | `500` | `No se ha podido completar la suscripción. Inténtalo de nuevo más tarde.` |
| `RESEND_API_KEY` o `RESEND_AUDIENCE_ID` no configurado | `500` | `No se ha podido completar la suscripción. Inténtalo de nuevo más tarde.` |
| Resend `get/create/update` devuelve `error` | `502` | `No se ha podido completar la suscripción. Solicita un enlace nuevo.` |
| Excepción inesperada | `500` | `No se ha podido completar la suscripción. Inténtalo de nuevo.` |
| Método no `GET` | `405` | `Este enlace solo puede abrirse con GET.` |

No se imprime una causa concreta de Resend. No se emite un correo de “subscription failed”. No se crea contacto si la verificación falla.

### Paso 14. Cierre del diálogo inicial

Cuando `POST /subscribe` responde `2xx`:

- correo limpio;
- condiciones desmarcadas;
- errores limpios;
- `status = 'success'`.
- Se muestra pantalla inicial `success`, no `CONFIRMATION_SUCCESS_MESSAGE`.
- Cerrar ejecuta `dialog.close()`.
- Cancelar y Cerrar no están disponibles mientras `submitting`; en `success` están disponibles.
- Al cerrar, `onClose` devuelve el foco al botón que abrió el diálogo.
- Abrir de nuevo reinicia el formulario.
- En `error`, el correo no se limpia automáticamente y las condiciones permanecen como estaban; `submitError` muestra mensaje genérico.
- Errores de campo `fieldErrors` pueden mostrarse junto al campo; errores de envío `submitError` en bloque separado.
- `fieldErrors` se limpia parcialmente al editar correo o condiciones: se borra `email` o `consent` correspondiente; el resto permanece.
- `submitError` no se limpia automáticamente al editar; se limpia en nuevo envío o apertura.
- `status === 'error'` permanece hasta reintento, apertura o éxito.

---

## 4. Estados y mensajes del frontend

### `Status`

```ts
'idle' | 'submitting' | 'success' | 'error'
```

| Estado | UI |
|---|---|
| `idle` | Formulario disponible; `Unirme`; sin `submitError` visible salvo `submitError` limpio |
| `submitting` | `Enviando…`; controles deshabilitados; `aria-busy`; no se permiten cierres |
| `success` | Pantalla inicial `Solicitud recibida`; botón `Cerrar`; correo/consent limpios |
| `error` | Formulario disponible; `submitError`; `role="alert"`; `Unirme` |

### `NewsletterFieldErrors`

```ts
{
  email?: string;
  consent?: string;
}
```

### Mensajes

```text
Introduce tu correo electrónico.
El correo electrónico es demasiado largo.
Introduce un correo electrónico válido.
Debes aceptar las condiciones para unirte a la newsletter.
Introduce un correo electrónico válido.             [API]
Debes aceptar las condiciones para unirte a la newsletter. [API]
La suscripción no está disponible todavía. Falta conectar el servicio de newsletter.
No se ha podido completar la suscripción. Inténtalo de nuevo.
Solicitud enviada correctamente. Revisa tu correo si se requiere confirmación para completar la suscripción.
```

Mensaje real `API` sin `[API]`. Los `[API]` anteriores solo distinguen origen.

### Accesibilidad actual

- Botón con texto visible **“Recibir newsletter”**.
- `<dialog aria-labelledby="newsletter-dialog-title">`.
- `aria-describedby="newsletter-dialog-description"`.
- `aria-busy`.
- `aria-invalid`.
- `aria-describedby` condicional a ids de error.
- `role="alert"` en errores.
- `role="status"` en pantalla inicial `success`.
- `role="alert"` / `status` en página `/confirm`.
- `<label>` asociado por `htmlFor` / `id`.
- Checkbox con label.
- `autoFocus` en correo.
- Foco restaurado al disparador al cerrar.
- `Escape` no cierra ni cancela mientras `submitting`.
- `onClick` backdrop no cierra mientras `submitting`.
- Botón de cierre `aria-label="Cerrar diálogo"`, contenido `×` `aria-hidden`.
- `rel="noreferrer"` y `target="_blank"` en condiciones.
- `noreferrer` no sustituye legalizar las condiciones.
- Estilos con foco `focus-visible`, hover, disabled.
- Responsive con ancho `min`, `flex-wrap`, `clamp`, `min-height`, `max-height`, tamaños táctiles.
- No se usa emoji para esta funcionalidad.
- No hay test automatizado específico de accesibilidad en este repositorio.

### Estilos

- Botón `.newsletter-toggle`.
- `.newsletter-dialog`, `.newsletter-dialog-inner`, `.newsletter-dialog-header`.
- `.newsletter-form`, `.newsletter-field`, `.newsletter-consent-*`.
- `.newsletter-error`, `.newsletter-submit-error`.
- `.newsletter-actions`, `.newsletter-primary`, `.newsletter-secondary`, `.newsletter-close`.
- `.newsletter-success`.
- Colores propios hardcodeados; no se ha cambiado identidad global.
- Soporte `prefers-reduced-motion`: no se han añadido animaciones que requieran reducir movimiento; hay transiciones breves de color.
- La página `/confirm` renderizada por el worker no carga `NewsletterDialog.css`; es HTML independiente.

---

## 5. Contratos API y respuestas

### `POST /subscribe`

Request:

```json
{
  "email": "persona@example.com",
  "consent": true,
  "source": "home"
}
```

`source` es opcional para el worker aunque el frontend lo envía; actualmente no se usa.

Response `200`:

```json
{
  "success": true,
  "status": "confirmation_required"
}
```

### `POST /subscribe` errores JSON

```json
{ "error": "Invalid JSON" }
{ "error": "Invalid request" }
{ "error": "Invalid email" }
{ "error": "Consent required" }
{ "error": "Too many requests" }
{ "error": "Origin not allowed" }
{ "error": "Method not allowed" }
{ "error": "Newsletter service is not configured" }
{ "error": "Confirmation email failed" }
{ "error": "Internal server error" }
```

`429 Too many requests` puede incluir `Retry-After` (segundos) y se aplica al límite por correo (1 solicitud/24 h con KV).

No hay error JSON `Subscription failed` en la versión actual. No hay `{ "success": false }`; los errores usan `{ "error": "..." }`.

### `OPTIONS /subscribe`

- `204`.
- Sin body.
- `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods`, `Access-Control-Allow-Headers`, `Vary`.
- Si origen no permitido, `403`.
- No se devuelve lista de orígenes permitidos.

### `GET /confirm`

Parámetro:

```text
token
```

- `token` ausente equivale a `''`.
- `token` no se valida como correo; se valida como token firmado.
- No se aceptan tokens por body.
- No se acepta token por `Authorization`.
- No se acepta token por cookie.
- No hay versión `POST /confirm`.
- `Cache-Control: no-store`.
- `Referrer-Policy: no-referrer`.
- `Content-Type: text/html; charset=utf-8`.
- `Content-Security-Policy`.
- `X-Content-Type-Options`.
- No hay JSON `{ success: true }`; el éxito es HTML.
- No hay JSON `{ error: ... }` en errores de `/confirm`; son páginas HTML.

### `/subscribe` vs `/confirm`

```text
POST /subscribe
  └─ envía confirmación
       └─ no crea contacto

GET /confirm?token=...
  └─ verifica token
       └─ crea contacto / reactiva contacto
            └─ muestra confirmación
```

---

## 6. Configuración

### Secrets obligatorios del worker

| Variable | Dónde vive | Requerida | Función |
|---|---|---|---|
| `RESEND_API_KEY` | Cloudflare secret; GitHub Actions `RESEND_API_KEY` | Sí | API key server-side de Resend |
| `RESEND_AUDIENCE_ID` | Cloudflare secret; GitHub Actions `RESEND_AUDIENCE_ID` | Sí | Audience/Segment id; pasado como `audienceId` legacy |
| `RESEND_FROM_EMAIL` | Cloudflare secret; GitHub Actions `RESEND_FROM_EMAIL` | Sí | `from`, p. ej. `El Panoramax <newsletter@tu-dominio.es>` |
| `NEWSLETTER_CONFIRMATION_SECRET` | Cloudflare secret; GitHub Actions `NEWSLETTER_CONFIRMATION_SECRET` | Sí | Clave secreta HMAC-SHA256; generar valor aleatorio robusto; no reutilizar `RESEND_API_KEY` |
| `CLOUDFLARE_API_TOKEN` | GitHub Actions secret; local si se usa Wrangler | Sí para despliegue | Autenticación Cloudflare; no es env del worker |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secret; local si se usa Wrangler | Sí para despliegue | Cuenta Cloudflare; no es env del worker |

### `ALLOWED_ORIGIN`

- Worker var en `wrangler.toml`.
- Lista separada por comas.
- Actual `https://alfesito.github.io`.
- Debe incluir origen scheme + host + port, no path.
- Origen de producción actual `https://elpanoramax.com`.
- App path `/El-Panorama` no se incluye en `Origin`.
- Local `http://localhost:5173` debe añadirse para probar `/subscribe`.
- No se incluye `https://alfesito.github.io/El-Panorama` porque `Origin` no lleva path.
- Si está vacío, peticiones con `Origin` de navegador se rechazan; clientes sin `Origin` se permiten.

### Opcionales

| Variable | Función | Default / notas |
|---|---|---|
| `PUBLIC_WORKER_URL` | Base para construir `/confirm` | Si falta, `request.url` origin; no es secret |
| `CONFIRMATION_TTL_SECONDS` | Expiración del token | `86400`; entero seguro positivo; inválido usa default |
| `VITE_NEWSLETTER_API_URL` | Endpoint `/subscribe` del frontend | GitHub Pages fallback actual `https://newsletter-api.el-panorama-noticias.workers.dev/subscribe`; puede sobreescribirse con repository var |
| `VITE_CONDITIONS_URL` | Enlace a condiciones | Vacío; no se muestra enlace si falta; la condición aceptada no registra versión |

### `.env` local

Raíz `.env`, ignorado por Git.

Ejemplo sin valores reales:

```text
VITE_NEWSLETTER_API_URL=https://newsletter-api.el-panorama-noticias.workers.dev/subscribe
VITE_CONDITIONS_URL=https://alfesito.github.io/El-Panorama/condiciones

RESEND_API_KEY=...
RESEND_AUDIENCE_ID=...
RESEND_FROM_EMAIL=El Panoramax <newsletter@tu-dominio.es>
NEWSLETTER_CONFIRMATION_SECRET=...
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ACCOUNT_ID=...
PUBLIC_WORKER_URL=https://newsletter-api.el-panorama-noticias.workers.dev
CONFIRMATION_TTL_SECONDS=86400
ALLOWED_ORIGIN=https://alfesito.github.io,http://localhost:5173
```

`ALLOWED_ORIGIN` no se lee de `.env` por Vite; se pasa a Wrangler/Cloudflare o se edita `src/newsletter/worker/wrangler.toml`. `NEWSLETTER_RATE_LIMIT_KV` requiere un namespace KV creado en Cloudflare y su `id` configurado en `wrangler.toml`. `PUBLIC_WORKER_URL`, `CONFIRMATION_TTL_SECONDS`, `RESEND_*`, `NEWSLETTER_*`, `CLOUDFLARE_*` no son `VITE_*`. `.env` local no configura automáticamente GitHub Actions, Cloudflare Pages ni secrets remotos.

Para inspeccionar secrets sin mostrar valores:

```bash
cd src/newsletter/worker
npx wrangler secret list --env-file ../../../.env
```

Para inyectar un secret, usar el mecanismo de Cloudflare o GitHub Actions; no incluirlo en el repo. En GitHub Actions, si se usa `wrangler-action`, un secret de repositorio no basta: debe referenciarse en `secrets` y `env`, como hace el workflow.

---

## 7. Condiciones, datos, privacidad y consentimiento

### Datos que recibe el frontend

- `email`.
- `consent`.
- `source` fijo `home`.
- Ningún otro dato de perfil.
- `acceptedConditions` solo refleja el checkbox; no contiene texto de condiciones.

### Datos que envía `/subscribe`

- `email`.
- `consent`.
- `source`.
- `Content-Type`.
- `Accept`.
- `Origin` lo añade el navegador.
- No cookies, `credentials: 'omit'`.

### Datos dentro del token

- `email`.
- `exp`.
- `purpose`.
- Firma HMAC.
- No se cifra el payload; Base64URL no es cifrado. Una persona que recibe el enlace puede decodificar payload y ver su correo y expiración, pero no puede alterarlo sin invalidar la firma.
- El token viaja en query string.

### Datos en Resend

Contacto nuevo:

```ts
{
  email,
  audienceId,
  unsubscribed: false,
}
```

Contacto reactivado:

```ts
{
  email,
  audienceId,
  unsubscribed: false,
}
```

Contacto existente no `unsubscribed` no se modifica. No se añaden otros campos.

Correo:

- `from`.
- `to`.
- `subject`.
- `html`.
- `text`.
- No se añade `source` al contacto.
- No se registra `conditionsVersion`.
- No se registra `consentAt`.
- No se registra qué texto de condiciones se mostró ni qué versión se aceptó.
- No se guarda evidencia de consentimiento en este repositorio.
- No se guarda IP o user agent.
- No hay audit log propio.
- No hay política de retención implementada.
- No hay cifrado adicional propio; depende de Cloudflare, Resend, TLS, GitHub secrets y configuración legal.

### Condiciones y privacidad pendientes

- `VITE_CONDITIONS_URL`, si se usa, debe enlazar a condiciones publicadas y versionadas.
- `conditionsVersion` no se pide, no se muestra versión concreta y no se firma en token.
- Privacy policy, responsable, finalidad, retention, derechos, comunicaciones, DMARC/unsubscribe y base jurídica requieren revisión legal.
- Registro de consentimiento permanente no implementado.
- Versión de condiciones no implementada.
- `conditionsUrl` no se incluye en token ni contacto.
- `source` no se incluye en contacto ni token.
- No hay checkbox separado para privacidad vs condiciones; solo condiciones newsletter.

---

## 8. CORS, seguridad y abuso

### Lo implementado

- Validación server-side independiente del frontend.
- Normalización de correo.
- `consent === true`.
- Email max length.
- Payload shape checks.
- `Origin` allowlist para `/subscribe`.
- CORS restringido.
- No secrets en navegador.
- No `VITE_RESEND_*`.
- No `VITE_CLOUDFLARE_*`.
- HMAC-SHA256.
- Firma de `email`, `exp`, `purpose`.
- Purpose específico `newsletter_confirmation`.
- Expiration.
- `crypto.subtle.verify`.
- Token no permite alterar correo sin invalidar firma.
- Token no permite cambiar `purpose` sin invalidar firma.
- Token no permite extender `exp` sin invalidar firma.
- Rechazo de payload manipulado, token truncado, token extra, base64url inválido.
- Safe errors sin detalles internos.
- No provider error leakage.
- HTML escaping.
- `Cache-Control: no-store`.
- `Referrer-Policy: no-referrer`.
- `X-Content-Type-Options`.
- `Content-Security-Policy`.
- `noindex`.
- No se imprime correo, token ni secret en páginas de confirmación.
- Confirmation email says to ignore if not requested.
- Contacto no se crea si token no verifica.
- Confirmation `GET` no usa `Origin`; la autorización es la firma.
- Crear contacto requiere `RESEND_API_KEY`, `RESEND_AUDIENCE_ID`.
- Contacto `unsubscribed` no se borra ni se recrea innecesariamente.

### Limitaciones / pendientes

- **Rate limiting parcialmente implementado.** En `POST /subscribe` hay límite por correo normalizado: **1 solicitud cada 24 h** con Cloudflare KV (`NEWSLETTER_RATE_LIMIT_KV`). Excederlo devuelve `429 Too many requests` con `Retry-After`. No hay límite por IP ni límites específicos en `GET /confirm`; aún es posible repetir confirmaciones inválidas/expiradas según el flujo actual.
- **Single-use no implementado.** No hay `jti`, nonce, KV/D1/Durable Objects, invalidación, consumo atómico ni registro de tokens usados.
- **Replay protection no implementado.** Dentro de `exp`, la firma sigue siendo válida. La idempotencia solo evita algunos efectos duplicados, no todos los escenarios de replay.
- **Concurrency no implementado.** Dos `/confirm` simultáneos pueden hacer `get` antes de que el otro haya `create`; un `create` duplicado puede fallar. No hay locking atómico.
- **Reissue flow no implementado.** Una página de expirado no emite un nuevo token; pide volver a solicitar.
- **Revocation no implementado.** Un token emitido no puede revocarse individualmente antes de `exp`. Rotar `NEWSLETTER_CONFIRMATION_SECRET` invalida todos los pendientes, pero no tiene `kid`.
- **Secret rotation sin `kid`.** No se puede mantener clave antigua y nueva aceptando tokens pendientes durante una rotación, salvo implementar `kid` y selección de clave.
- **Scanner prefetch no protegido.** `GET /confirm` ejecuta la verificación y crea/reactiva contacto si token válido. Un antivirus, preview o bot que abra el enlace podría confirmar antes que la persona. Un diseño más robusto sería `GET` con intersticio + `POST /confirm` explícito.
- **Single-use + prefetch.** Si se implementa one-time-use, conviene combinar con intersticio `GET` + `POST`, para no consumir el token por prefetch.
- **No CSRF token** en `/subscribe`; `Origin` se comprueba, pero no hay token anti-CSRF propio. `credentials:'omit'` reduce exposición, pero no sustituye evaluación completa.
- **No re-check `unsubscribed` antes de enviar**, solo al confirmar.
- **No suppression checks.** No se consulta lista de rebotes, spam complaints, suppressions ni `unsubscribed` antes de enviar correo; eso puede gestionar Resend, pero no hay comprobación propia.
- **No `List-Unsubscribe`.** El correo de confirmación no incluye cabecera de baja; esto no equivale a baja de newsletter confirmada. Hay que distinguir confirmation email vs comunicaciones posteriores.
- **No PII scrubbing propio** en logs externos. Cloudflare / Resend pueden tener logs propios; hay que revisar retención, acceso y tratamiento. Esta implementación no imprime token/email, pero la URL `/confirm?token=...` contiene datos en query que podrían quedar en logs de proxies o proveedores.
- **Token en URL query.** Mitigado con `Referrer-Policy`, `Cache-Control`, `noindex`, `no-store`, pero no elimina logs propios. Alternativa avanzada: enlace con token de un solo uso + POST, rotación y logs scrubbed; o enlace sin token + código corto verificado por POST.
- **No HSTS** añadido por este worker; depende de Cloudflare / dominio.
- **No secret strength check.** Se comprueba no vacío, pero no longitud, entropía, formato hex/base64 ni que no coincida con `RESEND_API_KEY`.
- **No maximum `exp`.** `exp` debe ser entero seguro y futuro; no se rechaza por exp demasiado lejano, aunque tokens generados por el worker usan `CONFIRMATION_TTL_SECONDS`.
- **No `iat`.** No se registra momento de emisión ni se limita `exp - iat`.
- **No clock skew margin.**
- **No `iss` / `aud`.** Aunque `purpose` acota uso, no hay `aud` worker específico ni `iss`.
- **No consent replay binding.** El token prueba correo + consentimiento inicial en este flujo solo indirectamente; no contiene `conditionsVersion`, `conditionsUrl`, `consentAt`, `source`, `iat`, `jti`.
- **No `Content-Type` check** en `/subscribe`; `request.json()` falla si no es JSON, pero no se exige `Content-Type: application/json`.
- **No body size limit** propio.
- **No sanitization de correo** más allá de validación; no se intenta corregir direcciones.
- **No internationalized emails**; patrón simple no valida todo lo permitido por RFC ni correos internacionalizados.
- **No `Origin` check** en `/confirm`, por diseño; depende de token firmado.
- **No nonce in confirmation page.** CSP actual `default-src 'none'` permite no scripts/estilos; no hace falta nonce en la página simple.
- **No HSTS `Strict-Transport-Security`** propio.
- **No `X-Frame-Options`.** CSP actual no incluye `frame-ancestors`. Podría añadirse para evitar embedding de la página de confirmación.
- **No `Permissions-Policy`.**

---

## 9. Errores `/subscribe`

### `400 Invalid JSON`

Body no se puede `request.json()`.

### `400 Invalid request`

Payload no es objeto, es `null`, es array, o no cumple forma.

### `400 Invalid email`

Correo ausente, no string, vacío, >320, no patrón, o espacios no válidos tras normalización.

### `400 Consent required`

`consent` no es `true`.

### `403 Origin not allowed`

`Origin` presente y no está en `ALLOWED_ORIGIN`. `OPTIONS` y `POST` se rechazan. `/confirm` no usa esta comprobación.

### `405 Method not allowed`

Método no `POST` en `/subscribe`, salvo `OPTIONS`, que devuelve `204` si origen permitido.

### `500 Newsletter service is not configured`

Falta `RESEND_API_KEY`, `RESEND_AUDIENCE_ID`, `RESEND_FROM_EMAIL`, `NEWSLETTER_CONFIRMATION_SECRET`, o valor vacío / no string.

### `502 Confirmation email failed`

Resend `emails.send` devuelve `error`. No contacto creado por esta ruta. Detalles no revelados.

### `500 Internal server error`

Fallo inesperado generando token, construyendo URL, leyendo `PUBLIC_WORKER_URL`, creando cliente Resend, llamando Resend, o excepción no controlada. Detalles no revelados.

### Frontend mapping

- Cualquier `response.ok === false`.
- Cualquier `fetch` rejection.
- Cualquier excepción no `NewsletterUnavailableError`.
- `getNewsletterErrorMessage(error)` devuelve `No se ha podido completar la suscripción. Inténtalo de nuevo.`, salvo `NewsletterUnavailableError`, cuyo mensaje se muestra.
- No se muestra `error` JSON del worker.

---

## 10. Errores `/confirm`

### `400`

Token ausente, malformado, firma incorrecta, payload inválido, correo inválido, purpose incorrecto, `exp` inválido, o `exp` no verificable. `invalid`.

### `410`

Token bien firmado, purpose correcto, payload válido, pero `exp <= now`. `expired`.

### `500`

`NEWSLETTER_CONFIRMATION_SECRET`, `RESEND_API_KEY`, `RESEND_AUDIENCE_ID`, o excepción inesperada. Mensaje interno no revelado.

### `502`

Resend `contacts.get`, `contacts.create`, `contacts.update`, o `contacts.create` devuelve `error`. Mensaje interno no revelado.

### `405`

Método distinto de `GET`.

### `404`

Ruta distinta de `/subscribe`, `/confirm`, o `/subscribe` `OPTIONS` no aplica; `/subscribe` `OPTIONS` solo en `/subscribe`.

---

## 11. Pruebas actuales

### Worker

```bash
cd src/newsletter/worker
npm test
```

Estado verificado: **30 pruebas, 30 pasan**.

Cobertura actual:

- `OPTIONS` CORS.
- Origen no permitido.
- rutas 404.
- JSON inválido.
- JSON no objeto.
- correo inválido.
- lista de correos inválidos.
- `consent` ausente, `false`, `"true"`, `1`, `null`, etc.
- consentimiento requerido.
- `consent === true`.
- configuración faltante.
- `RESEND_API_KEY`.
- `RESEND_AUDIENCE_ID`.
- `RESEND_FROM_EMAIL`.
- `NEWSLETTER_CONFIRMATION_SECRET`.
- límite por email (1/24 h) en `POST /subscribe` con KV simulado en tests;
- `POST /subscribe` no crea contacto.
- `POST /subscribe` envía correo.
- `from`, `to`, `subject`, `html`, `text`.
- enlace `/confirm`.
- `confirmationUrl`.
- `source` se puede recibir pero no afecta test de contacto.
- respuesta `confirmation_required`.
- payload token `email`, `exp`, `purpose`.
- `purpose = newsletter_confirmation`.
- `email` normalizado.
- `exp`.
- firma HMAC-SHA256 verificada independientemente con Node `crypto.createHmac`.
- Base64URL.
- firma inválida.
- secret incorrecto.
- payload alterado.
- `purpose` incorrecto con HMAC válida.
- token expirado.
- token malformado.
- `GET /confirm` invalid.
- `GET /confirm` purpose incorrecto.
- `GET /confirm` expired.
- no Resend si token invalid.
- creación normalizada.
- `unsubscribed: false`.
- `audienceId`.
- URL Resend `/audiences/{id}/contacts`.
- `Authorization`.
- `Content-Type`.
- no `/emails` en `/confirm`.
- no contacto si fallo `POST /subscribe`.
- contacto existente no `unsubscribed`.
- contacto existente `unsubscribed` reactivado.
- no `PATCH` si no hace falta.
- `unsubscribed` update.
- `contacts.create` error.
- `contacts.get` `not_found`.
- error Resend `/subscribe`.
- error de red `/subscribe`.
- error Resend `/confirm`.
- error de red `/confirm`.
- no filtrar `Sensitive provider detail`, `invalid_api_key`, `test-api-key`, `Sensitive network detail`.
- no mensaje success en error.
- `Cache-Control`.
- `Referrer-Policy`.
- `Content-Type`.
- `Access-Control-Allow-Origin`.
- mensaje success exacto.
- `role` no testeado explícitamente, pero HTML lo incluye.
- `405 /confirm`.
- `405 /subscribe`.
- `OPTIONS`.
- `HEAD` no testeado; `/subscribe HEAD` → 405.
- confirmation secret missing.
- `POST /confirm` → 405; no se rechaza por origen.

### Root

```bash
npm run build
npm run lint
```

Verificado en el estado de implementación actual. No hay test runner frontend configurado en `package.json`. No hay tests específicos de `NewsletterDialog`, `newsletterApi`, `newsletterValidation`, CSS ni accesibilidad automática.

### Cloudflare

```bash
cd src/newsletter/worker
npx wrangler deploy --dry-run
```

Verificado que el worker puede empaquetarse. No implica secrets ni despliegue. Para ver secrets sin valores:

```bash
npx wrangler secret list --env-file ../../../.env
```

### No verificado con servicios reales

- No hay correo real enviado.
- No hay confirmación real recibida.
- No hay contacto real creado.
- No hay contacto real reactivado.
- No hay dominio verificado comprobado como parte de esta documentación.
- No hay test de DNS.
- No hay test de Resend API key remoto.
- No hay test de audience/segment remoto.
- No hay test con Resend test sender contra bandeja permitida.
- No hay test con destinatario arbitrario en dominio verificado.
- No hay test de GitHub Actions remoto.
- No hay test de Cloudflare deploy remoto.
- No hay test de email scanner prefetch.
- No hay test de entrega, bounce, spam, DMARC, SPF o DKIM.
- No hay test e2e navegador.
- No hay test responsive automatizado ni screenshots.
- No hay test de lectura por lector de pantalla.

---

## 12. Tareas pendientes para ponerla en producción

### P0. Requisitos imprescindibles

1. **Desplegar worker actualizado** a Cloudflare, no solo tenerlo en Git.
2. Crear en Cloudflare un namespace **KV** (por ejemplo `newsletter-rate-limit`) y configurar en `src/newsletter/worker/wrangler.toml` el `id` de `[[kv_namespaces]]` con `binding = "NEWSLETTER_RATE_LIMIT_KV"`.
3. Configurar en Cloudflare secrets:
   - `RESEND_API_KEY`
   - `RESEND_AUDIENCE_ID`
   - `RESEND_FROM_EMAIL`
   - `NEWSLETTER_CONFIRMATION_SECRET`
4. Confirmar que GitHub Actions secrets tienen los mismos valores correctos:
   - `RESEND_API_KEY`
   - `RESEND_AUDIENCE_ID`
   - `RESEND_FROM_EMAIL`
   - `NEWSLETTER_CONFIRMATION_SECRET`
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
5. Confirmar workflow `Deploy Newsletter API` ejecutado correctamente.
6. Confirmar `RESEND_API_KEY` válido y permisos de **sending emails** + **contacts**.
7. Confirmar `RESEND_AUDIENCE_ID`: audiencia o segmento existente y correcto; verificar `audienceId` legacy vs `segments`.
8. **Verificar dominio propio en Resend.**
   - Ejemplo conceptual `newsletter@tu-dominio.es`.
   - No usar `onboarding@resend.dev` para destinatarios arbitrarios.
   - No asumir que `El Panoramax <...>` verifica el dominio.
   - Añadir registros DNS solicitados por Resend.
   - **SPF**.
   - **DKIM**.
   - **DMARC**, recomendable.
   - Confirmar remitente autorizado.
9. Reemplazar `RESEND_FROM_EMAIL=El Panoramax <onboarding@resend.dev>`, si es el valor actual, por sender verificado. **No incluir valores reales en commits.**
10. Confirmar `ALLOWED_ORIGIN` contiene `https://alfesito.github.io`.
   - No incluir path `/El-Panorama`.
   - Añadir `http://localhost:5173` solo para desarrollo.
   - Confirmar que el Origin real del sitio coincide exactamente scheme + host.
11. Confirmar `VITE_NEWSLETTER_API_URL` apunta a:
    ```text
    https://newsletter-api.el-panorama-noticias.workers.dev/subscribe
    ```
    no a `/`, `/confirm`, otro dominio o URL antigua.
12. Confirmar `PUBLIC_WORKER_URL`, si se define, apunta al origen correcto `https://newsletter-api.el-panorama-noticias.workers.dev`, no a `/subscribe`.
13. Reconstruir y redesplegar frontend GitHub Pages si se cambia `VITE_*`.
14. Probar desde GitHub Pages, no desde local, si `ALLOWED_ORIGIN` no incluye local.
15. Usar una bandeja independiente de prueba.
16. Enviar formulario real con correo de prueba + condiciones.
17. Confirmar `POST /subscribe` `200 status=confirmation_required`.
18. Confirmar correo recibido.
19. Confirmar remitente, asunto, HTML, texto, enlace y caducidad.
20. Confirmar que **no** se ha creado contacto antes del click.
21. Pulsar enlace.
22. Confirmar `GET /confirm` `200`.
23. Confirmar mensaje exacto **“Tu suscripción a El Panoramax se ha confirmado correctamente”**.
24. Confirmar contacto en Resend `unsubscribed=false`.
25. Confirmar audience/segmento correcto.
26. Repetir click para verificar idempotencia.
27. Probar correo ya `unsubscribed` si se quiere verificar reactivación.
28. Probar token inválido, token manipulado, token expirado, purpose incorrecto, purpose/firma generada con otro secret, token reutilizado y token antes/después de `exp`.
29. Revisar logs Cloudflare y Resend sin imprimir secretos.
30. Revisar `Response body` + `status` en Network si hay error.

### P0. Mensajes de error mejorables

- El frontend muestra un mensaje genérico, no la causa del worker.
- `subscribeToNewsletter` no lee body `{ error }`.
- `POST /subscribe` puede devolver `Invalid email`, `Consent required`, `Origin not allowed`, `Newsletter service is not configured`, `Confirmation email failed`, `Internal server error`, pero la UI no los muestra.
- Añadir `response.status`, `response.json()` seguro y `code`, sin filtrar secretos internos.
- Distinguir error de red, CORS, `Origin`, configuración, Resend send, correo inválido, rate limit.
- Mensajes específicos accionables por campo.
- Retry solo cuando sea seguro; `POST /subscribe` puede reenviar correo.

### P1. Copy / UX pendiente

1. Cambiar pantalla `success` inicial para decir explícitamente:
   - “Te hemos enviado un correo de confirmación.”
   - “Pulsa el enlace del correo para completar la suscripción.”
   - “Revisa spam / correo no deseado.”
   - caducidad del enlace, si se quiere.
2. No decir solo “Si se requiere confirmación” cuando el servidor siempre la requiere.
3. No mostrar `Solicitud recibida` como si ya estuviera suscrito.
4. Mantener final `/confirm` exacto.
5. Añadir enlace `/confirm` no; la confirmación viene por email.
6. Añadir “Solicitar nuevo enlace” desde página expirado/no válida.
7. Permitir reenviar correo desde error `Confirmation email failed`.
8. Mostrar estado pending antes de confirmación en la pantalla inicial.
9. Confirmar condiciones URL y versión de condiciones.
10. Revisar texto con equipo legal/editorial.
11. Revisar texto `Acepto las condiciones para recibir la newsletter.`.
12. Revisar claim **“newsletter”** frente a implementación actual, que solo confirma contacto; el envío diario no está implementado aquí.
13. Diferenciar confirmación de suscripción vs recepción del primer correo diario.
14. Considerar si `source` debe mostrarse o registrarse.
15. Considerar localización; actualmente español.
16. Considerar accesibilidad con testing real; semántica base presente pero no suficiente como verificación.
17. Revisar comportamiento con `prefers-reduced-motion`.
18. Revisar contraste, zoom, reflow móvil/tablet/desktop.
19. Revisar `maxLength`, errores, foco, `aria-describedby`, `aria-invalid`, `aria-live`.
20. Considerar `autoComplete`, `name`, `form` attributes ampliados.
21. Considerar no `noValidate`? Actualmente `noValidate`, validación custom + server. Mantener si mensajes custom.
22. Considerar deshabilitar checkbox `required` + `aria`; actualmente `required`, pero `noValidate` evita browser validation.
23. Considerar estado `error` con `submitError` y `fieldErrors` simultáneos.
24. Considerar no limpiar correo tras `POST /subscribe` success hasta confirmación; actualmente limpia el formulario inicial, pero no espera `/confirm`.

### P1. Seguridad / integridad

1. **Rate limiting**:
   - por correo normalizado;
   - por IP;
   - por origen;
   - por endpoint `/subscribe` + `/confirm`;
   - ventana + límites;
   - protección contra email bombing;
   - `Retry-After`;
   - almacenamiento compartido si hay múltiples instancias; Cloudflare KV/D1/Durable Objects o WAF;
   - no usar memoria local insuficiente en Workers.
2. **Anti-enumeration**:
   - respuesta neutral idéntica si correo ya suscrito, `unsubscribed`, inexistente;
   - timing;
   - emails condicionales;
   - no revelar contacto existente;
   - no revelar provider errors.
   - Requisito actual no implementa esto; hay que revisar si el código del proveedor lo hace.
3. **One-time confirmation tokens**:
   - `jti` aleatorio;
   - persistencia de tokens emitidos/usados;
   - invalidación tras uso;
   - operación atómica check-and-consume;
   - consumo incluso si contacto ya existe;
   - decidir si token puede reutilizarse para reactivar `unsubscribed`;
   - expiración + cleanup;
   - evitar replay tras baja.
4. **Scanner / prefetch resistance**:
   - `GET /confirm` actualmente dispara creación.
   - Añadir `GET /confirm` con página intersticio + botón.
   - `POST /confirm` con token; verificar + crear solo en POST.
   - `CSRF` token si la acción POST se hace desde página generada, aunque la firma del token principal protege; evaluar.
   - `SameSite`, `Origin`, `Referer`.
   - No consumir token en `GET`.
5. **Consent evidence**:
   - `conditionsVersion`;
   - `conditionsUrl`;
   - `conditionsHash`;
   - `consentAt`;
   - `iat`;
   - `source`;
   - `locale`;
   - `ip` / `userAgent`, solo si legalmente necesario y con retención mínima;
   - registro server-side de consentimiento + verificación de correo;
   - registro de revocación/baja;
   - no mezclar `consentAt` con `exp`.
6. **Token format**:
   - Considerar JWT con `alg=HS256`, `iss`, `aud`, `sub`, `iat`, `nbf`, `exp`, `jti`, `purpose`, `kid`, `conditionsVersion`, `source` si hay necesidad.
   - Mantener `alg` permitido server-side; no `alg=none`.
   - `kid` + multi-secret rotation.
   - `key version`.
   - `aud` worker específico.
   - `iss`.
   - `sub` normalizado email.
   - `iat`.
   - `jti`.
   - `purpose`.
   - `exp`.
   - `exp` máximo.
   - `exp` mínimo.
   - `conditionsVersion`.
   - `source`.
   - `email_verified`.
7. **Token transport**:
   - Evitar token en query si logs no se controlan; alternativa POST + código corto.
   - Considerar token de un solo uso.
   - Scrub logs Cloudflare y Resend.
   - No poner `Referrer` permisivo.
   - `no-store`.
   - `noindex`.
   - `Referrer-Policy`.
   - `Cache-Control`.
   - Confirmation page `frame-ancestors 'none'`.
   - `X-Frame-Options`.
   - `Permissions-Policy`.
8. **CSRF / origin**:
   - Evaluar `Origin` + `Referer`.
   - CSRF token si hay acciones POST desde web.
   - `SameSite`.
   - No depender solo de `Origin`, que no siempre está.
   - Actual `originIsAllowed` permite peticiones sin `Origin`; correcto para no navegador, pero evaluar abuso.
   - Confirmation no comprueba `Origin`, pero firma es la autorización.
9. **Concurrency**:
   - Locking atómico.
   - `contacts.create` + recuperación de duplicado.
   - Reintentos idempotentes con mismo `jti`.
   - Detección `not_found` + `validation_error` de duplicado sin filtrar detalles.
   - Revisión de race conditions `get` + `create`.
   - Revisión `unsubscribed` + `update`.
10. **Contact policy**:
    - Qué hacer si contacto existe `unsubscribed`.
    - Requisito actual reactiva si pulsa enlace válido; revisar si se quiere respetar baja anterior.
    - Contacto ya existente no `unsubscribed`.
    - Re-subscription flow.
    - Baja antes/después confirmación.
    - Sincronización con daily newsletter.
    - Revisión `source`, `consentVersion`, `createdAt`, `confirmedAt`, `unsubscribedAt`.
11. **Input validation**:
    - Validación de `Content-Type`.
    - Body size.
    - Email verification / disposable / typo.
    - Unicode / punycode / RFC.
    - Max `CONFIRMATION_TTL_SECONDS`.
    - Max token size.
    - Secret strength.
    - `PUBLIC_WORKER_URL` validation https + origin.
    - `RESEND_FROM_EMAIL` validation verified sender.
    - `ALLOWED_ORIGIN` strict scheme/host/port; no `*`.
12. **No secret leakage**:
    - Review Cloudflare logs.
    - Review GitHub logs.
    - Review Resend logs.
    - Review error messages.
    - Review `.env`, `.dev.vars`.
    - Review source control scanning.
    - Review tokens in browser history / referrer.
    - Review email forwarding.
    - Review `CONFIRMATION_TTL_SECONDS`.
    - Secret rotation procedure.
    - `NEWSLETTER_CONFIRMATION_SECRET` vs `RESEND_API_KEY`.
    - No test secrets in commits; tests usan strings `test-*`, no secretos reales.
13. **Abuse protection**:
    - Cloudflare WAF / Bot Fight Mode / rate limiting.
    - Resend quotas.
    - Bounce / complaint monitoring.
    - Suppression list checks.
    - Block repeated confirmations.
    - Block suspicious domains if policy.
    - Monitoring failed HMAC attempts.
14. **Disaster recovery**:
    - Secret backup seguro.
    - Rotation.
    - Token pendientes invalidados si secret rota.
    - Provider outage.
    - Retry queue.
    - Replay after recovery.
    - Contacts reconciliation con Resend.

### P1. Resend / audience improvements

1. Migrar `audienceId` legacy a `segments` si la cuenta lo requiere; actualmente código acepta audience legacy pero SDK marca deprecated.
2. Confirmar `RESEND_AUDIENCE_ID` nombre real vs `RESEND_SEGMENT_ID`.
3. Revisar `unsubscribed` + `topics`.
4. Revisar propiedades de contacto.
5. Registrar `source`, `conditionsVersion`, `consentAt`, `confirmedAt`, `doubleOptIn`, `locale`.
6. Poblar `firstName`, `lastName` si se recogen, con consentimiento.
7. Revisar contacto duplicado.
8. Revisar contacto `unsubscribed`.
9. Revisar baja.
10. Revisar preferencias.
11. Revisar segmentación.
12. Revisar propiedad `properties`.
13. Revisar `List-Unsubscribe` / one-click unsubscribe.
14. Revisar `replyTo`.
15. Revisar `from` name `El Panoramax`.
16. Revisar `RESEND_FROM_EMAIL`.
17. Revisar verified domain.
18. Revisar sender authentication SPF/DKIM/DMARC.
19. Revisar Resend API key scope.
20. Revisar Resend test sender `onboarding@resend.dev` vs verified sender.
21. Revisar `audienceId` test `test-audience-id` solo tests, no producción.

### P1. Confirmation email improvements

1. Añadir enlace a condiciones y privacidad.
2. Incluir `conditionsVersion`.
3. Incluir `source`.
4. Añadir expiración en formato humano; actualmente segundos.
5. Cambiar `86400 segundos` por `24 horas`, `1 hora`, `30 minutos`, según TTL.
6. Añadir asunto con nombre de marca y estado pending.
7. Añadir `replyTo`.
8. Añadir `List-Unsubscribe`, si no contamina confirmación; evaluar que no es baja de newsletter todavía no confirmada.
9. Añadir HTML responsive / branding / logo; no inventar assets.
10. Añadir plain text mejorado.
11. Añadir idioma español; actualmente español.
12. Añadir `Reply-To`.
13. Añadir `Precedence`, `Auto-Submitted` / `X-Auto-Response-Suppress`, si se quiere evitar auto-responders.
14. Añadir `Message-ID`, `Feedback-ID`, no; Resend lo gestiona.
15. Añadir footer legal.
16. Añadir instrucción “Si no has solicitado...”; actualmente presente.
17. Añadir “No recibirás la newsletter si no confirmas.”
18. No incluir token en otros links.
19. `noindex`, no aplica email; página sí.
20. Revisar `smtp` vs API no; Resend API.

### P1. Final web page improvements

1. Añadir enlace volver a **El Panoramax**.
2. Añadir enlace `VITE_CONDITIONS_URL`, privacy, preferences.
3. Añadir enlace de baja.
4. Añadir confirmación de qué contacto se ha confirmado, pero no mostrar correo si no hace falta.
5. No incluir token en enlaces salientes.
6. Mantener `Referrer-Policy`.
7. `no-store`.
8. `Cache-Control`.
9. `noindex`.
10. CSP `frame-ancestors`.
11. `X-Frame-Options`.
12. `lang="es"`.
13. `role="status"`.
14. Añadir `aria-labelledby`.
15. Añadir soporte si JS; página server-rendered no necesita JS.
16. Estilos responsive.
17. `prefers-color-scheme`.
18. `prefers-reduced-motion`.
19. Contraste.
20. Zoom.
21. Revisar title y heading; actual title `Suscripción confirmada`, `h1`, párrafo exacto.

### P1. Frontend improvements

1. Leer respuesta `status`, `error`, `code`.
2. Mostrar `confirmation_required` explícitamente.
3. Copy pending confirmation.
4. Conditions version.
5. Consent timestamp server-side.
6. `source`.
7. `returnTo` opcional, validado interno, si confirmation page enlaza home.
8. `unsubscribe`.
9. `preferences`.
10. `email` masking in errors.
11. `submitError` mapping.
12. Retry.
13. Prevent duplicate submit; actualmente `status === 'submitting'` + disabled.
14. Network timeout.
15. Abort.
16. `Content-Type` validation.
17. `NewsletterSubmission` `source`.
18. `NewsletterUnavailableError`.
19. Unit tests.
20. E2E.

### P1. Tests pendientes

1. Tests `NewsletterDialog`:
   - validación correo;
   - `EMAIL_MAX_LENGTH`;
   - checkbox obligatorio;
   - no `fetch` si hay errores locales;
   - `submitting`;
   - disabled;
   - `success`;
   - `error`;
   - `submitError`;
   - `fieldErrors`;
   - reset;
   - focus;
   - `Escape`;
   - backdrop;
   - `conditionsUrl`;
   - `status` response.
2. Tests `newsletterApi`:
   - `endpoint` missing;
   - `.trim()`;
   - `fetch` URL;
   - method;
   - headers;
   - `credentials`;
   - body;
   - `source`;
   - `consent`;
   - `response.ok`;
   - `response` error body;
   - `fetch` rejection;
   - `getNewsletterErrorMessage`.
3. E2E:
   - formulario en `SearchPage`;
   - request real mock server;
   - correo mock;
   - `/confirm`;
   - contacto;
   - success;
   - expired;
   - invalid;
   - already confirmed;
   - `unsubscribed`;
   - CORS;
   - origen producción;
   - mobile.
4. Cloudflare integration:
   - `wrangler dev`;
   - secrets;
   - Resend sandbox;
   - verified domain;
   - real inbox;
   - logs.
5. CI:
   - `src/newsletter/worker`: `npm test`;
   - `src/newsletter/worker`: `npm install`;
   - root `npm ci`, `npm run build`, `npm run lint`;
   - `wrangler deploy --dry-run`;
   - `actionlint`;
   - YAML check;
   - secret scan;
   - no accidental `.env`;
   - no real test sends.

### P1. Legal / operations

1. Condiciones de newsletter publicadas.
2. `conditionsVersion`.
3. Privacy policy.
4. Record of consent.
5. Record of verification.
6. Record of `unsubscribed`.
7. Lawful basis.
8. Retention period.
9. Access / rectification / deletion / opposition / portability processes.
10. Unsubscribe flow, not just `unsubscribed`.
11. Contact deletion flow.
12. Bounces / complaints.
13. Sender verification.
14. Data processor agreement con Resend / Cloudflare.
15. International transfers, if applicable.
16. Security incident response.
17. Secret rotation.
18. Log scrubbing.
19. Data minimization.
20. Branding / legal identity / physical address if required.

### P2. Funcionalidad “newsletter”

El double opt-in actual solo **crea/reactiva contacto**. No implementa el envío diario.

Pendiente si se requiere la promesa “Recibir newsletter”:

1. Producir contenido diario.
2. Seleccionar noticias / análisis.
3. Plantilla.
4. Scheduler diario en Cloudflare Cron / Resend Broadcasts / pipeline externo.
5. Horario y zona horaria.
6. Audience / segment.
7. Excluir `unsubscribed`, bounced, complained, suppressed.
8. Solo contactos confirmados con `doubleOptIn`.
9. `List-Unsubscribe` + `List-Unsubscribe-Post`.
10. Unsubscribe page/endpoint.
11. Preferences.
12. `Reply-To`.
13. `From`.
14. `subject`.
15. `html`, `text`.
16. Personalización.
17. `jti` no; separate campaign id.
18. Idempotency para no enviar dos veces.
19. Retry seguro.
20. Métricas de envío / entrega / apertura / clicks.
21. Tests con bandeja.
22. Revisión editorial del contenido.
23. No presentar análisis IA como verificado si el proyecto no lo garantiza.

---

## 13. Limitaciones conocidas del estado actual

- `GET /confirm` produce efectos (crear/reactivar contacto) sin intersticio `POST`; es viable y cumple los pasos pedidos, pero no protege contra prefetch.
- `POST /subscribe` no informa `contactCreated`; siempre `confirmation_required`.
- Frontend no inspecciona `confirmation_required`.
- Frontend `success` copy dice “si se requiere confirmación”, no afirma confirmación; servidor siempre la requiere.
- `/subscribe` responde `success: true`, que puede leerse erróneamente como suscripción completa; `status` clarifica.
- No hay `consentVersion`.
- No hay `conditionsUrl` en correo/token.
- No hay `source` en contacto.
- No hay `iat`, `jti`, `kid`, `iss`, `aud`.
- No hay replay protection.
- Hay rate limiting por email (1/24 h con KV), pero **no** por IP ni en `GET /confirm`.
- `Retry-After` se devuelve en `429` de `POST /subscribe` cuando aplica.
- No hay retry.
- No hay persistent audit.
- No hay `unsubscribe`.
- No hay diario.
- `RESEND_FROM_EMAIL`, `RESEND_API_KEY`, `RESEND_AUDIENCE_ID`, `NEWSLETTER_CONFIRMATION_SECRET`, `PUBLIC_WORKER_URL`, `CONFIRMATION_TTL_SECONDS`, `ALLOWED_ORIGIN`, `VITE_NEWSLETTER_API_URL`, `VITE_CONDITIONS_URL`.
- `RESEND_FROM_EMAIL=El Panoramax <onboarding@resend.dev>`, si es el valor actual, no permite envío general en producción.
- `PUBLIC_WORKER_URL` no está inyectado por el workflow de GitHub.
- `CONFIRMATION_TTL_SECONDS` no está inyectado por el workflow de GitHub.
- `ALLOWED_ORIGIN` no está inyectado por el workflow de GitHub; usa `wrangler.toml`.
- `.env` local no implica secrets remotos.
- No se han añadido valores reales a esta documentación.
- No se ha verificado producción final.

---

## 14. Comandos de verificación

```bash
# Worker
cd src/newsletter/worker
npm test
npx wrangler deploy --dry-run
npx wrangler secret list --env-file ../../../.env

# Frontend
cd ../../..
npm run build
npm run lint
```

Deploy worker:

```bash
cd src/newsletter/worker
npx wrangler deploy --env-file ../../../.env
```

Deploy frontend GitHub Pages: ejecutar **Deploy to GitHub Pages** con `VITE_NEWSLETTER_API_URL` y `VITE_CONDITIONS_URL`, o `npm run dev` local con `.env`.

No ejecutar `npx wrangler secret list` con output de valores; `secret list` lista nombres, no revela valores. No imprimir `.env`, `printenv`, `wrangler secret get`, logs con tokens ni emails reales.

---

## 15. Resumen

El código implementa correctamente un **double opt-in server-side verificado por token HMAC-SHA256**:

```text
Correo inicial + condiciones
  → POST /subscribe
  → token {email, exp, purpose}
  → HMAC-SHA256
  → email Resend con /confirm
  → GET /confirm
  → verify HMAC + purpose + exp + email
  → contacts.get
  → contacts.create OR contacts.update OR already-confirmed
  → HTML success
```

El contacto no se crea en `POST /subscribe`. El mensaje de confirmación final es exactamente:

```text
Tu suscripción a El Panoramax se ha confirmado correctamente
```

Para convertirlo en funcionalidad lista hay que completar **despliegue + secrets + sender verificado + prueba real** (incluyendo crear y configurar el KV `NEWSLETTER_RATE_LIMIT_KV`). Las mejoras más relevantes pendientes son **rate limiting por IP y endurecimiento en `GET /confirm`, one-time tokens / `jti`, replay protection, scanner-resistant `GET` + `POST`, evidencia permanente de consentimiento + `conditionsVersion`, unsubscribe / preferences, monitoring, concurrencia atómica, rotación de secrets, envío diario y testing e2e**.
