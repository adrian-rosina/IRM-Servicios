// Prueba de extremo a extremo de los formularios en un navegador real (Chrome).
//
// Cómo se usa:   npm run build && npm run test:e2e
//
// Sirve la web ya compilada (carpeta dist/), abre las páginas con formulario y actúa como un
// usuario. Las peticiones al Apps Script NO salen a internet: Playwright las intercepta y
// responde lo que cada caso necesita (éxito, error, caída de red…). Así se prueban todos los
// caminos sin escribir nada en la hoja de leads real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const PUERTO = 4399;
const BASE = `http://127.0.0.1:${PUERTO}`;
const APPS_SCRIPT = /script\.google\.com/;
const FORMULARIOS = {
  '/': 'web_home',
  '/demostracion/': 'web_demostracion',
  '/contacto/': 'web_contacto',
  '/lp/fincas-bodas-2027/': 'web_lp_fincas_2027',
  '/lp/ultimas-instalaciones-2026/': 'web_lp_ultimas_2026',
};

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };

let servidor, navegador;

before(async () => {
  // Servidor de archivos mínimo para la carpeta dist/ (lo mismo que hace el alojamiento).
  servidor = createServer(async (req, res) => {
    let ruta = normalize(decodeURIComponent(new URL(req.url, BASE).pathname));
    if (ruta.endsWith('/')) ruta += 'index.html';
    try {
      const datos = await readFile(join(DIST, ruta));
      res.writeHead(200, { 'content-type': TIPOS[extname(ruta)] ?? 'application/octet-stream' }).end(datos);
    } catch { res.writeHead(404).end('No encontrado'); }
  });
  await new Promise((listo) => servidor.listen(PUERTO, '127.0.0.1', listo));
  navegador = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] }
    : { channel: 'chrome' });
});

after(async () => { await navegador?.close(); servidor?.close(); });

// Abre una página con el Apps Script simulado. `respuesta` decide qué contesta el "servidor".
async function abrir(ruta, respuesta = { ok: true }) {
  const contexto = await navegador.newContext({ reducedMotion: 'reduce' });
  const pagina = await contexto.newPage();
  const peticiones = [];
  const peticionesTipo = [];
  await pagina.route(/googletagmanager/, (r) => r.abort());
  await pagina.route(/\.(mp4|webm)(\?|$)/, (r) => r.abort());
  await pagina.route(APPS_SCRIPT, async (ruta) => {
    peticiones.push(Object.fromEntries(new URLSearchParams(ruta.request().postData() ?? '')));
    peticionesTipo.push(ruta.request().headers()['content-type'] ?? '');
    if (respuesta === 'caida') return ruta.abort('failed');
    if (respuesta === 'lenta') return; // no contesta nunca: tiene que saltar el tiempo máximo
    await ruta.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: JSON.stringify(respuesta),
    });
  });
  await pagina.goto(BASE + ruta, { waitUntil: 'load' });
  const form = pagina.locator('form[data-irm-form]');
  await form.scrollIntoViewIfNeeded();
  return { pagina, form, peticiones, peticionesTipo, cerrar: () => contexto.close() };
}

async function rellenarContacto(form, datos = {}) {
  const d = { nombre: 'PRUEBA Automática', telefono: '612 345 678', municipio: 'Pozuelo de Alarcón', tipo: 'particular', ...datos };
  await form.locator('[name="nombre"]').fill(d.nombre);
  await form.locator('[name="telefono"]').fill(d.telefono);
  await form.locator('[name="municipio"]').fill(d.municipio);
  await form.locator('[name="tipo"]').selectOption(d.tipo);
  if (d.email !== undefined) await form.locator('[name="email"]').fill(d.email);
  if (d.rgpd !== false) await form.locator('[name="rgpd"]').check();
}
const enviar = (form) => form.locator('button[type="submit"]').click();
const estado = (form) => form.locator('.irm-form-status');

test('E01 · enviar vacío no hace ninguna petición y marca los campos obligatorios', async () => {
  const { pagina, form, peticiones, cerrar } = await abrir('/contacto/');
  await enviar(form);
  await estado(form).waitFor({ state: 'visible' });
  const invalidos = await form.locator('[aria-invalid="true"]').evaluateAll((els) => els.map((e) => e.name));
  assert.deepEqual(invalidos.sort(), ['municipio', 'nombre', 'rgpd', 'telefono', 'tipo']);
  assert.match(await estado(form).innerText(), /Revisa los 5 campos marcados/);
  assert.equal(await pagina.evaluate(() => document.activeElement.name), 'nombre', 'el foco va al primer campo con error');
  // Cada error está enlazado a su campo con aria-describedby
  const descrito = await form.locator('[name="telefono"]').getAttribute('aria-describedby');
  assert.equal(await pagina.locator(`#${descrito}`).innerText(), 'Este campo es obligatorio.');
  assert.equal(peticiones.length, 0);
  await cerrar();
});

