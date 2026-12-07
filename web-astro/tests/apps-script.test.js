// Pruebas del servidor de formularios (apps-script/leads-irm.gs) sin salir del ordenador.
//
// El archivo .gs es JavaScript normal que usa servicios de Google (SpreadsheetApp, MailApp…).
// Aquí se carga con el módulo `vm` de Node y se le dan versiones de mentira de esos servicios
// que solo apuntan lo que el script hace. Así se comprueba la lógica real del script
// —validación, antispam, límite de envíos— sin tocar la hoja ni mandar correos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as web from '../src/lib/lead.js';

const CODIGO = readFileSync(new URL('../../apps-script/leads-irm.gs', import.meta.url), 'utf8');
const CABECERAS_ANTIGUAS = 20; // columnas de la primera versión del script

// Crea un "Google" de mentira y carga el script dentro.
// `codigo` permite cargar otra versión del script (la antigua, para la prueba de regresión).
function cargarScript({ hojaExistente = false, falla = {}, codigo = CODIGO } = {}) {
  const filas = hojaExistente ? [Array.from({ length: CABECERAS_ANTIGUAS }, (_, i) => `col${i + 1}`)] : null;
  const estado = { filas, correos: [], cache: new Map(), cabecerasNuevas: null };
  const rango = { setFontWeight: () => rango, setBackground: () => rango, setFontColor: () => rango,
    setValues: (v) => { estado.cabecerasNuevas = v[0]; return rango; } };
  const hoja = {
    appendRow: (fila) => { estado.filas.push(fila); },
    getRange: () => rango,
    setFrozenRows() {}, setColumnWidth() {},
    getLastColumn: () => estado.filas[0].length,
  };
  const contexto = vm.createContext({
    console: { error() {}, log() {} },
    SpreadsheetApp: { openById: () => {
      if (falla.hoja) throw new Error('No se puede abrir la hoja: detalle interno');
      return { getSheetByName: () => (estado.filas ? hoja : null), insertSheet: () => { estado.filas = []; return hoja; } };
    } },
    MailApp: { sendEmail: (m) => { if (falla.email) throw new Error('cuota de correo agotada'); estado.correos.push(m); } },
    CacheService: { getScriptCache: () => ({ get: (k) => estado.cache.get(k) ?? null, put: (k, v) => estado.cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (texto) => ({ texto, setMimeType() { return this; } }) },
  });
  vm.runInContext(codigo, contexto);
  const leer = (nombre) => vm.runInContext(nombre, contexto);
  // Simula una petición POST tal como la recibe Apps Script.
  // 'form' (lo que manda la web): el cuerpo va codificado como formulario y los campos llegan en e.parameter.
  // 'json' / 'text/plain' (Zapier, Make): el cuerpo es JSON y e.parameter llega vacío.
  const post = (cuerpo, tipo = 'form') => {
    const evento = tipo === 'form'
      ? { postData: { type: 'application/x-www-form-urlencoded', contents: new URLSearchParams(cuerpo).toString() }, parameter: { ...cuerpo } }
      : { postData: { type: tipo === 'json' ? 'application/json' : tipo, contents: JSON.stringify(cuerpo) }, parameter: {} };
    return JSON.parse(leer('doPost')(evento).texto);
  };
  return { estado, leer, post, columnas: leer('COLUMNS') };
}

const LEAD = { fuente: 'web_contacto', nombre: 'Ana Prueba', telefono: '612 345 678', municipio: 'Pozuelo', consentimiento: 'si', t_ms: '15000' };
const celda = (s, fila, columna) => fila[s.columnas.indexOf(columna)];

test('S01 · las reglas del servidor y las de la web dan el mismo resultado', () => {
  const servidor = cargarScript().leer('validarLead');
  const casos = [
    {}, { nombre: 'Ana' }, { nombre: 'A', telefono: '612345678' }, { nombre: 'Ana', telefono: '6123' },
    { nombre: 'Ana', telefono: '+34 612 345 678' }, { nombre: 'Ana', telefono: '+351912345678', email: 'ana@' },
    { nombre: '  ', telefono: '983 12 34 56', email: 'a@b.es' }, { nombre: 'Ana', telefono: '612345678', mensaje: 'x'.repeat(1001) },
    { nombre: 'x'.repeat(81), telefono: '512345678' },
  ];
  for (const caso of casos) {
    // JSON.parse(JSON.stringify()) porque los objetos creados dentro de `vm` tienen otro prototipo
    assert.deepEqual(JSON.parse(JSON.stringify(servidor(caso))), web.validarLead(caso), JSON.stringify(caso));
  }
  assert.deepEqual(JSON.parse(JSON.stringify(cargarScript().leer('LIMITES'))), web.LIMITES);
});

test('S02 · un lead correcto se guarda, se avisa por email y responde ok', () => {
  const s = cargarScript();
  assert.deepEqual(s.post(LEAD), { ok: true });
  assert.equal(s.estado.filas.length, 2, 'cabecera + 1 lead');
  const fila = s.estado.filas[1];
  assert.equal(celda(s, fila, 'Fuente'), 'web_contacto');
  assert.equal(celda(s, fila, 'Nombre'), 'Ana Prueba');
  assert.equal(celda(s, fila, 'Municipio'), 'Pozuelo');
  assert.match(celda(s, fila, 'Consentimiento'), /^Sí · \d{4}-\d{2}-\d{2}T/);
  assert.equal(s.estado.correos.length, 1);
  assert.match(s.estado.correos[0].subject, /Nuevo lead · web_contacto · Ana Prueba/);
});

test('S03 · regresión: el script anterior guardaba vacíos los leads que mandaba la web', () => {
  // La web publicada enviaba JSON como text/plain y el script solo leía JSON si el tipo era
  // application/json: la fila se creaba sin nombre ni teléfono y el usuario veía «¡Recibido!».
  // Copia del script tal como estaba publicado (commit 81360c5). Va en un archivo para que la prueba
  // funcione también sin el historial de Git, por ejemplo al descargar el ZIP del repositorio.
  const ANTIGUO = readFileSync(new URL('./fixtures/leads-irm-anterior.gs', import.meta.url), 'utf8');
  const viejo = cargarScript({ codigo: ANTIGUO });
  viejo.post(LEAD, 'text/plain;charset=utf-8');
  assert.equal(celda(viejo, viejo.estado.filas[1], 'Teléfono'), '', 'así fallaba');
  // El formato que manda ahora la web lo entienden el script antiguo y el nuevo,
  // así que la web corregida funciona aunque el script todavía no se haya actualizado.
  const viejoForm = cargarScript({ codigo: ANTIGUO });
  viejoForm.post(LEAD, 'form');
  assert.equal(celda(viejoForm, viejoForm.estado.filas[1], 'Teléfono'), '612 345 678');
  const nuevo = cargarScript();
  nuevo.post(LEAD, 'text/plain;charset=utf-8');
  assert.equal(celda(nuevo, nuevo.estado.filas[1], 'Teléfono'), '612 345 678', 'el nuevo también lee JSON en text/plain');
});

test('S04 · un formulario web con datos incorrectos se rechaza y no se guarda', () => {
  const s = cargarScript();
  const r = s.post({ ...LEAD, telefono: '6123', email: 'ana@' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errores).sort(), ['email', 'telefono']);
  assert.equal(s.estado.filas, null, 'ni siquiera se abre la hoja');
  assert.equal(s.estado.correos.length, 0);
});

test('S05 · campo trampa relleno: responde ok pero no guarda ni avisa', () => {
  const s = cargarScript();
  assert.deepEqual(s.post({ ...LEAD, contacto_url: 'http://spam.example' }), { ok: true });
  assert.equal(s.estado.filas, null);
  assert.equal(s.estado.correos.length, 0);
});

test('S06 · un texto que empieza como una fórmula se guarda como texto', () => {
  const s = cargarScript();
  s.post({ ...LEAD, nombre: '=IMPORTXML("http://malo.example","//a")', mensaje: '@SUM(1+1)' });
  const fila = s.estado.filas[1];
  assert.equal(celda(s, fila, 'Nombre')[0], "'");
  assert.equal(celda(s, fila, 'Mensaje')[0], "'");
  assert.equal(celda(s, fila, 'Municipio'), 'Pozuelo', 'el texto normal no cambia');
});

test('S07 · límite: el cuarto envío del mismo teléfono en una hora se rechaza', () => {
  const s = cargarScript();
  for (let i = 0; i < 3; i++) assert.equal(s.post(LEAD).ok, true);
  assert.deepEqual(s.post({ ...LEAD, telefono: '+34 612-345-678' }), { ok: false, error: 'limite' }, 'mismo número escrito de otra forma');
  assert.equal(s.estado.filas.length, 1 + 3);
  assert.equal(s.post({ ...LEAD, telefono: '699 111 222' }).ok, true, 'otro teléfono sí entra');
});

test('S08 · si falla el email, el lead queda guardado y el usuario recibe ok', () => {
  const s = cargarScript({ falla: { email: true } });
  assert.deepEqual(s.post(LEAD), { ok: true });
  assert.equal(s.estado.filas.length, 2);
});

test('S09 · un fallo interno responde con error genérico, sin detalles', () => {
  const s = cargarScript({ falla: { hoja: true } });
  assert.deepEqual(s.post(LEAD), { ok: false, error: 'interno' });
});

test('S10 · un lead de Meta Ads se guarda siempre, con sus nombres de campo', () => {
  const s = cargarScript();
  const r = s.post({ lead_id: '123', full_name: 'Luis Meta', phone_number: '+34699111222', city: 'Getafe', ad_name: 'Otoño 2026' }, 'json');
  assert.deepEqual(r, { ok: true });
  const fila = s.estado.filas[1];
  assert.equal(celda(s, fila, 'Fuente'), 'meta_ads');
  assert.equal(celda(s, fila, 'Nombre'), 'Luis Meta');
  assert.equal(celda(s, fila, 'Teléfono'), "'+34699111222", 'el + inicial se guarda como texto');
  assert.equal(celda(s, fila, 'Campaña'), 'Otoño 2026');
  // Aunque venga incompleto no se pierde: se anota un aviso
  s.post({ fuente: 'meta_ads', full_name: 'Sin teléfono' }, 'json');
  assert.match(celda(s, s.estado.filas[2], 'Aviso'), /Datos incompletos: telefono/);
});

test('S11 · un envío hecho en menos de 2 segundos se marca para revisar', () => {
  const s = cargarScript();
  s.post({ ...LEAD, t_ms: '800' });
  assert.match(celda(s, s.estado.filas[1], 'Aviso'), /menos de 2 s/);
});

test('S12 · una hoja creada con la versión anterior recibe las cabeceras nuevas', () => {
  const s = cargarScript({ hojaExistente: true });
  s.post(LEAD);
  assert.deepEqual(JSON.parse(JSON.stringify(s.estado.cabecerasNuevas)), ['Consentimiento', 'Aviso']);
});
