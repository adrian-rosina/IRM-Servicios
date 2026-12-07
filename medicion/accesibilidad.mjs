// P3 · Accesibilidad con axe-core: reglas WCAG 2.0, 2.1 y 2.2 de nivel A y AA y buenas prácticas,
// en todas las páginas a 1280 y a 390 px (31 × 2 = 62 comprobaciones).
// Uso: node accesibilidad.mjs <url base> <carpeta dist> <salida.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { paginas, abrirChrome } from './comun.mjs';

const [,, base, dist, salida] = process.argv;
if (!salida) { console.error('Uso: node accesibilidad.mjs <url base> <carpeta dist> <salida.json>'); process.exit(1); }
const axe = readFileSync(join(import.meta.dirname, 'node_modules/axe-core/axe.min.js'), 'utf8');
const browser = await abrirChrome();
const res = {};
for (const w of [1280, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route(/\.(mp4|webm)(\?|$)/, (r) => r.abort());
  await ctx.route(/googletagmanager|script\.google\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  for (const u of paginas(dist)) {
    await page.goto(base + u, { waitUntil: 'load' });
    await page.evaluate(async () => { await document.fonts.ready; await new Promise((r) => setTimeout(r, 1300)); });
    await page.addScriptTag({ content: axe });
    res[`${u}@${w}`] = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations', 'incomplete'] });
      return { passes: r.passes.length, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) })), incomplete: r.incomplete.map((v) => v.id + ':' + v.nodes.length) };
    });
  }
  await ctx.close();
}
await browser.close();
writeFileSync(salida, JSON.stringify(res, null, 1));
const limpias = Object.values(res).filter((r) => !r.violations.length).length;
console.log(`axe-core ${JSON.parse(readFileSync(join(import.meta.dirname, 'node_modules/axe-core/package.json'), 'utf8')).version} · comprobaciones: ${Object.keys(res).length} · sin incumplimientos: ${limpias}`);
const agg = {};
for (const r of Object.values(res)) for (const v of r.violations) { const a = (agg[v.id] ||= { impact: v.impact, comprobaciones: 0, nodos: 0 }); a.comprobaciones++; a.nodos += v.n; }
for (const [id, a] of Object.entries(agg)) console.log(`  ${id} (${a.impact}): ${a.comprobaciones} comprobaciones, ${a.nodos} elementos`);
