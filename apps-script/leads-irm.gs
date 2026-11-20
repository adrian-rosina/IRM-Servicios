/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  LEADS IRM · Google Apps Script                               ║
 * ║  Recibe leads de los 5 formularios web + Meta Lead Ads        ║
 * ║  los escribe en el Sheet y envía email a info@irmservicios.com║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * Es el "servidor" de los formularios. La web es estática y no tiene backend propio,
 * así que el navegador envía los datos aquí (FormHandler.astro) y este script:
 *   1. Descarta los envíos de robots (campo trampa).
 *   2. Vuelve a validar los datos: el servidor no se fía de lo que validó el navegador.
 *   3. Limita los envíos repetidos.
 *   4. Guarda el lead en la hoja, protegiendo las celdas frente a fórmulas.
 *   5. Avisa por email.
 *   6. Responde en JSON para que la web pueda confirmar o mostrar el error.
 *
 * INSTALACIÓN (solo la primera vez):
 *  1. Crea un Google Sheet nuevo (nombre sugerido: "LEADS IRM").
 *  2. Menú del Sheet: Extensiones > Apps Script.
 *  3. Pega este archivo entero en el editor (reemplaza todo lo que haya).
 *  4. Cambia la constante SHEET_ID con el ID de tu Sheet
 *     (está en la URL: docs.google.com/spreadsheets/d/XXXXX/edit).
 *  5. Guarda y nombra el proyecto "LEADS IRM webhook".
 *  6. Despliega:
 *       Implementar > Nueva implementación > Tipo: Aplicación web
 *       - Ejecutar como: Yo
 *       - Quién tiene acceso: Cualquier usuario  ← obligatorio para que la web pueda enviar
 *  7. Copia la URL que termina en /exec y pégala en web-astro/src/data/forms.ts.
 *
 * PARA ACTUALIZAR EL CÓDIGO sin que cambie la URL:
 *  Implementar > Gestionar implementaciones > lápiz > Versión: "Nueva versión" > Implementar.
 *
 *  Para probar: entra en el /exec desde el navegador. Debes ver
 *  {"ok":true,"msg":"IRM Leads webhook alive"}.
 *
 * META LEAD ADS: Zapier o Make pueden hacer POST a esta misma URL con JSON y
 * "fuente":"meta_ads". Esos leads no pasan por el filtro de los formularios web.
 */

const SHEET_ID = 'REEMPLAZAR_POR_ID_DEL_SHEET';
const SHEET_NAME = 'Leads';
const NOTIFY_EMAIL = 'info@irmservicios.com';

const CAMPO_TRAMPA = 'contacto_url';   // debe coincidir con FormExtras.astro
const MAX_POR_TELEFONO_Y_HORA = 3;     // envíos del mismo teléfono en una hora
const MAX_POR_MINUTO = 20;             // envíos web totales en un minuto

const COLUMNS = [
  'Timestamp', 'Fuente', 'Campaña',
  'Nombre', 'Teléfono', 'Email',
  'Municipio', 'm²', 'Tipo', 'Finca', 'Pendiente',
  'Mensaje',
  'UTM Source', 'UTM Medium', 'UTM Campaign', 'gclid', 'fbclid',
  'Landing URL', 'User Agent', 'IP',
  'Consentimiento', 'Aviso'
];

// ───────────────────────── Entrada ─────────────────────────

