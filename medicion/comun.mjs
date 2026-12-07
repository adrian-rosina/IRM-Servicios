// Utilidades compartidas por los scripts de medición.
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { chromium } from 'playwright-core';

// Páginas del sitio a partir de una carpeta dist/: una URL por cada index.html (31; la 404 no cuenta).
export function paginas(dist) {
  const out = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f === 'index.html') { const r = relative(dist, d).replace(/\\/g, '/'); out.push(r ? `/${r}/` : '/'); }
    }
  };
  walk(dist);
  return out.sort();
}

// Chrome instalado en el equipo. Con CHROME_PATH se usa esa ruta; si no, el Chrome estable del sistema.
export function abrirChrome() {
  return process.env.CHROME_PATH
    ? chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
    : chromium.launch({ channel: 'chrome' });
}

// Las seis plantillas que se miden con Lighthouse (una de cada tipo de página).
export const PLANTILLAS = ['/', '/contacto/', '/precios/', '/demostracion/', '/robot-cortacesped-valladolid/', '/blog/robot-cortacesped-o-jardinero/'];
