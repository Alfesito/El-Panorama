# El Panoramax

Frontend de noticias construido con React, TypeScript y Vite. Muestra noticias y tendencias del repositorio `ES-News-Topics`, permite buscar por texto o tendencia y presenta análisis históricos generados por el proyecto Python.

```url
https://alfesito.github.io/El-Panorama/
```

## Desarrollo

Requiere Node.js y npm.

```bash
npm ci
npm run dev
```

Comprobaciones disponibles:

```bash
npm run build
npm run lint
```

## Datos y flujo

- `src/App.tsx` carga noticias y tendencias desde las URL configuradas en `src/config/config.tsx`.
- Las URL actuales apuntan a los JSON publicados en la rama `main` de `ES-News-Topics`.
- `src/SearchPage.tsx` muestra y filtra noticias; `src/AnalysisCard.tsx` consume el análisis histórico incluido en `src/config/json/analisis_historico.json`.
- `src/config/json/merged_json.json` es un conjunto de datos local importado por el proyecto (incluido también como mock cuando `use_server` es `false`).
- El despliegue está configurado para GitHub Pages bajo `/El-Panorama/` en `vite.config.ts`.

Hay una diferencia de esquema que debe resolverse con cuidado: el productor Python genera `subtitle` (singular) e `image` como objeto `{ url, credits }`, mientras `SearchPage.tsx` declara `subtitles` e `image` como texto. Los datos locales usan `subtitles` y omiten normalmente `image`. No asumas que los tipos actuales describen todos los datos remotos; valida ambos JSON y coordina cualquier migración con `ES-News-Topics`.

## Estructura principal

- `src/App.tsx`: carga de datos y estados de carga/error.
- `src/SearchPage.tsx`: búsqueda, lista y navegación de noticias.
- `src/AnalysisCard.tsx`: listado y detalle de análisis históricos.
- `src/WebViewPage.tsx`: apertura de una noticia en iframe o pestaña externa.
- `src/config/config.tsx`: URL de noticias, tendencias y modo servidor.
- `src/config/json/`: datos locales versionados.

## Notas para cambios

- Conserva los nombres de campos compatibles con los JSON de `ES-News-Topics` o actualiza productor y consumidor juntos.
- El frontend es estático; no pongas claves de proveedores de IA ni secretos en `src/`.
- Trata el texto de noticias y las conclusiones de IA como contenido no verificado. La interfaz puede presentar una síntesis, pero no debe afirmar que la IA garantiza objetividad.
- Revisa `PROXIMOS_PASOS.md` en el repositorio `ES-News-Topics` para prioridades compartidas.

## Newsletter

La portada incluye un botón **“Recibir newsletter diaria”**. Abre un diálogo accesible que pide un correo válido y un checkbox obligatorio de aceptación de condiciones. La validación del navegador no sustituye la validación server-side.

El frontend envía con `POST` y `Content-Type: application/json`:

```json
{
  "email": "persona@example.com",
  "consent": true,
  "source": "home"
}
```

Configuración pública del frontend:

- `VITE_NEWSLETTER_API_URL`, opcional: URL HTTPS del endpoint server-side. Si no hay ningún endpoint efectivo, el diálogo muestra un error y no llama a Resend. En GitHub Pages, se usa como sobreescritura y, si no está definida, `https://newsletter-api.el-panorama-noticias.workers.dev/subscribe`.
- `VITE_CONDITIONS_URL`, opcional: URL de la página de condiciones/privacidad. Si no se define, el diálogo enlaza por defecto a `public/condiciones-newsletter.html` (publicada como `/El-Panorama/condiciones-newsletter.html`).
- En GitHub Pages, estas variables se leen como **repository variables** al construir. No son secrets.

El endpoint debe rechazar correos inválidos, `consent !== true`, orígenes no permitidos y excesos de rate limit; volver a comprobar si la persona ya está suscrita o `unsubscribed`; registrar la procedencia y versión de las condiciones aceptadas; y responder con un código `2xx` solo cuando la solicitud haya sido aceptada. Si el proyecto server-side usa double opt-in, responder `2xx` no debe equivaler a “suscripción completada”; el diálogo invita a revisar el correo si hay que confirmar.

La integración con Resend corresponde al proyecto server-side, no a este repositorio frontend. Según la API actual de Resend, `resend.contacts.create({ email, unsubscribed: false, ... })` crea un contacto; para incluirlo en una lista hay que usar el mecanismo de la versión instalada (`segments`, `audienceId`/`audience_id` legacy, u otro). `RESEND_API_KEY` y `RESEND_AUDIENCE_ID` (o el ID de Segment/Audience correspondiente) deben vivir como variables server-side, nunca como `VITE_RESEND_API_KEY`, `VITE_RESEND_AUDIENCE_ID` ni en código del navegador. No reutilices claves procedentes de `.env`; tampoco incluyas API keys ni secretos en commits.
