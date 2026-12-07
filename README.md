# IRM Servicios · irmservicios.com

Sitio web de IRM Servicios, empresa de renting anual de robots cortacésped con instalación, mantenimiento y averías incluidos. Zona principal: Comunidad de Madrid, con cobertura en Valladolid, Segovia, Toledo y Cádiz.

Proyecto final del ciclo de Desarrollo de Aplicaciones Web (DAW). La versión que describe la memoria es la etiqueta `entrega-final`.

## Estructura del repositorio

```
.
├── web-astro/         Código de la web (Astro). Es lo que se publica.
│   ├── src/
│   │   ├── components/   Piezas reutilizables (cabecera, pie, formularios, SEO…)
│   │   ├── content/      Contenido en Markdown: zonas y artículos del blog
│   │   ├── data/         Datos del negocio, URL de formularios y medición
│   │   ├── layouts/      Plantilla común de todas las páginas
│   │   ├── lib/          Lógica sin interfaz (validación de leads)
│   │   ├── pages/        Una página por archivo; las rutas salen de aquí
│   │   └── styles/       CSS con las variables de marca
│   ├── public/           Archivos que se copian tal cual (fuentes, vídeo, .htaccess)
│   ├── scripts/          Comprobación previa a publicar
│   └── tests/            Pruebas unitarias y de extremo a extremo
├── apps-script/       Servidor de los formularios (Google Apps Script)
├── medicion/          Scripts y resultados de las pruebas de rendimiento, accesibilidad, HTML, SEO… (ver su README)
├── prototipos/        Prototipo HTML y CSS de la primera entrega
├── theme/             Tema hijo de WordPress de la alternativa con Elementor (no se usa)
└── imagenes/          Fotografías originales
```

## Puesta en marcha

Requisitos: Node.js 22 o superior.

```bash
cd web-astro
npm install
npm run dev        # servidor de desarrollo en http://localhost:4321
npm run build      # genera la web estática en dist/
npm run preview    # sirve dist/ para revisarla
```

## Pruebas

```bash
npm test           # 24 pruebas unitarias: validación y servidor de formularios
npm run build && npm run test:e2e   # 17 pruebas en Chrome de los formularios
npm run check      # antes de publicar: sin datos por confirmar y con integraciones configuradas
```

- `tests/lead.test.js` prueba las reglas de validación de `src/lib/lead.js`.
- `tests/apps-script.test.js` carga `apps-script/leads-irm.gs` con los servicios de Google simulados y comprueba validación, antispam, límite de envíos y escritura en la hoja.
- `tests/e2e/formularios.e2e.mjs` abre la web compilada en Chrome con Playwright. Las peticiones al Apps Script se interceptan, así que no escribe en la hoja real. Necesita Chrome instalado.

El resto de pruebas de la memoria (Lighthouse, axe-core, validador del W3C, CLS, responsive, teclado, cookies y SEO técnico) están en `medicion/`, con los resultados de la versión entregada.

## Formularios

La web es estática, así que los cinco formularios envían los datos a un Google Apps Script que los guarda en una hoja de cálculo y avisa por correo.

| Paso | Dónde |
| --- | --- |
| Validación en el navegador y mensajes de error | `src/components/FormHandler.astro` y `src/lib/lead.js` |
| Campo trampa contra robots | `src/components/FormExtras.astro` |
| Validación en servidor, límite de envíos y guardado | `apps-script/leads-irm.gs` |
| URL del Apps Script | `src/data/forms.ts` |

Si cambia `apps-script/leads-irm.gs` hay que publicarlo otra vez en Google: Implementar > Gestionar implementaciones > Nueva versión. La URL no cambia.

## Publicación

1. `npm run build && npm test && npm run test:e2e && npm run check`
2. Subir el contenido de `web-astro/dist/` a `public_html` en Hostinger.

`public/.htaccess` define la página 404 y redirige `www` al dominio sin `www`.

## Marca

- Paleta: lima `#9BDD5F`, negro `#141615`, hueso `#F2EFE6`, verde bosque `#155F06`.
- Tipografías: Space Grotesk en versión variable (títulos y texto), Space Mono (etiquetas) e Instrument Serif (destacados), servidas desde el propio dominio.
- Las variables están en `web-astro/src/styles/global.css`.

## Licencia

Proyecto académico. Fotografías y marca propiedad de IRM Servicios.
