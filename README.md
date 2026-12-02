# El Panorama

Frontend de noticias construido con React, TypeScript y Vite. Muestra noticias y tendencias del repositorio `ES-News-Topics`, permite buscar por texto o tendencia y presenta análisis históricos generados por el proyecto Python.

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
- `scripts/download-analysis.sh`: descarga el JSON histórico del otro repositorio.

## Notas para cambios

- Conserva los nombres de campos compatibles con los JSON de `ES-News-Topics` o actualiza productor y consumidor juntos.
- El frontend es estático; no pongas claves de proveedores de IA ni secretos en `src/`.
- Trata el texto de noticias y las conclusiones de IA como contenido no verificado. La interfaz puede presentar una síntesis, pero no debe afirmar que la IA garantiza objetividad.
- Revisa `PROXIMOS_PASOS.md` en el repositorio `ES-News-Topics` para prioridades compartidas.
