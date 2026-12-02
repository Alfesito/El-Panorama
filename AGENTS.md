# Contexto para agentes de código

## Objetivo del repositorio

Este repositorio contiene solo el frontend de El Panorama. El scraper, los JSON publicados y la generación de análisis con IA viven en el repositorio hermano `ES-News-Topics`; no asumas que este proyecto contiene un backend.

## Stack y comandos

- React 18, TypeScript estricto y Vite 6.
- Instalar con `npm ci`; desarrollo con `npm run dev`.
- Verificar cambios con `npm run build` y `npm run lint` cuando corresponda.
- `vite.config.ts` define `base: '/El-Panorama/'` para GitHub Pages; no lo cambies sin revisar el destino de despliegue.

## Arquitectura actual

- `src/App.tsx` obtiene noticias y tendencias con `fetch` desde `src/config/config.tsx` y coordina estados de carga y error.
- `src/SearchPage.tsx` filtra noticias y tendencias en el cliente.
- `src/AnalysisCard.tsx` renderiza `src/config/json/analisis_historico.json` y cruza titulares con `merged_json.json`.
- El formato de noticias procede de los scrapers Python. Hay una diferencia actual: Python genera `subtitle` (singular) e `image` como objeto `{ url, credits }`; `SearchPage.tsx` declara `subtitles` e `image` como texto, y el mock usa `subtitles`. Valida los datos remotos y locales antes de cambiar tipos o campos.

## Reglas de trabajo

- Mantén TypeScript estricto; evita propagar `any` cuando se pueda modelar el JSON con tipos y validar la respuesta.
- No incluyas API keys o secretos en el bundle del navegador. La llamada a modelos de IA debe quedarse en un servicio del lado servidor.
- No presentes un análisis generado como garantía de objetividad ni inventes hechos que no aparezcan en las fuentes.
- Si cambia el esquema de noticias, coordina el cambio con `ES-News-Topics` y documenta compatibilidad/transición.
- No edites los JSON grandes de datos para arreglar la lógica de la interfaz.

## Guía visual

- Para cambios en componentes o estilos, sigue `.claude/rules/diseno-frontend.md`. OpenCode carga esa guía mediante `opencode.json`; Claude Code la carga como regla del proyecto.
- La dirección visual está resumida en [`.claude/rules/formato-editorial.md`](.claude/rules/formato-editorial.md). Aplica sus patrones al contenido y la marca propios de El Panorama.
- Mantén vistas de noticias y análisis adaptables a móvil, tablet y escritorio. Los pies de imagen y textos auxiliares de tarjeta deben ocupar como máximo dos líneas visibles, conservando el texto completo accesible.
- No elijas ni cambies por tu cuenta la identidad de marca (tipografía, paleta o logo). Propón opciones y espera una decisión antes de convertirlas en el sistema visual del producto.
