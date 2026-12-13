---
paths:
  - "src/**/*.tsx"
  - "src/**/*.css"
---

# Pautas de diseño del frontend de El Panoramax

Estas pautas complementan `AGENTS.md`: allí está el contexto técnico y el flujo de datos. Este documento guía decisiones visuales y de interacción.

Consulta [`formato-editorial.md`](formato-editorial.md) para aplicar la dirección visual aprobada por el usuario.

## Principios

- Prioriza lectura rápida, jerarquía clara y comparación comprensible entre medios.
- Mantén una presentación sobria y coherente con un producto informativo. No sugieras que un color, una posición en pantalla o una puntuación prueba que un medio o análisis sea objetivo.
- Antes de crear un patrón visual nuevo, revisa los componentes y estilos existentes. Reutiliza y mejora lo que haya.
- Si una decisión cambia la identidad reconocible del producto, presenta opciones al usuario antes de implementarla.

## Método responsive

- Diseña primero para móvil y amplía a tablet y escritorio. La interfaz debe seguir siendo usable con pantalla estrecha, orientación horizontal y entrada táctil.
- Revisa los breakpoints ya usados en CSS. Reutilízalos; si no existe una convención, propone una pequeña y consistente antes de añadir varios valores aislados.
- Usa layouts fluidos, `minmax`, `flex-wrap`, `clamp` y límites de ancho cuando simplifiquen la adaptación. Evita anchos rígidos que causen scroll horizontal.
- En móvil, prioriza contenido y controles principales, permite que la búsqueda y los botones se acomoden, y evita columnas demasiado estrechas. En pantallas grandes, limita la longitud de línea y aprovecha el espacio con una jerarquía clara.
- Comprueba que noticias, tendencias, análisis, navegación, mensajes de error y estados vacíos se adapten; no revises solo la portada.
- En tarjetas, limita los textos auxiliares a dos líneas visibles cuando sean secundarios. No añadas pies visibles bajo las fotografías de las noticias; conserva sus créditos en los datos.
- Evita breakpoints que reintroduzcan columnas vacías, anchos mínimos rígidos o estilos globales de plantilla que desplacen el contenido. Revisa también reglas antiguas de pantallas grandes.
- Respeta `prefers-reduced-motion` y no dependas de hover para revelar funciones esenciales.

## Tipografía

- Conserva la fuente actual hasta que el usuario apruebe una dirección tipográfica. No añadas fuentes externas ni dependencias tipográficas por iniciativa propia.
- Propón una escala con roles claros: marca/titular principal, titular de noticia, subtítulo, cuerpo, metadatos y controles. Los tamaños deben conservar jerarquía entre móvil, tablet y escritorio.
- Usa tamaños fluidos solo donde ayuden; define límites para que los titulares no se vuelvan gigantes en escritorio ni ilegibles en móvil.
- Prioriza lectura en español: interlineado cómodo, contraste suficiente, longitud de línea moderada y soporte correcto de tildes, eñes y signos de apertura.
- No uses mayúsculas sostenidas, cursivas, pesos extremos o texto gris pequeño para grandes bloques de contenido.
- Define tokens reutilizables para familia, tamaño, peso, interlineado y espaciado si la tipografía se convierte en sistema común; evita valores casi iguales dispersos.

## Color y estética

- Antes de proponer colores, identifica los colores y usos actuales en `src/index.css` y los estilos de componentes. Presenta la paleta como opciones y explica su función, no como una decisión ya aprobada.
- Si se aprueba una paleta, expresa colores como tokens semánticos (fondo, superficie, texto, borde, acción, acento, éxito, aviso y error) y reutilízalos.
- Mantén contraste legible en texto, botones, etiquetas y estados. No comuniques estado o categoría únicamente mediante color; acompáñalo con texto, icono o forma.
- Evita que el color asigne orientación política o credibilidad a un medio. Si se comparan fuentes, conserva una codificación visual neutral y consistente.
- Mantén sombras, bordes, radios y fondos discretos y repetibles. No añadas efectos decorativos que compitan con titulares y fuentes.

## Imágenes, gráficos e iconos

- Usa imágenes editoriales solo cuando estén presentes en los datos y aporta texto alternativo útil. Conserva sus créditos en los datos, pero no los muestres como pies en tarjetas; no inventes una imagen o atribución.
- Define un tratamiento consistente para proporción, recorte, carga y ausencia de imagen. El diseño debe seguir funcionando si la imagen falla.
- Para visualizaciones, etiqueta unidades, escalas, categorías y contexto. Incluye una explicación textual o tabla cuando el gráfico sea necesario para comprender datos.
- Usa gráficos proporcionales y neutrales: no manipules escalas para dramatizar diferencias y no presentes métricas de IA como mediciones científicas.
- Reutiliza los recursos gráficos del proyecto. No añadas una biblioteca de gráficos o iconos sin necesidad concreta y autorización del usuario.
- Evita usar emojis como sustituto permanente del logo, iconos de navegación o controles. Si se usa un icono, debe ser consistente y tener nombre accesible cuando no haya texto visible.
- Para la portada de noticias, favorece una noticia destacada con imagen editorial y titulares secundarios ordenados, siguiendo `formato-editorial.md`.

