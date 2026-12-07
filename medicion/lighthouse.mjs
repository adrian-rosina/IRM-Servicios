// P5 · Rendimiento con Lighthouse en móvil y escritorio.
// Cada página se mide varias veces y se guarda la pasada mediana (ordenadas por puntuación de rendimiento).
// Uso: node lighthouse.mjs <url base> <salida.json> [--veces=3] [--solo-movil] [/ruta/ …]
// Sin rutas, mide las seis plantillas de comun.mjs.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PLANTILLAS } from './comun.mjs';

const args = process.argv.slice(2);
const [base, salida] = args.filter((a) => !a.startsWith('--') && !a.startsWith('/'));
if (!base || !salida) { console.error('Uso: node lighthouse.mjs <url base> <salida.json> [--veces=3] [--solo-movil] [/ruta/ …]'); process.exit(1); }
const veces = Number((args.find((a) => a.startsWith('--veces=')) || '--veces=3').split('=')[1]);
const modos = args.includes('--solo-movil') ? ['movil'] : ['movil', 'escritorio'];
const rutas = args.filter((a) => a.startsWith('/'));
const paginas = rutas.length ? rutas : PLANTILLAS;
const lighthouse = join(import.meta.dirname, 'node_modules', '.bin', 'lighthouse');
const tmp = mkdtempSync(join(tmpdir(), 'lh-'));

// Elemento que marca el LCP y sus cuatro fases (TTFB, retraso de carga, carga y retraso de pintado)
function lcpDetalle(a) {
  const out = { el: '?', fases: {} };
  for (const it of a['largest-contentful-paint-element']?.details?.items || []) {
    if (it.type !== 'table') continue;
    for (const fila of it.items) {
      if (fila.node && out.el === '?') out.el = fila.node.selector || fila.node.snippet || '?';
      if (fila.phase) out.fases[fila.phase] = Math.round(fila.timing);
    }
  }
  return out;
}

const res = {};
for (const p of paginas) {
  res[p] = { lcps: {} };
  for (const modo of modos) {
    const pasadas = [];
    for (let i = 0; i < veces; i++) {
      const f = join(tmp, `${modo}-${i}.json`);
      try {
        execFileSync(lighthouse, [base + p, '--quiet', '--chrome-flags=--headless=new --no-sandbox --disable-gpu', '--output=json', `--output-path=${f}`,
          '--only-categories=performance,accessibility,best-practices,seo', ...(modo === 'escritorio' ? ['--preset=desktop'] : [])], { stdio: 'ignore', timeout: 240000 });
      } catch { /* Lighthouse puede salir con error y dejar el informe escrito */ }
      const r = JSON.parse(readFileSync(f, 'utf8')), a = r.audits, c = r.categories;
      pasadas.push({
        perf: Math.round(c.performance.score * 100), a11y: Math.round(c.accessibility.score * 100), bp: Math.round(c['best-practices'].score * 100), seo: Math.round(c.seo.score * 100),
        lcp: Math.round(a['largest-contentful-paint'].numericValue), fcp: Math.round(a['first-contentful-paint'].numericValue), tbt: Math.round(a['total-blocking-time'].numericValue),
        cls: +a['cumulative-layout-shift'].numericValue.toFixed(3), si: Math.round(a['speed-index'].numericValue), ...lcpDetalle(a),
      });
    }
    pasadas.sort((x, y) => x.perf - y.perf || y.lcp - x.lcp);
    const m = pasadas[Math.floor(pasadas.length / 2)];
    res[p][modo] = m;
    res[p].lcps[modo] = pasadas.map((x) => x.lcp);
    console.log(`${p.padEnd(40)} ${modo.padEnd(10)} rend ${String(m.perf).padStart(3)}  LCP ${(m.lcp / 1000).toFixed(2)} s  FCP ${(m.fcp / 1000).toFixed(2)} s  TBT ${m.tbt}  CLS ${m.cls}  acc ${m.a11y}  bp ${m.bp}  seo ${m.seo}  (${m.el.slice(-60)})`);
  }
}
rmSync(tmp, { recursive: true, force: true });
writeFileSync(salida, JSON.stringify(res, null, 1));