function doPost(e) {
  try {
    const raw = _leerCuerpo(e);

    // 1. Robots: si el campo trampa viene relleno se descarta, pero se responde "ok"
    //    para no dar pistas de que se ha detectado.
    if (raw[CAMPO_TRAMPA]) return _json({ ok: true });

    const data = _normalize(raw);
    const esWeb = data.fuente.indexOf('web') === 0;
    const avisos = [];

    // 2. Validación en servidor. Los formularios web con datos incorrectos se rechazan;
    //    los leads de Meta se guardan siempre (ya son de pago) y solo se anota el aviso.
    const validacion = validarLead(data);
    if (!validacion.ok) {
      if (esWeb) return _json({ ok: false, errores: validacion.errores });
      avisos.push('Datos incompletos: ' + Object.keys(validacion.errores).join(', '));
    }

    // 3. Límite de envíos
    if (esWeb && _superaLimite(data.telefono)) return _json({ ok: false, error: 'limite' });

    const tiempo = Number(raw.t_ms);
    if (esWeb && tiempo > 0 && tiempo < 2000) avisos.push('Enviado en menos de 2 s: revisar');

    const consentimiento = raw.consentimiento === 'si'
      ? 'Sí · ' + new Date().toISOString()
      : (esWeb ? 'No consta' : '');

    const row = [
      new Date(),
      data.fuente,
      data.campana || data.utm_campaign,
      data.nombre,
      data.telefono,
      data.email,
      data.municipio,
      data.m2,
      data.tipo,
      data.finca,
      data.pendiente,
      data.mensaje,
      data.utm_source,
      data.utm_medium,
      data.utm_campaign,
      data.gclid,
      data.fbclid,
      data.landing_url,
      data.user_agent,
      data.ip,
      consentimiento,
      avisos.join(' · ')
    ].map(_celdaSegura);

    // 4. Guardar. El bloqueo evita que dos envíos simultáneos escriban en la misma fila.
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      _getOrInitSheet().appendRow(row);
    } finally {
      lock.releaseLock();
    }

    // 5. Aviso por email. Si falla, el lead ya está guardado: no se devuelve error al usuario.
    try {
      MailApp.sendEmail({
        to: NOTIFY_EMAIL,
        subject: '[IRM] Nuevo lead · ' + data.fuente + ' · ' + (data.nombre || 'sin nombre'),
        body: [
          '--- Nuevo lead recibido ---',
          '',
          COLUMNS.map(function (c, i) { return c + ': ' + row[i]; }).join('\n'),
          '',
          'Lo tienes en el Sheet "LEADS IRM".'
        ].join('\n'),
        replyTo: emailValido(data.email) ? data.email : NOTIFY_EMAIL
      });
    } catch (errorEmail) {
      console.error('No se pudo enviar el email de aviso: ' + errorEmail);
    }

    return _json({ ok: true });
  } catch (err) {
    // El detalle se queda en el registro de Apps Script; al navegador no se le dan pistas internas.
    console.error(err);
    return _json({ ok: false, error: 'interno' });
  }
}

function doGet() {
  return _json({ ok: true, msg: 'IRM Leads webhook alive' });
}

// ───────────────────── Validación (copia de src/lib/lead.js) ─────────────────────
// Apps Script no puede importar módulos, así que las reglas están repetidas aquí.
// tests/apps-script.test.js comprueba que esta copia y la de la web responden igual.

const LIMITES = {
  nombre: 80, telefono: 20, email: 120, municipio: 80, finca: 120,
  m2: 40, tipo: 40, pendiente: 20, mensaje: 1000
};

const MENSAJES = {
  obligatorio: 'Este campo es obligatorio.',
  nombre: 'Escribe tu nombre (al menos 2 letras).',
  telefono: 'Escribe un teléfono válido, por ejemplo 612 345 678.',
  email: 'Revisa el email: le falta algo, por ejemplo la @.',
  largo: 'Este texto es demasiado largo.'
};

function normalizarTelefono(valor) {
  const limpio = String(valor == null ? '' : valor).replace(/[\s().-]/g, '');
  return limpio.replace(/^(\+34|0034)/, '');
}

function telefonoValido(valor) {
  const t = normalizarTelefono(valor);
  return /^[6789]\d{8}$/.test(t) || /^\+\d{8,15}$/.test(t);
}

function emailValido(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(valor == null ? '' : valor).trim());
}

function validarLead(datos, obligatorios) {
  const errores = {};
  const valor = function (campo) {
    return String(datos && datos[campo] != null ? datos[campo] : '').trim();
  };
  const exigidos = ['nombre', 'telefono'].concat(obligatorios || []);

  exigidos.forEach(function (campo) {
    if (!valor(campo)) errores[campo] = MENSAJES.obligatorio;
  });
  if (!errores.nombre && valor('nombre').length < 2) errores.nombre = MENSAJES.nombre;
  if (!errores.telefono && !telefonoValido(valor('telefono'))) errores.telefono = MENSAJES.telefono;
  if (valor('email') && !emailValido(valor('email'))) errores.email = MENSAJES.email;

  Object.keys(LIMITES).forEach(function (campo) {
    if (!errores[campo] && valor(campo).length > LIMITES[campo]) errores[campo] = MENSAJES.largo;
  });
  return { ok: Object.keys(errores).length === 0, errores: errores };
}

// ───────────────────────── Auxiliares ─────────────────────────

/**
 * Lee el cuerpo de la petición en cualquiera de los dos formatos que llegan:
 * - La web lo manda como formulario clásico (application/x-www-form-urlencoded):
 *   Apps Script ya lo entrega separado por campos en e.parameter.
 * - Zapier o Make lo mandan como JSON (application/json, o text/plain).
 * Se intenta primero JSON y, si el cuerpo no lo es, se usan los parámetros.
 */