test('E02 · teléfono y email mal escritos dan su mensaje y no se envía', async () => {
  const { pagina, form, peticiones, cerrar } = await abrir('/contacto/');
  await rellenarContacto(form, { telefono: '6123', email: 'ana@', municipio: '' });
  await enviar(form);
  await estado(form).waitFor({ state: 'visible' });
  assert.equal(await pagina.evaluate(() => document.activeElement.name), 'telefono', 'el foco va al primer error en el orden de la pantalla');
  assert.match(await form.locator('#c-tel-error').innerText(), /teléfono válido/);
  assert.match(await form.locator('#c-email-error').innerText(), /Revisa el email/);
  assert.equal(peticiones.length, 0);
  await cerrar();
});

test('E03 · al corregir un campo desaparece su error', async () => {
  const { form, cerrar } = await abrir('/contacto/');
  await rellenarContacto(form, { telefono: '6123' });
  await enviar(form);
  await form.locator('#c-tel-error').waitFor();
  await form.locator('[name="telefono"]').fill('612345678');
  assert.equal(await form.locator('#c-tel-error').count(), 0);
  assert.equal(await form.locator('[name="telefono"]').getAttribute('aria-invalid'), null);
  await cerrar();
});

test('E04 · envío correcto: confirma, vacía el formulario y manda los datos esperados', async () => {
  const { pagina, form, peticiones, peticionesTipo, cerrar } = await abrir('/contacto/?utm_source=meta&utm_campaign=otono&fbclid=abc123');
  await rellenarContacto(form, { email: 'prueba@ejemplo.es' });
  await enviar(form);
  await form.locator('.irm-form-status.is-ok').waitFor();
  assert.match(await estado(form).innerText(), /¡Recibido!/);
  assert.equal(await form.locator('[name="nombre"]').inputValue(), '', 'el formulario se vacía');
  assert.equal(peticiones.length, 1);
  const p = peticiones[0];
  assert.equal(p.fuente, 'web_contacto');
  assert.equal(p.nombre, 'PRUEBA Automática');
  assert.equal(p.telefono, '612 345 678');
  assert.equal(p.consentimiento, 'si');
  assert.equal(p.utm_source, 'meta');
  assert.equal(p.utm_campaign, 'otono');
  assert.equal(p.fbclid, 'abc123');
  assert.match(p.landing_url, /^\/contacto\/\?utm_source=meta/);
  assert.ok(Number(p.t_ms) > 0);
  assert.equal('rgpd' in p, false);
  assert.equal('contacto_url' in p, false, 'el campo trampa no se envía');
  assert.match(peticionesTipo[0], /^application\/x-www-form-urlencoded/, 'se envía como formulario, no como JSON');
  const eventos = await pagina.evaluate(() => (window.dataLayer || []).filter((e) => e.event === 'generate_lead'));
  assert.deepEqual(eventos, [{ event: 'generate_lead', fuente: 'web_contacto' }]);
  await cerrar();
});

test('E05 · si el servidor rechaza un campo, el error aparece en ese campo', async () => {
  const { form, cerrar } = await abrir('/contacto/', { ok: false, errores: { telefono: 'Escribe un teléfono válido, por ejemplo 612 345 678.' } });
  await rellenarContacto(form);
  await enviar(form);
  await form.locator('#c-tel-error').waitFor();
  assert.equal(await form.locator('.irm-form-status.is-ok').count(), 0);
  assert.equal(await form.locator('[name="nombre"]').inputValue(), 'PRUEBA Automática', 'no se pierden los datos escritos');
  await cerrar();
});

test('E06 · si el servidor falla sin detalle, se ofrece WhatsApp con los datos ya escritos', async () => {
  const { form, cerrar } = await abrir('/contacto/', { ok: false, error: 'interno' });
  await rellenarContacto(form);
  await enviar(form);
  await form.locator('.irm-form-status.is-err').waitFor();
  assert.match(await estado(form).innerText(), /No hemos podido enviar/);
  const wa = decodeURIComponent(await estado(form).locator('a[href^="https://wa.me/"]').getAttribute('href'));
  assert.match(wa, /Nombre: PRUEBA Automática/);
  assert.match(wa, /Municipio: Pozuelo de Alarcón/);
  const boton = estado(form).locator('a.irm-btn');
  const [color, fondo] = await boton.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  assert.notEqual(color, fondo, 'el texto del botón se distingue del fondo');
  assert.equal(color, 'rgb(255, 255, 255)');
  assert.equal(await form.locator('button[type="submit"]').isDisabled(), false, 'se puede reintentar');
  await cerrar();
});

