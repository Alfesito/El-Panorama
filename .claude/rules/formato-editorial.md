# Guía de formato editorial para El Panoramax

Esta guía define una dirección visual para presentar noticias, tendencias y análisis con una jerarquía clara y una lectura cómoda.

## Estructura de portada

- **Cabecera:** fondo claro, marca visible y navegación breve. Coloca la búsqueda como acción en la parte superior derecha; al activarla, muestra un campo compacto en vez de reservarle una tarjeta permanente.
- **Medios y temas:** coloca primero una franja compacta de periódicos filtrables y después los temas en conversación. La primera etiqueta de temas será «Todas» para restablecer el filtro. Usa pastillas de borde fino, recuentos discretos y desplazamiento horizontal en móvil.
- **Noticia destacada:** usa una tarjeta compacta con imagen editorial cuando exista, titular de alto contraste, resumen breve, medio, fecha y enlace a la fuente. Debe distinguirse por jerarquía, sin dominar la primera pantalla.
- **Titulares recientes:** ordena las noticias secundarias en una lista o columnas compactas. Mantén titular, resumen breve, autor/fecha y medio claramente diferenciados.
- **Módulos de apoyo:** reserva áreas secundarias para tendencias o cobertura relacionada. Titula cada módulo y separa sus elementos con reglas finas o espacio, sin recargar la página.

## Jerarquía tipográfica

- Combina titulares con una serif editorial y navegación, controles y metadatos con una sans serif legible.
- Mantén esa pareja tipográfica en todas las vistas con los tokens `--font-editorial` y `--font-sans`; reserva la serif para titulares y la sans para lectura, etiquetas y controles.
- Define roles para titular principal, titulares secundarios, resumen, etiquetas, medio y fecha.
- Da prioridad visual al titular; mantiene autor, fecha y fuente visibles, pero con menor peso tipográfico.
- Usa interlineado cómodo, límites de ancho para los titulares y tamaños adaptables a móvil, tablet y escritorio.

## Color y composición

- Usa un fondo claro cálido, superficies limpias y una paleta corta de acentos.
- Reserva una superficie oscura para la noticia principal cuando ayude a destacar su imagen y titular.
- Prefiere separadores discretos y espacio en blanco a bordes gruesos, sombras fuertes o degradados repetidos.
- Mantén la presentación de los medios neutral. El color no debe insinuar credibilidad, orientación política u objetividad.

## Imágenes y fuentes

- Muestra imágenes editoriales procedentes de los datos propios. Conserva sus créditos en los datos, pero no los muestres como pies visibles bajo las fotografías de las tarjetas.
- Si una imagen falta o falla, conserva una tarjeta equilibrada que funcione solo con texto.
- Mantén el nombre del periódico, la fecha y el enlace a la noticia fáciles de localizar.
- No añadas pies visibles bajo las fotografías de las noticias.
- Recorta las imágenes de forma consistente y usa carga diferida para las que quedan fuera de la primera pantalla.

## Adaptación a El Panoramax

- La portada puede destacar la noticia más reciente y colocar debajo titulares de otros medios para facilitar el recorrido entre coberturas.
- Sustituye módulos de contenido que no pertenezcan al producto por tendencias y temas con noticias relacionadas.
- Conserva la marca propia, el logo existente y los criterios editoriales del proyecto.
- En escritorio, aprovecha dos o tres columnas con una noticia principal dominante. En tablet y móvil, reorganiza los módulos en una sola columna y prioriza titular, fuente y fecha.
- Renderiza 20 noticias al inicio y añade otras 20 cerca del final del listado. Mantén también un botón accesible para cargar más.
- Ordena los temas por `news_count` descendente y reparte las noticias en rondas: una selección aleatoria del tema más puntuado, otra del siguiente y así sucesivamente. Evita repetir artículos y deja al final los que no estén asociados a un tema puntuado.
- Mantén compacta la noticia destacada y reduce moderadamente el tamaño de las tarjetas secundarias para que se vean más noticias sin perder legibilidad.

## Criterios de implementación

- Aplica la guía progresivamente: cabecera, filtros, noticia destacada, lista secundaria y módulos de apoyo.
- Reutiliza componentes y tokens de estilo en vez de copiar reglas CSS entre tarjetas.
- Comprueba cada vista con titulares largos, artículos sin imagen, etiquetas numerosas, ausencia de resultados y errores de carga.
- Comprueba explícitamente la vista de análisis con contenido largo en móvil, tablet y escritorio; debe compartir fondo cálido, serif editorial para titulares, sans serif legible para datos y superficies con separadores discretos.
- La carga por lotes actual reduce el número de tarjetas montadas inicialmente. Como el origen es un JSON único, sigue siendo necesario descargar el archivo completo; paginar la red requiere fragmentar el JSON o añadir un endpoint paginado.
