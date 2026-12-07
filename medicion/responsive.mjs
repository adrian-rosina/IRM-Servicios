// P7 · Responsive: ninguna página debe tener scroll horizontal en 7 anchos, con y sin «reducir movimiento»
// (31 páginas × 7 anchos × 2 modos = 434 comprobaciones).
// Uso: node responsive.mjs <url base> <carpeta dist>
import { paginas, abrirChrome } from './comun.mjs';

const [,, base, dist] = process.argv;
if (!dist) { console.error('Uso: node responsive.mjs <url base> <carpeta dist>'); process.exit(1); }
const urls = paginas(dist);
const browser = await abrirChrome();
let n = 0; const fallos = [];
for (const rm of ['reduce', 'no-preference']) for (const w of [320, 360, 390, 768, 1024, 1280, 1440]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: rm });
  await ctx.route(/\.(mp4|webm)(\?|$)|googletagmanager/, (r) => r.abort());
  const page = await ctx.newPage();
  for (const u of urls) {
    await page.goto(base + u, { waitUntil: 'load' });
    n++;
    const d = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (d > 1) fallos.push(`${rm} ${u} a ${w} px: +${d} px`);
  }
  await ctx.close();
}
await browser.close();
console.log(`comprobaciones: ${n} · con scroll horizontal: ${fallos.length}`);
if (fallos.length) console.log(fallos.join('\n'));
