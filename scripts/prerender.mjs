import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://elpanoramax.com';
const DIST = path.resolve('dist');
const ANALYSIS_URL = process.env.ANALYSIS_URL || 'https://raw.githubusercontent.com/Alfesito/ObjectiveView/refs/heads/main/data/analisis_noticias.json';

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function slugify(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

function getAnalysisSlug(analysis) {
  return slugify(analysis.tema) || analysis.id || `${slugify(analysis.tema)}-${analysis.fecha_analisis}`;
}

function getAnalysisId(analysis) {
  return analysis.id ?? `${analysis.tema}-${analysis.fecha_analisis}`;
}

function safeIso(date) {
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function formatDate(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
}

const SECTION_LABELS = {
  contexto: 'Contexto',
  desarrollo: 'Desarrollo',
  cronologia: 'Cronología',
  situacion_actual: 'Situación actual',
  perspectivas_informativas: 'Perspectivas informativas',
  cuestiones_pendientes: 'Cuestiones pendientes',
};

function sectionLabel(key) {
  if (SECTION_LABELS[key]) return SECTION_LABELS[key];
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function renderSectionHtml(text) {
  const paragraphs = String(text)
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.split('\n').map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0);

  return paragraphs.map((lines) => {
    if (lines.every((line) => line.startsWith('- '))) {
      const items = lines.map((line) => `<li>${escapeHtml(line.slice(2))}</li>`).join('');
      return `<ul>${items}</ul>`;
    }
    return `<p>${escapeHtml(lines.join(' '))}</p>`;
  }).join('');
}

function replaceTag(html, pattern, replacement) {
  if (pattern.test(html)) return html.replace(pattern, replacement);
  return html;
}

function upsertMeta(html, { name, property, content }) {
  const attr = name ? `name="${name}"` : `property="${property}"`;
  const tag = `<meta ${attr} content="${escapeHtml(content)}" />`;
  const pattern = name
    ? new RegExp(`<meta\\s+name="${name}"[^>]*>`, 'i')
    : new RegExp(`<meta\\s+property="${property}"[^>]*>`, 'i');
  return replaceTag(html, pattern, tag);
}

function upsertLinkCanonical(html, href) {
  const tag = `<link rel="canonical" href="${escapeHtml(href)}" />`;
  return replaceTag(html, /<link\s+rel="canonical"[^>]*>/i, tag);
}

function upsertTitle(html, title) {
  return replaceTag(html, /<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`);
}

function upsertJsonLd(html, id, json) {
  const tag = `<script type="application/ld+json" data-prerender="${id}">${JSON.stringify(json)}</script>`;
  const pattern = new RegExp(`<script type="application/ld+json" data-prerender="${id}">[\\s\\S]*?<\\/script>`, 'i');
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace('</head>', `  ${tag}\n  </head>`);
}

function setMeta(html, page) {
  let out = html;
  out = upsertTitle(out, page.title);
  out = upsertMeta(out, { name: 'description', content: page.description });
  out = upsertMeta(out, { name: 'robots', content: page.robots || 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1' });
  out = upsertLinkCanonical(out, page.url);
  out = upsertMeta(out, { property: 'og:locale', content: 'es_ES' });
  out = upsertMeta(out, { property: 'og:type', content: page.ogType || 'website' });
  out = upsertMeta(out, { property: 'og:site_name', content: 'El Panoramax' });
  out = upsertMeta(out, { property: 'og:title', content: page.title });
  out = upsertMeta(out, { property: 'og:description', content: page.description });
  out = upsertMeta(out, { property: 'og:url', content: page.url });
  out = upsertMeta(out, { property: 'og:image', content: page.image || `${SITE}/el-panorama.png` });
  out = upsertMeta(out, { name: 'twitter:card', content: 'summary_large_image' });
  out = upsertMeta(out, { name: 'twitter:title', content: page.title });
  out = upsertMeta(out, { name: 'twitter:description', content: page.description });
  out = upsertMeta(out, { name: 'twitter:image', content: page.image || `${SITE}/el-panorama.png` });
  return out;
}

function injectNoscript(html, body) {
  const noscript = `<noscript><main style="max-width:48rem;margin:0 auto;padding:24px 16px;font-family:Georgia,'Times New Roman',serif;color:#211f1b;background:#f5f2ec;">${body}</main></noscript>`;
  return html.replace(/<noscript>[\s\S]*?<\/noscript>/i, noscript);
}

function injectRoot(html, body) {
  const content = `<div id="root"><main data-prerendered="analysis-seo" style="max-width:48rem;margin:0 auto;padding:24px 16px;font-family:Georgia,'Times New Roman',serif;color:#211f1b;background:#f5f2ec;">${body}</main></div>`;
  return html.replace(/<div id="root"><\/div>/i, content);
}

function injectPrerenderedBody(html, body) {
  return injectRoot(injectNoscript(html, body), body);
}

function writePage(routePath, html) {
  const dir = path.join(DIST, routePath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

function makeSitemap(entries) {
  const items = entries.map((entry) => `  <url>\n    <loc>${escapeHtml(entry.loc)}</loc>${entry.lastmod ? `\n    <lastmod>${entry.lastmod}</lastmod>` : ''}${entry.changefreq ? `\n    <changefreq>${entry.changefreq}</changefreq>` : ''}${entry.priority ? `\n    <priority>${entry.priority}</priority>` : ''}\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`;
}

function normalizeAnalyses(payload) {
  if (!Array.isArray(payload)) throw new Error('El JSON de análisis debe ser un array.');
  const analyses = [];
  for (const [index, item] of payload.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      console.warn(`[prerender] Se omite análisis no válido en índice ${index}.`);
      continue;
    }
    const tema = typeof item.tema === 'string' ? item.tema.trim() : '';
    const fecha = typeof item.fecha_analisis === 'string' ? item.fecha_analisis : '';
    if (!tema || !Number.isFinite(new Date(fecha).getTime())) {
      console.warn(`[prerender] Se omite análisis sin tema/fecha válidos en índice ${index}.`);
      continue;
    }
    analyses.push(item);
  }
  if (analyses.length === 0 && payload.length > 0) {
    throw new Error('No se encontró ningún análisis válido en el JSON.');
  }
  return analyses;
}

async function loadAnalyses() {
  const maxAttempts = 3;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(ANALYSIS_URL, {
        headers: { 'user-agent': 'elpanoramax-prerender' },
        signal: AbortSignal.timeout(30000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} al descargar ${ANALYSIS_URL}`);
      }

      const payload = await response.json();
      const analyses = normalizeAnalyses(payload);
      console.log(`[prerender] Análisis cargados desde remoto: ${analyses.length}`);
      return analyses;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        const delay = attempt * 1000;
        console.warn(`[prerender] Intento ${attempt}/${maxAttempts} fallido; reintentando en ${delay} ms.`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError;
}

async function main() {
  if (!fs.existsSync(DIST)) throw new Error('dist/ no existe. Ejecuta vite build antes.');
  const template = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const analyses = await loadAnalyses();

  const latestAnalysisDate = analyses
    .map((analysis) => safeIso(analysis.fecha_analisis))
    .filter(Boolean)
    .sort()
    .at(-1);
  const latestAnalysisDay = latestAnalysisDate ? latestAnalysisDate.slice(0, 10) : undefined;

  // Todas las páginas de análisis se mantienen indexadas de forma permanente.
  const sitemapEntries = [
    { loc: `${SITE}/`, changefreq: 'hourly', priority: '1.0', lastmod: latestAnalysisDay },
    { loc: `${SITE}/analisis/`, changefreq: 'daily', priority: '0.9', lastmod: latestAnalysisDay },
    { loc: `${SITE}/noticias/`, changefreq: 'hourly', priority: '0.9' },
    { loc: `${SITE}/sobre/`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${SITE}/metodologia/`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${SITE}/transparencia/`, changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE}/condiciones-newsletter.html`, changefreq: 'yearly', priority: '0.2' },
  ];

  // Home
  const homeBody = `<h1>El Panoramax</h1><p>Análisis comparativos sobre cómo distintos medios españoles cubren los temas de actualidad.</p><h2>Últimos análisis</h2><ul>${analyses.slice(0, 30).map((a) => {
    const id = getAnalysisSlug(a);
    const href = `/analisis/${encodeURIComponent(id)}/`;
    return `<li><a href="${escapeHtml(href)}">${escapeHtml(a.tema)}</a>${a.fecha_analisis ? ` <time datetime="${escapeHtml(safeIso(a.fecha_analisis) || '')}">(${escapeHtml(formatDate(a.fecha_analisis))})</time>` : ''}</li>`;
  }).join('')}</ul><p><a href="/analisis/">Ver todos los análisis</a> · <a href="/noticias/">Ver noticias</a></p>`;
  const home = injectPrerenderedBody(setMeta(template, {
    title: 'El Panoramax | Cobertura mediática y análisis de noticias en España',
    description: 'El Panoramax reúne titulares de medios españoles y publica análisis comparativos sobre cómo cubren la actualidad. Consulta noticias, temas en conversación y fuentes originales.',
    url: `${SITE}/`,
    ogType: 'website',
  }), homeBody);
  fs.writeFileSync(path.join(DIST, 'index.html'), home, 'utf8');

  // Noticias
  const news = injectPrerenderedBody(setMeta(template, {
    title: 'Noticias | El Panoramax',
    description: 'Últimas noticias recopiladas de medios españoles. Compara titulares por tema y medio y accede a la fuente original.',
    url: `${SITE}/noticias/`,
    ogType: 'website',
  }), `<h1>Noticias</h1><p>Últimas noticias recopiladas de medios españoles.</p><p><a href="/">Ir a la portada</a></p>`);
  writePage('noticias', news);

  // Analysis list
  const analysisListItems = analyses.map((a) => {
    const id = getAnalysisSlug(a);
    const href = `/analisis/${encodeURIComponent(id)}/`;
    return `<li><a href="${escapeHtml(href)}">${escapeHtml(a.tema)}</a>${a.fecha_analisis ? ` <time datetime="${escapeHtml(safeIso(a.fecha_analisis) || '')}">(${escapeHtml(formatDate(a.fecha_analisis))})</time>` : ''}</li>`;
  }).join('');
  const analysisList = injectPrerenderedBody(setMeta(template, {
    title: 'Análisis de actualidad | El Panoramax',
    description: 'Análisis comparativos sobre cómo distintos medios españoles cubren los temas de actualidad. Con contexto, cronología, perspectivas y fuentes consultadas.',
    url: `${SITE}/analisis/`,
    ogType: 'website',
  }), `<h1>Análisis de actualidad</h1><p>Análisis comparativos sobre cómo distintos medios españoles cubren los temas de actualidad.</p><ul>${analysisListItems}</ul><p><a href="/noticias/">Ver noticias</a></p>`);
  writePage('analisis', analysisList);

  // Analysis details
  for (const analysis of analyses) {
    const id = getAnalysisSlug(analysis);
    const url = `${SITE}/analisis/${encodeURIComponent(id)}/`;
    const isoDate = safeIso(analysis.fecha_analisis);
    const description = (analysis.secciones?.contexto || `Análisis comparativo de la cobertura mediática sobre ${analysis.tema}.`).replace(/\s+/g, ' ').slice(0, 160).trim();
    const title = `${analysis.tema} | Análisis de cobertura | El Panoramax`;
    const sections = Object.entries(analysis.secciones || {}).map(([key, text]) => {
      return `<section><h2>${escapeHtml(sectionLabel(key))}</h2>${renderSectionHtml(text)}</section>`;
    }).join('');
    const media = Object.entries(analysis.medios || {}).map(([name, data]) => {
      const urls = Array.isArray(data?.urls) ? data.urls : [];
      const links = urls.map((u) => `<li><a href="${escapeHtml(String(u))}" rel="noopener noreferrer" target="_blank">${escapeHtml(String(u))}</a></li>`).join('');
      return `<section><h3>${escapeHtml(name)}</h3><ul>${links}</ul></section>`;
    }).join('');

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: analysis.tema,
      description,
      datePublished: isoDate,
      dateModified: isoDate,
      inLanguage: 'es-ES',
      mainEntityOfPage: url,
      author: { '@type': 'Organization', name: 'El Panoramax', url: SITE },
      publisher: { '@id': `${SITE}/#organization` },
      about: { '@type': 'Thing', name: analysis.tema },
      isBasedOn: Object.values(analysis.medios || {}).flatMap((m) => (Array.isArray(m?.urls) ? m.urls : [])).slice(0, 30),
    };

    const breadcrumb = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Análisis', item: `${SITE}/analisis/` },
        { '@type': 'ListItem', position: 3, name: analysis.tema, item: url },
      ],
    };

    let page = setMeta(template, { title, description, url, ogType: 'article' });
    page = upsertJsonLd(page, 'article', jsonLd);
    page = upsertJsonLd(page, 'breadcrumb', breadcrumb);
    page = injectPrerenderedBody(page, `<p><a href="/analisis/">← Análisis</a></p><h1>${escapeHtml(analysis.tema)}</h1>${isoDate ? `<p><time datetime="${escapeHtml(isoDate)}">${escapeHtml(formatDate(analysis.fecha_analisis))}</time></p>` : ''}<p>${escapeHtml(description)}</p>${sections}<h2>Fuentes consultadas</h2>${media}<p>Este análisis resume la información incluida en las fuentes disponibles; no sustituye la consulta de los artículos originales.</p>`);
    writePage(path.join('analisis', encodeURIComponent(id)), page);

    sitemapEntries.push({
      loc: url,
      lastmod: isoDate ? isoDate.slice(0, 10) : undefined,
      changefreq: 'monthly',
      priority: '0.7',
    });
  }

  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), makeSitemap(sitemapEntries), 'utf8');
  console.log(`Prerender generado: ${analyses.length} análisis, ${sitemapEntries.length} URLs en sitemap.`);
}

main().catch((error) => {
  console.error('[prerender] Error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
