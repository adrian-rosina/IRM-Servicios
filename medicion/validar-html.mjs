// P4 · Validación HTML con el validador Nu del W3C (vnu.jar, necesita Java) sobre todos los .html de dist/.
// Uso: node validar-html.mjs <carpeta dist>
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const dist = process.argv[2];
if (!dist) { console.error('Uso: node validar-html.mjs <carpeta dist>'); process.exit(1); }
const vnu = createRequire(import.meta.url)('vnu-jar'); // ruta al vnu.jar del paquete
const html = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? html(p) : p.endsWith('.html') ? [p] : []; });
const archivos = html(dist);
let salida = '';
try {
  salida = execFileSync('java', ['-jar', vnu, '--errors-only', '--format', 'gnu', ...archivos], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
} catch (e) {
  salida = (e.stdout || '') + (e.stderr || ''); // vnu sale con código 1 si encuentra errores
}
const errores = salida.split('\n').filter((l) => /: error:/.test(l));
console.log(`${archivos.length} archivos HTML · ${errores.length} errores`);
const ruta = (l) => l.replace(/^"?file:/, '').replace(resolve(dist), '').replace('":', ':');
if (errores.length) console.log(errores.map(ruta).join('\n'));
process.exitCode = errores.length ? 1 : 0;
