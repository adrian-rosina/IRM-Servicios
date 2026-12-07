// P9 · SEO técnico sobre la carpeta dist/, sin navegador: title y description, canonical, un solo H1,
// saltos de encabezado, lang, enlaces internos e imágenes que existen, texto alternativo, JSON-LD con
// sus campos obligatorios y sitemap (las indexables dentro, las noindex fuera).
// Uso: node seo.mjs <carpeta dist>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { paginas } from './comun.mjs';

const dist = process.argv[2];
if (!dist) { console.error('Uso: node seo.mjs <carpeta dist>'); process.exit(1); }
const DOMINIO = 'https://irmservicios.com';

// Atributos de una etiqueta de apertura: <img src="a" alt> → { src: 'a', alt: '' }
const atributos = (s) => {
  const o = {};
  for (const m of s.matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) o[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return o;
};
const deshacer = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function analizar(html) {
  const p = { title: '', meta: {}, canon: '', lang: '', links: [], h: [], imgs: [], ld: [], skip: false };
  p.title = deshacer((html.match(/<title>([\s\S]*?)<\/title>/) || ['', ''])[1].trim());
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) if (atributos(m[1]).type === 'application/ld+json') p.ld.push(m[2]);
  const sinScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  for (const m of sinScripts.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g)) {
    const tag = m[1].toLowerCase(), a = atributos(m[2]);
    if (tag === 'html') p.lang = a.lang || '';
    else if (tag === 'meta' && a.name) p.meta[a.name] = deshacer(a.content || '');
    else if (tag === 'link' && a.rel === 'canonical') p.canon = a.href || '';
    else if (tag === 'a' && a.href) { p.links.push(a.href); if (a.href === '#main') p.skip = true; }
    else if (/^h[1-6]$/.test(tag)) p.h.push(Number(tag[1]));
    else if (tag === 'img') p.imgs.push(a);
  }
  return p;
}

const pags = Object.fromEntries(paginas(dist).map((u) => [u, analizar(readFileSync(join(dist, u, 'index.html'), 'utf8'))]));
const urls = Object.keys(pags);
const existe = (u) => existsSync(join(dist, u, u.endsWith('/') ? 'index.html' : ''));
const indexables = urls.filter((u) => !(pags[u].meta.robots || '').includes('noindex'));
const desc = (u) => pags[u].meta.description || '';
const rep = {
  paginas: urls.length, indexables: indexables.length,
  title_max: Math.max(...urls.map((u) => pags[u].title.length)), title_mas_de_60: urls.filter((u) => pags[u].title.length > 60),
  description_max: Math.max(...urls.map((u) => desc(u).length)), description_mas_de_160: urls.filter((u) => desc(u).length > 160), sin_description: urls.filter((u) => !desc(u)),
  canonical_incorrecta: urls.filter((u) => pags[u].canon !== DOMINIO + u),
  h1_distinto_de_uno: urls.filter((u) => pags[u].h.filter((n) => n === 1).length !== 1),
  saltos_de_encabezado: Object.fromEntries(urls.map((u) => [u, pags[u].h.filter((n, i, a) => i && n - a[i - 1] > 1).length]).filter(([, n]) => n)),
  lang_distinto_de_es: urls.filter((u) => pags[u].lang !== 'es'),
  con_enlace_saltar_al_contenido: urls.filter((u) => pags[u].skip).length,
};
const rotos = new Set(); let internos = 0;
for (const u of urls) for (const h of pags[u].links) {
  if (!h.startsWith('/') || h.startsWith('//')) continue;
  internos++;
  const d = h.split('#')[0].split('?')[0];
  if (d && !existe(d)) rotos.add(`${u} -> ${d}`);
}
rep.enlaces_internos = internos; rep.enlaces_rotos = [...rotos].sort();
const imgs = urls.flatMap((u) => pags[u].imgs);
rep.imagenes = imgs.length; rep.imagenes_sin_alt = imgs.filter((i) => !('alt' in i)).length; rep.imagenes_sin_dimensiones = imgs.filter((i) => !('width' in i) || !('height' in i)).length;
rep.imagenes_inexistentes = [...new Set(imgs.map((i) => i.src || '').filter((s) => s.startsWith('/') && !existsSync(join(dist, s.split('?')[0]))))].sort();

// JSON-LD: JSON válido, @context de schema.org y campos obligatorios de cada tipo
const OBLIGATORIOS = { FAQPage: ['mainEntity'], BreadcrumbList: ['itemListElement'], LocalBusiness: ['name', 'address', 'telephone', 'url'], Service: ['name', 'provider'], Article: ['headline', 'datePublished', 'author'], ContactPage: ['url'], Blog: ['name'] };
const tipos = {}, errores = [];
for (const u of urls) for (const raw of pags[u].ld) {
  let j; try { j = JSON.parse(raw); } catch { errores.push(`${u}: JSON no válido`); continue; }
  const t = j['@type']; tipos[t] = (tipos[t] || 0) + 1;
  if (j['@context'] !== 'https://schema.org') errores.push(`${u}: ${t} sin @context`);
  for (const k of OBLIGATORIOS[t] || []) if (!(k in j)) errores.push(`${u}: ${t} sin ${k}`);
  if (t === 'FAQPage') for (const q of j.mainEntity || []) if (q['@type'] !== 'Question' || !q.name || !q.acceptedAnswer?.text) errores.push(`${u}: pregunta incompleta`);
  if (t === 'BreadcrumbList') {
    const els = j.itemListElement || [];
    if (els.some((e, i) => e.position !== i + 1)) errores.push(`${u}: posiciones de las migas`);
    if (els.slice(0, -1).some((e) => !e.item)) errores.push(`${u}: miga sin item`);
  }
}
rep.jsonld_bloques = Object.values(tipos).reduce((a, b) => a + b, 0); rep.jsonld_tipos = tipos; rep.jsonld_errores = errores;

// Sitemap
const sitemap = readFileSync(join(dist, 'sitemap-0.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>https:\/\/irmservicios\.com([^<]*)<\/loc>/g)].map((m) => m[1]);
rep.sitemap_urls = locs.length; rep.sitemap_con_noindex = locs.filter((l) => !indexables.includes(l)); rep.indexables_fuera_del_sitemap = indexables.filter((u) => !locs.includes(u));
console.log(JSON.stringify(rep, null, 1));