test('E07 · sin conexión no se da por enviado', async () => {
  const { form, cerrar } = await abrir('/contacto/', 'caida');
  await rellenarContacto(form);
  await enviar(form);
  await form.locator('.irm-form-status.is-err').waitFor();
  assert.equal(await form.locator('.irm-form-status.is-ok').count(), 0);
  await cerrar();
});

test('E08 · campo trampa relleno (robot): parece enviado pero no sale ninguna petición', async () => {
  const { form, peticiones, cerrar } = await abrir('/contacto/');
  await rellenarContacto(form);
  await form.locator('[name="contacto_url"]').evaluate((el) => { el.value = 'http://spam.example'; });
  await enviar(form);
  await form.locator('.irm-form-status.is-ok').waitFor();
  assert.equal(peticiones.length, 0);
  await cerrar();
});

test('E09 · el campo trampa no se ve ni se alcanza con el teclado', async () => {
  const { form, cerrar } = await abrir('/contacto/');
  const trampa = form.locator('[name="contacto_url"]');
  assert.equal(await trampa.getAttribute('tabindex'), '-1');
  assert.equal(await form.locator('.irm-hp').getAttribute('aria-hidden'), 'true');
  const caja = await trampa.boundingBox();
  assert.ok(caja.x < 0, 'queda fuera de la pantalla');
  await cerrar();
});

test('E10 · doble clic en enviar solo manda una petición', async () => {
  const { form, peticiones, cerrar } = await abrir('/contacto/');
  await rellenarContacto(form);
  await form.locator('button[type="submit"]').dblclick();
  await form.locator('.irm-form-status.is-ok').waitFor();
  assert.equal(peticiones.length, 1);
  await cerrar();
});

test('E11 · si el servidor no contesta en 12 s se avisa del error', async () => {
  const { pagina, form, cerrar } = await abrir('/contacto/', 'lenta');
  await pagina.clock.install();
  await rellenarContacto(form);
  await enviar(form);
  assert.equal(await form.locator('button[type="submit"]').innerText(), 'Enviando…');
  await pagina.clock.fastForward(12500);
  await form.locator('.irm-form-status.is-err').waitFor();
  await cerrar();
});

test('E12 · todo el formulario se puede completar solo con el teclado', async () => {
  const { pagina, form, peticiones, cerrar } = await abrir('/contacto/');
  await form.locator('[name="nombre"]').focus();
  await pagina.keyboard.type('PRUEBA Teclado');
  await pagina.keyboard.press('Tab'); await pagina.keyboard.type('612345678');
  await pagina.keyboard.press('Tab'); // email (opcional)
  await pagina.keyboard.press('Tab'); await pagina.keyboard.type('Boadilla');
  await pagina.keyboard.press('Tab'); await pagina.keyboard.press('ArrowDown'); // Soy: primera opción
  await pagina.keyboard.press('Tab'); // metros
  await pagina.keyboard.press('Tab'); // mensaje
  await pagina.keyboard.press('Tab'); await pagina.keyboard.press('Space'); // privacidad
  assert.equal(await pagina.evaluate(() => document.activeElement.name), 'rgpd', 'el tabulador no pasa por el campo trampa');
  await pagina.keyboard.press('Enter');
  await form.locator('.irm-form-status.is-ok').waitFor();
  assert.equal(peticiones[0].nombre, 'PRUEBA Teclado');
  assert.equal(peticiones[0].tipo, 'particular');
  await cerrar();
});

for (const [ruta, fuente] of Object.entries(FORMULARIOS)) {
  test(`E13 · ${ruta} valida antes de enviar y manda la fuente «${fuente}»`, async () => {
    const { form, peticiones, cerrar } = await abrir(ruta);
    await enviar(form);
    await form.locator('.irm-form-status.is-err').waitFor();
    assert.equal(peticiones.length, 0);
    assert.equal(await form.locator('[name="contacto_url"]').count(), 1, 'lleva campo trampa');
    // Rellena lo mínimo de cada formulario y envía
    await form.locator('[name="nombre"]').fill('PRUEBA Automática');
    await form.locator('[name="telefono"]').fill('612345678');
    for (const sel of await form.locator('select[required]').all()) await sel.selectOption({ index: 1 });
    for (const inp of await form.locator('input[type="text"][required]').all()) if (!(await inp.inputValue())) await inp.fill('Dato de prueba');
    await form.locator('[name="rgpd"]').check();
    await enviar(form);
    await form.locator('.irm-form-status.is-ok').waitFor();
    assert.equal(peticiones.length, 1);
    assert.equal(peticiones[0].fuente, fuente);
    await cerrar();
  });
}
