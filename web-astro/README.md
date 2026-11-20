# IRM Servicios · web en Astro

Código de la web publicada en https://irmservicios.com. Genera 32 páginas estáticas: home, servicio, precios, profesionales, cuatro zonas, blog, contacto, legales y dos landings de campaña.

## Requisitos

- Node.js 22 o superior
- Chrome, solo para las pruebas de extremo a extremo

## Comandos

```bash
npm install          # instala Astro y la integración de sitemap
npm run dev          # servidor local en http://localhost:4321
npm run build        # genera la web estática en dist/
npm run preview      # sirve dist/ para revisarla
npm test             # pruebas unitarias
npm run test:e2e     # pruebas de los formularios en Chrome (antes: npm run build)
npm run check        # comprobación previa a publicar
```

## Dónde está cada cosa

- `src/data/negocio.ts`: teléfono, precios, zonas y menú. Se cambia aquí y se actualiza toda la web.
- `src/content/zonas/` y `src/content/articulos/`: una zona o un artículo por archivo Markdown. El esquema de `src/content.config.ts` detiene la compilación si falta un dato o un título supera su longitud.
- `src/pages/robot-cortacesped-[provincia].astro` y `src/pages/blog/[...slug].astro`: rutas dinámicas que generan una página por cada archivo de contenido.
- `src/layouts/BaseLayout.astro`: estructura común (cabecera, pie, SEO, cookies, formularios, medición).

El resto está explicado en el README de la raíz del repositorio.
