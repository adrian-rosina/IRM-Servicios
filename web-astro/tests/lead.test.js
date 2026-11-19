// Pruebas unitarias de las reglas de validación (src/lib/lead.js).
// Se ejecutan con el runner que trae Node: `npm test`. No necesitan navegador ni dependencias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarTelefono, telefonoValido, emailValido, validarLead, LIMITES, MENSAJES } from '../src/lib/lead.js';

test('normalizarTelefono quita separadores y el prefijo de España', () => {
  assert.equal(normalizarTelefono('612 34 56 78'), '612345678');
  assert.equal(normalizarTelefono('+34 612-345-678'), '612345678');
  assert.equal(normalizarTelefono('0034612345678'), '612345678');
  assert.equal(normalizarTelefono('(983) 12.34.56'), '983123456');
  assert.equal(normalizarTelefono(undefined), '');
});

test('telefonoValido acepta móviles y fijos españoles y números internacionales', () => {
  for (const ok of ['612345678', '712 345 678', '983 12 34 56', '+34 652 33 19 68', '+351912345678']) {
    assert.equal(telefonoValido(ok), true, ok);
  }
});

test('telefonoValido rechaza números incompletos, con letras o que no pueden existir', () => {
  for (const mal of ['', '12345', '512345678', '6123456789', 'seis uno dos', '612-ABC-678', '+12']) {
    assert.equal(telefonoValido(mal), false, mal);
  }
});

test('emailValido', () => {
  assert.equal(emailValido('ana@ejemplo.es'), true);
  assert.equal(emailValido(' ana@ejemplo.es '), true);
  for (const mal of ['ana', 'ana@', 'ana@ejemplo', 'ana @ejemplo.es', '@ejemplo.es']) {
    assert.equal(emailValido(mal), false, mal);
  }
});

test('un lead completo y correcto pasa', () => {
  const r = validarLead({ nombre: 'Ana', telefono: '612 345 678', municipio: 'Pozuelo', email: 'ana@ejemplo.es' }, ['municipio']);
  assert.deepEqual(r, { ok: true, errores: {} });
});

test('nombre y teléfono se exigen siempre', () => {
  const r = validarLead({});
  assert.equal(r.ok, false);
  assert.deepEqual(r.errores, { nombre: MENSAJES.obligatorio, telefono: MENSAJES.obligatorio });
});

test('cada formulario puede exigir más campos', () => {
  const r = validarLead({ nombre: 'Ana', telefono: '612345678' }, ['municipio', 'm2']);
  assert.deepEqual(Object.keys(r.errores).sort(), ['m2', 'municipio']);
});

test('los espacios en blanco no cuentan como contenido', () => {
  const r = validarLead({ nombre: '   ', telefono: '612345678' });
  assert.equal(r.errores.nombre, MENSAJES.obligatorio);
});

test('teléfono mal escrito y email mal escrito dan su propio mensaje', () => {
  const r = validarLead({ nombre: 'Ana', telefono: '6123', email: 'ana@' });
  assert.equal(r.errores.telefono, MENSAJES.telefono);
  assert.equal(r.errores.email, MENSAJES.email);
});

test('el email es opcional: vacío no da error', () => {
  assert.equal(validarLead({ nombre: 'Ana', telefono: '612345678', email: '' }).ok, true);
});

test('nombre de una sola letra no vale', () => {
  assert.equal(validarLead({ nombre: 'A', telefono: '612345678' }).errores.nombre, MENSAJES.nombre);
});

test('ningún campo puede superar su longitud máxima', () => {
  const r = validarLead({ nombre: 'Ana', telefono: '612345678', mensaje: 'x'.repeat(LIMITES.mensaje + 1) });
  assert.equal(r.errores.mensaje, MENSAJES.largo);
  assert.equal(validarLead({ nombre: 'Ana', telefono: '612345678', mensaje: 'x'.repeat(LIMITES.mensaje) }).ok, true);
});
