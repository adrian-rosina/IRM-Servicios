// P8, P10 y consola · Comprobaciones en el navegador: imágenes que cargan y errores de consola en todas las
// páginas, orden del teclado y enlace «Saltar al contenido», menú del móvil con teclado y banner de cookies
// (Google Tag Manager no se pide hasta aceptar).
// Uso: node navegador.mjs <url base> <carpeta dist> <salida.json>
import { writeFileSync } from 'node:fs';
import { paginas, abrirChrome } from './comun.mjs';
const [,, base, dist, salida] = process.argv;
if (!salida) { console.error('Uso: node navegador.mjs <url base> <carpeta dist> <salida.json>'); process.exit(1); }
const urls = paginas(dist);
const browser = await abrirChrome();
const rep = { paginas: urls.length };

// 1. Imágenes cargadas y errores de consola (1280 y 390 px)
rep.imagenes = { total: 0, pendientes: 0, rotas: [] }; rep.consola = [];
for (const w of [1280, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route(/\.(mp4|webm)(\?|$)/, (r) => r.abort());
  await ctx.route(/googletagmanager|script\.google\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/mp4|webm|ERR_FAILED/.test(m.text())) rep.consola.push(page.url().replace(base, '') + ': ' + m.text().slice(0, 120)); });
  page.on('response', (res) => { if (res.request().resourceType() === 'image' && res.status() >= 400) rep.imagenes.rotas.push(`${page.url().replace(base, '')}@${w}: ${res.url().replace(base, '')} (HTTP ${res.status()})`); });
  page.on('requestfailed', (req) => { if (req.resourceType() === 'image') rep.imagenes.rotas.push(`${page.url().replace(base, '')}@${w}: ${req.url().replace(base, '')} (falla la petición)`); });
  page.on('pageerror', (e) => rep.consola.push(page.url().replace(base, '') + ': EXCEPCIÓN ' + String(e).slice(0, 120)));
  for (const u of urls) {
    await page.goto(base + u, { waitUntil: 'load' });
    await page.evaluate(async () => { for (let y = 0; y <= document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
    await page.waitForLoadState('networkidle');
    // Rota: la petición falla, el servidor responde con error o el archivo llega pero no se puede mostrar.
    // Las imágenes con carga diferida que no han entrado en pantalla (por ejemplo, en un carrusel horizontal)
    // todavía no se han pedido: se cuentan aparte como pendientes, no como rotas.
    const r = await page.evaluate(() => [...document.images].map((i) => ({ src: i.currentSrc || i.src, cargada: i.complete, rota: i.complete && i.naturalWidth === 0 })));
    rep.imagenes.total += r.length;
    rep.imagenes.pendientes += r.filter((i) => !i.cargada).length;
    r.filter((i) => i.rota).forEach((i) => rep.imagenes.rotas.push(`${u}@${w}: ${i.src.replace(base, '')}`));
  }
  await ctx.close();
}

// 2. Teclado: orden de tabulación en la home y foco visible
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('irm_consent', JSON.stringify({ v: 1, ts: 1, necessary: true, analytics: false, marketing: false })); } catch (e) {} });
  await ctx.route(/\.(mp4|webm)(\?|$)|googletagmanager/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'load' });
  const paradas = [];
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    paradas.push(await page.evaluate(() => { const e = document.activeElement, cs = getComputedStyle(e), r = e.getBoundingClientRect();
      return { tag: e.tagName.toLowerCase(), texto: (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30), href: e.getAttribute('href') || '', foco: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.top < innerHeight }; }));
  }
  rep.teclado = { primera: paradas[0], paradas: paradas.map((p) => `${p.tag}[${p.texto}]${p.foco ? '' : ' SIN-FOCO'}${p.visible ? '' : ' NO-VISIBLE'}`) };
  // Activar el enlace de salto
  await page.goto(base + '/precios/', { waitUntil: 'load' });
  await page.keyboard.press('Tab');
  const salto = await page.evaluate(() => document.activeElement.getAttribute('href'));
  await page.keyboard.press('Enter');
  rep.teclado.salto = { href: salto, focoTras: await page.evaluate(() => document.activeElement.id || document.activeElement.tagName), hash: await page.evaluate(() => location.hash) };
  // Menú móvil con teclado
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/', { waitUntil: 'load' });
  const ham = page.locator('[data-hamburger]');
  await ham.focus(); await page.keyboard.press('Enter');
  rep.teclado.menuMovil = { expandido: await ham.getAttribute('aria-expanded') };
  await page.keyboard.press('Escape');
  rep.teclado.menuMovil.trasEscape = await ham.getAttribute('aria-expanded');
  await ctx.close();
}

// 3. Consentimiento: Google Tag Manager solo se pide después de aceptar
{
  const probar = async (accion) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.route(/\.(mp4|webm)(\?|$)/, (r) => r.abort());
    const gtm = [];
    await ctx.route(/googletagmanager\.com/, (r) => { gtm.push(r.request().url().split('?')[0]); r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForTimeout(600);
    const antes = gtm.length;
    const banner = page.locator('#irm-cookies');
    const visible = await banner.isVisible();
    if (accion) { await banner.locator(`[data-action="${accion}"]`).click(); await page.waitForTimeout(500); }
    const consent = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('irm_consent')); } catch (e) { return null; } });
    const estado = await page.evaluate(() => (window.dataLayer || []).filter((x) => x[0] === 'consent').map((x) => x[1] + ':' + x[2].analytics_storage + '/' + x[2].ad_storage));
    // Segunda visita: se recuerda la elección
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500);
    const r = { bannerAlEntrar: visible, gtmAntesDeElegir: antes, gtmTrasElegir: gtm.length - antes > 0 || (accion === 'accept-all' && gtm.length > 0), consent: consent && { analytics: consent.analytics, marketing: consent.marketing }, modoConsentimiento: estado, bannerEnSegundaVisita: await banner.isVisible(), gtmTotal: gtm.length };
    await ctx.close(); return r;
  };
  rep.cookies = { sinElegir: await probar(null), rechazar: await probar('reject'), aceptar: await probar('accept-all') };
}
await browser.close();
writeFileSync(salida, JSON.stringify(rep, null, 1));
console.log(JSON.stringify(rep, null, 1));