function _leerCuerpo(e) {
  const texto = e && e.postData && e.postData.contents;
  if (texto) {
    try {
      const objeto = JSON.parse(texto);
      if (objeto && typeof objeto === 'object' && !Array.isArray(objeto)) return objeto;
    } catch (err) { /* no era JSON */ }
  }
  return (e && e.parameter) || {};
}

/**
 * Evita la inyección de fórmulas: si un texto empieza por = + - o @, Google Sheets lo
 * interpretaría como una fórmula. Con un apóstrofo delante se guarda como texto.
 */
function _celdaSegura(valor) {
  if (typeof valor !== 'string') return valor;
  return /^[=+\-@\t\r]/.test(valor) ? "'" + valor : valor;
}

/** true si ese teléfono, o la web en conjunto, ha enviado demasiado en poco tiempo. */
function _superaLimite(telefono) {
  const cache = CacheService.getScriptCache();
  const claveTel = 'tel:' + normalizarTelefono(telefono);
  const claveMin = 'min:' + Math.floor(Date.now() / 60000);
  const porTelefono = Number(cache.get(claveTel) || 0) + 1;
  const porMinuto = Number(cache.get(claveMin) || 0) + 1;
  cache.put(claveTel, String(porTelefono), 3600);
  cache.put(claveMin, String(porMinuto), 120);
  return porTelefono > MAX_POR_TELEFONO_Y_HORA || porMinuto > MAX_POR_MINUTO;
}

function _getOrInitSheet() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(COLUMNS);
    const header = sheet.getRange(1, 1, 1, COLUMNS.length);
    header.setFontWeight('bold').setBackground('#141615').setFontColor('#9BDD5F');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160); // Timestamp
    sheet.setColumnWidth(2, 110); // Fuente
  } else if (sheet.getLastColumn() < COLUMNS.length) {
    // Hoja creada con una versión anterior: se añaden las cabeceras de las columnas nuevas.
    const desde = sheet.getLastColumn() + 1;
    const nuevas = COLUMNS.slice(desde - 1);
    sheet.getRange(1, desde, 1, nuevas.length).setValues([nuevas])
      .setFontWeight('bold').setBackground('#141615').setFontColor('#9BDD5F');
  }
  return sheet;
}

function _json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Normaliza nombres de campo entrantes y recorta cada valor a su longitud máxima.
 * Admite los que manda la web (`nombre`, `telefono`...) y los que suele mandar
 * Meta Lead Ads / Zapier (`full_name`, `phone_number`, `email_address`, `city`...).
 * Si hay un `ad_id` o `lead_id` y no viene `fuente`, se asume que es un lead de Meta Ads.
 */
function _normalize(d) {
  const pick = function (keys, max) {
    for (let i = 0; i < keys.length; i++) {
      const v = d[keys[i]];
      if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim().slice(0, max || 500);
    }
    return '';
  };
  const out = {
    fuente: pick(['fuente', 'source'], 40),
    campana: pick(['campana', 'campaña', 'campaign', 'ad_name', 'adset_name', 'campaign_name'], 120),
    // Los campos con regla propia no se recortan aquí: los valida validarLead.
    nombre: pick(['nombre', 'full_name', 'name', 'first_name'], 2000),
    telefono: pick(['telefono', 'teléfono', 'phone', 'phone_number', 'mobile'], 2000),
    email: pick(['email', 'email_address', 'correo'], 2000),
    municipio: pick(['municipio', 'city', 'town', 'ciudad'], 2000),
    m2: pick(['m2', 'metros', 'metros_cuadrados', 'surface', 'area'], 2000),
    tipo: pick(['tipo', 'type', 'cliente', 'category'], 2000),
    finca: pick(['finca', 'venue', 'empresa', 'company'], 2000),
    pendiente: pick(['pendiente', 'slope', 'inclinacion'], 2000),
    mensaje: pick(['mensaje', 'message', 'comentarios', 'notes'], 2000),
    utm_source: pick(['utm_source'], 120),
    utm_medium: pick(['utm_medium'], 120),
    utm_campaign: pick(['utm_campaign'], 120),
    gclid: pick(['gclid'], 200),
    fbclid: pick(['fbclid', 'fb_ad_id', 'ad_id'], 200),
    landing_url: pick(['landing_url', 'page_url', 'url', 'form_name'], 500),
    user_agent: pick(['user_agent', 'ua'], 300),
    ip: pick(['ip', 'client_ip', 'remote_addr'], 60)
  };
  if (!out.fuente) {
    out.fuente = (d.lead_id || d.ad_id || d.fb_ad_id) ? 'meta_ads' : 'web';
  }
  return out;
}
