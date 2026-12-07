# Medición

Scripts con los que se han obtenido los resultados del capítulo 8 de la memoria (pruebas P3 a P10). Las pruebas P1 y P2 (unitarias y de extremo a extremo) están en `web-astro/tests/` y se ejecutan con `npm test` y `npm run test:e2e`.

Los resultados de la versión entregada y de la versión publicada el 14 de noviembre están en `resultados/`.

## Requisitos

- Node.js 20.11 o posterior.
- Google Chrome instalado. Los scripts usan el Chrome del sistema; para usar otro, se indica su ruta en `CHROME_PATH`.
- Java 11 o posterior, solo para el validador del W3C.

## Pasos

```bash
cd web-astro && npm ci && npm run build      # genera web-astro/dist
cd ../medicion && npm ci
npm run servir                                # sirve dist con Brotli en http://localhost:4321 (dejarlo abierto)
```

En otra terminal, desde `medicion/`:

| Comando | Prueba de la memoria | Qué hace |
|---|---|---|
| `npm run lighthouse` | P5 Rendimiento | Lighthouse 12 en móvil y escritorio, 3 pasadas por plantilla, guarda la mediana |
| `npm run accesibilidad` | P3 Accesibilidad | axe-core en las 31 páginas a 1280 y 390 px |
| `npm run html` | P4 Validación HTML | Validador Nu del W3C sobre los 32 HTML |
| `npm run cls` | P6 Estabilidad visual | CLS con las fuentes retrasadas 1,5 s, a 412 y 1350 px |
| `npm run cls:sin-arial` | P6 Estabilidad visual | Lo mismo en un equipo sin Arial (como Android o los servidores de PageSpeed) |
| `npm run responsive` | P7 Responsive | Scroll horizontal en 7 anchos, con y sin «reducir movimiento» |
| `npm run navegador` | P8 Teclado, P10 Cookies | Imágenes, errores de consola, teclado, menú móvil y banner de cookies |
| `npm run seo` | P9 SEO técnico | Metadatos, encabezados, enlaces, imágenes, JSON-LD y sitemap |

### Por qué un servidor con Brotli

La web se publica en Hostinger, cuya CDN comprime HTML, CSS y JavaScript con Brotli. Con un servidor local sin compresión, el CSS pesa cuatro veces más y Lighthouse da tiempos que no se parecen a los de producción. `servidor-br.mjs` comprime igual que la CDN, de modo que la comparación entre versiones mide el código y no el servidor.

### Variación entre ejecuciones

Lighthouse simula un móvil con red 4G lenta y un procesador cuatro veces más lento a partir de una carga real, y el resultado cambia algunas décimas de segundo entre pasadas. Por eso se hacen tres y se guarda la mediana. Las cifras de la memoria son las de los archivos de `resultados/`; al repetir la medición en otro equipo pueden salir valores algo distintos, pero las diferencias entre versiones se mantienen.

## Medir otra versión

Cada versión es un commit. Para medir la publicada el 14 de noviembre:

```bash
git worktree add ../irm-publicada b424882
cd ../irm-publicada/web-astro && npm ci && npm run build
node ../../IRM-Servicios/medicion/servidor-br.mjs dist 4322
# y, desde medicion/: node lighthouse.mjs http://localhost:4322 resultados/lighthouse-publicada.json
```

| Versión | Commit |
|---|---|
| Publicada el 14 de noviembre (en producción hasta el 7 de diciembre) | `b424882` |
| Entregada en noviembre | `1b09f18` |
| Entrega final (en producción desde el 7 de diciembre) | etiqueta `entrega-final` |

## Resultados

| Archivo | Contenido |
|---|---|
| `lighthouse-final.json`, `lighthouse-publicada.json` | Mediana de 3 pasadas por plantilla, móvil y escritorio: puntuaciones, LCP, FCP, TBT, CLS, elemento que marca el LCP y sus fases |
| `lighthouse-noviembre.json` | Lo mismo, solo móvil, de la versión entregada en noviembre |
| `axe-*.json` | Resultado de axe-core por página y ancho |
| `cls-*.log` | CLS por página a 412 y 1350 px. Los que acaban en `-sin-arial` simulan un equipo sin Arial: la versión final, la anterior a `font-display: optional` y la de noviembre |
| `responsive-*.txt`, `html-*.txt` | Resumen de scroll horizontal y de errores del W3C |
| `navegador-final.json`, `seo-*.json` | Resultado de las comprobaciones en el navegador y de SEO técnico |