## Logo e identidad

- Antes de crear o sustituir un logo, inventaría los archivos de marca existentes en `public/` y `src/assets/` y comprueba dónde se usan.
- No redibujes el logo con texto, emoji, filtros o una imagen generada. No cambies proporciones, colores o tipografía del logo existente sin aprobación.
- Si no hay un logo fuente disponible, pregunta al usuario si quiere diseñarlo y ofrece varias direcciones sencillas antes de crear archivos.
- Tras aprobarlo, conserva un archivo fuente reutilizable (preferiblemente SVG para marca vectorial), proporción, área de seguridad, tamaño mínimo y variantes para fondos claros/oscuros.
- Asegura que el logo se lea en tamaños pequeños y que tenga texto alternativo apropiado cuando comunique la marca.

## Componentes y estados

- Mantén consistentes botones, campos, pestañas, tarjetas, etiquetas y enlaces. Reutiliza estilos o extrae tokens cuando haya repetición real.
- Define estados visibles de foco, hover, activo, deshabilitado, carga, error y vacío. Los estados deben ser comprensibles con teclado y táctil.
- Usa controles con tamaño y separación cómodos para interacción táctil. No reduzcas el área interactiva para encajar más contenido.
- Evita animaciones que distraigan o retrasen lectura y navegación. Las transiciones deben ser breves y aportar información de estado.

## Accesibilidad y revisión visual

- Conserva HTML semántico, orden lógico de encabezados, navegación por teclado, foco visible y etiquetas descriptivas.
- Comprueba contraste, zoom y reflujo del texto; no ocultes información esencial para que una tarjeta quepa en una sola línea.
- Para cada cambio visual, describe qué pantallas afecta y revisa móvil, tablet y escritorio. Incluye estados de contenido largo, datos vacíos y errores si el cambio toca esos componentes.
- En la vista de análisis, aplica la misma jerarquía editorial aprobada para portada: fondo cálido, tipografía serif solo para titulares, texto de lectura en sans serif, acentos discretos y neutralidad al mostrar medios o métricas.
- No declares una dirección visual terminada antes de que el usuario apruebe las decisiones de marca que cambian el aspecto global.

## Proceso por etapas

Avanza en este orden y mantén una etapa a la vez:

1. **Inventario:** identificar estilos, fuentes, colores y recursos de marca existentes; anotar inconsistencias sin cambiar la identidad.
2. **Dirección visual:** presentar dos o tres propuestas breves para el carácter visual del producto y esperar elección.
3. **Tipografía:** proponer familias y escala de roles compatibles con lectura de noticias; esperar aprobación antes de añadir/cambiar fuentes.
4. **Paleta:** proponer colores semánticos y comprobar contraste; esperar aprobación antes de reemplazar colores globalmente.
5. **Logo:** localizar el recurso actual; si falta, acordar concepto y variantes antes de generar el archivo definitivo.
6. **Sistema de interfaz:** aplicar tokens aprobados a navegación, búsqueda, tarjetas, tendencias y análisis, con estados completos.
7. **Responsive y accesibilidad:** recorrer cada vista a tamaños móvil, tablet y escritorio y revisar teclado, contraste, zoom y movimiento reducido.
8. **Entrega:** resumir decisiones aplicadas, archivos modificados y comprobaciones; dejar pendientes explícitos si falta material de marca o aprobación.

No inventes preferencias del usuario en ninguna etapa. Cuando falte una decisión de identidad, continúa solo con trabajo que no dependa de ella y pregunta por la siguiente decisión concreta.

## Inventario inicial del repositorio

Hallazgos de la primera revisión; son observaciones, no una identidad aprobada:

- Hay reglas base de Vite en `src/index.css` y reglas de producto en otros CSS. La fuente declarada en `:root` no coincide con la pila de fuentes de `src/SearchPage.css`, por lo que la tipografía efectiva varía según el elemento.
- Conviven fondos oscuros, tarjetas claras, degradados azul/verde y acentos morados. Los estilos no están centralizados en una paleta semántica.
- En la revisión inicial, el encabezado usaba un emoji y no había un logo propio. Ahora existe una primera propuesta en `public/el-panorama.svg`, utilizada en el encabezado y el favicon; trátala como borrador hasta que el usuario apruebe o pida ajustes.
- Hay al menos un breakpoint de 768 px. Antes de proponer otros, revisa los media queries del resto de los CSS.
- `src/index.css` conserva estilos de plantilla (incluido `color-scheme` y estilos base de botón) que pueden interferir con el diseño de producto.

Primer paso recomendado: comparar las vistas actuales en móvil, tablet y escritorio y acordar qué conservar antes de consolidar fuentes, colores o marca.

## Carga de noticias

- Renderiza primero un lote de 20 noticias y añade lotes al acercarse al final de la lista; conserva un botón accesible para cargar más.
- El feed actual es un único JSON remoto. El lote limita el número de tarjetas montadas inicialmente, pero el navegador sigue descargando el JSON completo. Para reducir también la descarga, el productor tendrá que publicar páginas/fragmentos o una API con paginación.
- Carga imágenes de noticias de forma diferida, salvo la imagen de la noticia principal cuando esté visible al inicio.
