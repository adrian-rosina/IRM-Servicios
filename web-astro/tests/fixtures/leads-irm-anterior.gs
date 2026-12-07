// Copia del Apps Script tal como estaba publicado antes de la corrección (commit 81360c5).
// Solo la usa la prueba de regresión S03 de tests/apps-script.test.js. No se publica.
/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  LEADS IRM · Google Apps Script                               ║
 * ║  Recibe leads de los 5 formularios web + Meta Lead Ads        ║
 * ║  los escribe en el Sheet y envía email a info@irmservicios.com║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * INSTALACIÓN (sólo la primera vez):
 *  1. Crea un Google Sheet nuevo (nombre sugerido: "LEADS IRM").
 *  2. Menú del Sheet: Extensiones > Apps Script.
 *  3. Pega este archivo entero en el editor (reemplaza todo lo que haya).
 *  4. Cambia la constante SHEET_ID con el ID de tu Sheet
 *     (está en la URL: docs.google.com/spreadsheets/d/XXXXX/edit).
 *  5. Guarda (icono del disquete) y nombra el proyecto "LEADS IRM webhook".
 *  6. Despliega:
 *       Deploy > New deployment > Tipo: Web app
 *       - Description: "IRM leads v1"
 *       - Execute as: Me (tu cuenta)
 *       - Who has access: Anyone  ← OBLIGATORIO para que la web pueda enviar
 *       Click Deploy. Autoriza los permisos.
 *  7. Copia la URL que termina en /exec y pásala a Adrián para
 *     pegarla en src/data/forms.ts.
 *
 *  Para probar: entra en el /exec desde el navegador. Debes ver
 *  {"ok":true,"msg":"IRM Leads webhook alive"}.
 *
 * CÓMO VINCULAR META LEAD ADS (al mismo Sheet):
 *  - Opción A (recomendada): Zapier → trigger "Meta Lead Ads" →
 *    acción "Webhooks by Zapier POST" a esta misma URL con JSON y
 *    el campo "fuente":"meta_ads". Zapier gratis cubre leads bajos.
 *  - Opción B: Zapier → "Add Row to Google Sheet" directo al Sheet.
 *  - Opción C: Make.com (hasta 1000 ops/mes gratis), misma lógica.
 */

const SHEET_ID = 'REEMPLAZAR_POR_ID_DEL_SHEET';
const SHEET_NAME = 'Leads';
const NOTIFY_EMAIL = 'info@irmservicios.com';

const COLUMNS = [
  'Timestamp', 'Fuente', 'Campaña',
  'Nombre', 'Teléfono', 'Email',
  'Municipio', 'm²', 'Tipo', 'Finca', 'Pendiente',
  'Mensaje',
  'UTM Source', 'UTM Medium', 'UTM Campaign', 'gclid', 'fbclid',
  'Landing URL', 'User Agent', 'IP'
];

function doPost(e) {
  try {
    let raw = {};
    if (e.postData && e.postData.type && e.postData.type.indexOf('json') >= 0) {
      raw = JSON.parse(e.postData.contents || '{}');
    } else if (e.parameter) {
      raw = e.parameter;
    }
    const data = _normalize(raw);

    const sheet = _getOrInitSheet();
    const row = [
      new Date(),
      data.fuente || 'web',
      data.campana || data.utm_campaign || '',
      data.nombre || '',
      data.telefono || '',
      data.email || '',
      data.municipio || '',
      data.m2 || '',
      data.tipo || '',
      data.finca || '',
      data.pendiente || '',
      data.mensaje || '',
      data.utm_source || '',
      data.utm_medium || '',
      data.utm_campaign || '',
      data.gclid || '',
      data.fbclid || '',
      data.landing_url || '',
      data.user_agent || '',
      data.ip || ''
    ];
    sheet.appendRow(row);

    const subject = `[IRM] Nuevo lead · ${data.fuente || 'web'} · ${data.nombre || 'sin nombre'}`;
    const body = [
      '--- Nuevo lead recibido ---',
      '',
      COLUMNS.map(function (c, i) { return c + ': ' + row[i]; }).join('\n'),
      '',
      '--- Fin del aviso ---',
      '',
      'Lo tienes en el Sheet "LEADS IRM".'
    ].join('\n');

    MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      subject: subject,
      body: body,
      replyTo: data.email || NOTIFY_EMAIL
    });

    return _json({ ok: true });
  } catch (err) {
    return _json({ ok: false, error: String(err) });
  }
}

function doGet() {
  return _json({ ok: true, msg: 'IRM Leads webhook alive' });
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
  }
  return sheet;
}

function _json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Normaliza nombres de campo entrantes.
 * Admite los que mandamos desde la web (`nombre`, `telefono`...) y también
 * los que suele mandar Meta Lead Ads / Zapier (`full_name`, `phone`,
 * `phone_number`, `email_address`, `city`, `ad_name`, `ad_id`, etc.).
 * Si en el payload hay un `ad_id` o `lead_id` y no viene `fuente`,
 * asumimos que es un lead de Meta Ads.
 */
function _normalize(d) {
  const pick = (keys) => {
    for (const k of keys) {
      if (d[k] !== undefined && d[k] !== null && String(d[k]).trim() !== '') return String(d[k]).trim();
    }
    return '';
  };
  const out = {
    fuente: pick(['fuente', 'source']),
    campana: pick(['campana', 'campaña', 'campaign', 'ad_name', 'adset_name', 'campaign_name']),
    nombre: pick(['nombre', 'full_name', 'name', 'first_name']),
    telefono: pick(['telefono', 'teléfono', 'phone', 'phone_number', 'mobile']),
    email: pick(['email', 'email_address', 'correo']),
    municipio: pick(['municipio', 'city', 'town', 'ciudad']),
    m2: pick(['m2', 'metros', 'metros_cuadrados', 'surface', 'area']),
    tipo: pick(['tipo', 'type', 'cliente', 'category']),
    finca: pick(['finca', 'venue', 'empresa', 'company']),
    pendiente: pick(['pendiente', 'slope', 'inclinacion']),
    mensaje: pick(['mensaje', 'message', 'comentarios', 'notes']),
    utm_source: pick(['utm_source']),
    utm_medium: pick(['utm_medium']),
    utm_campaign: pick(['utm_campaign']),
    gclid: pick(['gclid']),
    fbclid: pick(['fbclid', 'fb_ad_id', 'ad_id']),
    landing_url: pick(['landing_url', 'page_url', 'url', 'form_name']),
    user_agent: pick(['user_agent', 'ua']),
    ip: pick(['ip', 'client_ip', 'remote_addr'])
  };
  if (!out.fuente) {
    out.fuente = (d.lead_id || d.ad_id || d.fb_ad_id) ? 'meta_ads' : 'web';
  }
  return out;
}
