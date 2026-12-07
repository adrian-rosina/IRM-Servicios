// Servidor estático con compresión Brotli, como la CDN de Hostinger, para medir en local en condiciones
// parecidas a producción. Uso: node servidor-br.mjs <carpeta dist> <puerto>
import http from 'node:http';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import zlib from 'node:zlib';
const [,, dir, port] = process.argv;
const tipos = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.avif': 'image/avif', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.xml': 'application/xml', '.txt': 'text/plain', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const comprimible = /^(text\/|application\/(json|xml|manifest)|image\/svg)/;
const cache = new Map();
http.createServer((req, res) => {
  let ruta = decodeURIComponent(req.url.split('?')[0]);
  let f = join(dir, ruta);
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { f = join(dir, '404.html'); res.statusCode = 404; }
  const tipo = tipos[extname(f)] || 'application/octet-stream';
  let cuerpo = readFileSync(f);
  res.setHeader('Content-Type', tipo);
  res.setHeader('Cache-Control', 'no-cache');
  if (comprimible.test(tipo) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) {
    if (!cache.has(f)) cache.set(f, zlib.brotliCompressSync(cuerpo, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }));
    cuerpo = cache.get(f); res.setHeader('Content-Encoding', 'br');
  }
  res.setHeader('Content-Length', cuerpo.length); res.end(cuerpo);
}).listen(Number(port), () => console.log('ok', port));
