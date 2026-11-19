// src/lib/lead.js — reglas de validación de un lead (contacto que llega por un formulario).
//
// Son funciones puras: no tocan el DOM ni la red, solo reciben datos y devuelven un resultado.
// Por eso se pueden usar en el navegador (FormHandler.astro) y probar con Node (tests/lead.test.js).
// El Apps Script (apps-script/leads-irm.gs) lleva una copia de estas mismas reglas, porque el
// servidor no puede fiarse de lo que valida el navegador; tests/apps-script.test.js comprueba
// que las dos copias responden igual.

// Longitud máxima de cada campo de texto. Coincide con los maxlength del HTML.
export const LIMITES = {
  nombre: 80,
  telefono: 20,
  email: 120,
  municipio: 80,
  finca: 120,
  m2: 40,
  tipo: 40,
  pendiente: 20,
  mensaje: 1000,
};

export const MENSAJES = {
  obligatorio: 'Este campo es obligatorio.',
  nombre: 'Escribe tu nombre (al menos 2 letras).',
  telefono: 'Escribe un teléfono válido, por ejemplo 612 345 678.',
  email: 'Revisa el email: le falta algo, por ejemplo la @.',
  largo: 'Este texto es demasiado largo.',
  rgpd: 'Tienes que aceptar la política de privacidad para enviarlo.',
};

// Quita espacios, puntos, guiones y paréntesis, y el prefijo de España si viene.
// "+34 612 34 56 78" -> "612345678" · "0034612345678" -> "612345678"
export function normalizarTelefono(valor) {
  const limpio = String(valor ?? '').replace(/[\s().-]/g, '');
  return limpio.replace(/^(\+34|0034)/, '');
}

// Válido si es un número español (9 cifras que empiezan por 6, 7, 8 o 9)
// o uno internacional con prefijo (+ y entre 8 y 15 cifras).
export function telefonoValido(valor) {
  const t = normalizarTelefono(valor);
  return /^[6789]\d{8}$/.test(t) || /^\+\d{8,15}$/.test(t);
}

// Comprobación sencilla: algo@algo.dominio, sin espacios.
export function emailValido(valor) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(valor ?? '').trim());
}

// Valida un lead. `obligatorios` son los campos que ese formulario exige además de
// nombre y teléfono, que se piden siempre.
// Devuelve { ok, errores } donde errores es { campo: mensaje }.
export function validarLead(datos, obligatorios = []) {
  const errores = {};
  const valor = (campo) => String(datos?.[campo] ?? '').trim();

  for (const campo of new Set(['nombre', 'telefono', ...obligatorios])) {
    if (!valor(campo)) errores[campo] = MENSAJES.obligatorio;
  }
  if (!errores.nombre && valor('nombre').length < 2) errores.nombre = MENSAJES.nombre;
  if (!errores.telefono && !telefonoValido(valor('telefono'))) errores.telefono = MENSAJES.telefono;
  if (valor('email') && !emailValido(valor('email'))) errores.email = MENSAJES.email;

  for (const [campo, max] of Object.entries(LIMITES)) {
    if (!errores[campo] && valor(campo).length > max) errores[campo] = MENSAJES.largo;
  }
  return { ok: Object.keys(errores).length === 0, errores };
}
