// P6 · Estabilidad visual: CLS de cada página con las fuentes retrasadas 1,5 s, a 412 px (móvil) y a 1350 px.
// Retrasar las fuentes reproduce una conexión lenta: el texto se pinta primero con la fuente de reserva
// y cambia al llegar la fuente web. El CLS se suma con PerformanceObserver durante 3 s tras la carga.
// Con --sin-arial se simula un equipo sin Arial ni Liberation Sans (Android, Linux, los servidores de
// PageSpeed): la fuente de reserva ajustada no se puede aplicar y solo cuenta lo que haga font-display.
// Uso: node cls.mjs <url base> <carpeta dist> [salida.log] [--sin-arial]
import { writeFileSync } from 'node:fs';
import { paginas, abrirChrome } from './comun.mjs';

const args = process.argv.slice(2);
const sinArial = args.includes('--sin-arial');
const [base, dist, salida] = args.filter((a) => !a.startsWith('--'));
if (!dist) { console.error('Uso: node cls.mjs <url base> <carpeta dist> [salida.log] [--sin-arial]'); process.exit(1); }
const urls = paginas(dist);
const browser = await abrirChrome();
const res = {};
for (const [ancho, alto, movil] of [[412, 823, true], [1350, 940, false]]) {
  for (const p of urls) {
    const ctx = await browser.newContext({ viewport: { width: ancho, height: alto }, isMobile: movil, deviceScaleFactor: movil ? 1.75 : 1 });
    if (sinArial) await ctx.route(/\.css$/, async (r) => { const res = await r.fetch(); const t = (await res.text()).replace(/local\((?:"|')?(?:Arial Bold|Arial|Liberation Sans Bold|Liberation Sans|Roboto)(?:"|')?\)/g, 'local("NoExiste")'); await r.fulfill({ response: res, body: t }); });
    await ctx.route(/\.woff2$/, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); r.continue(); });
    await ctx.route(/\.(mp4|webm)(\?|$)|googletagmanager/, (r) => r.abort());
    const page = await ctx.newPage();
    await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    await page.goto(base + p, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    (res[p] ??= {})[ancho] = +(await page.evaluate(() => window.__cls)).toFixed(3);
    await ctx.close();
  }
}
await browser.close();
const lineas = ['página 412 1350', ...urls.map((p) => `${p} ${res[p][412]} ${res[p][1350]}`)];
if (salida) writeFileSync(salida, lineas.join('\n') + '\n');
console.log(lineas.join('\n'));
const max = (w) => Math.max(...urls.map((p) => res[p][w]));
console.log(`CLS máximo: ${max(412)} a 412 px y ${max(1350)} a 1350 px · por encima de 0,1: ${urls.filter((p) => res[p][412] > 0.1).length} y ${urls.filter((p) => res[p][1350] > 0.1).length}`);
