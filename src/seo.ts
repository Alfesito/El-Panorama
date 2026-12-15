export const SITE_URL = 'https://elpanoramax.com';
export const SITE_NAME = 'El Panoramax';
export const DEFAULT_TITLE = 'El Panoramax | Cobertura mediática y análisis de noticias en España';
export const DEFAULT_DESCRIPTION =
  'El Panoramax reúne titulares de medios españoles y publica análisis comparativos sobre cómo cubren la actualidad. Consulta noticias, temas en conversación y fuentes originales.';
export const DEFAULT_IMAGE = `${SITE_URL}/el-panorama.png`;

type SeoInput = {
  title?: string;
  description?: string;
  path?: string;
  type?: 'website' | 'article';
  image?: string;
  robots?: string;
  jsonLd?: unknown[];
};

function upsertMeta(selector: string, attributes: Record<string, string>) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    document.head.appendChild(element);
  }
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
}

function upsertLink(rel: string, href: string) {
  let element = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', rel);
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

function upsertJsonLd(items: unknown[]) {
  document.head.querySelectorAll('script[data-seo-jsonld="true"]').forEach((node) => node.remove());
  for (const item of items) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.dataset.seoJsonld = 'true';
    script.text = JSON.stringify(item);
    document.head.appendChild(script);
  }
}

export function applySeo(input: SeoInput = {}) {
  const title = input.title ?? DEFAULT_TITLE;
  const description = input.description ?? DEFAULT_DESCRIPTION;
  const url = new URL(input.path ?? window.location.pathname, SITE_URL).toString();
  const image = input.image ?? DEFAULT_IMAGE;
  const type = input.type ?? 'website';
  const robots = input.robots ?? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';

  document.title = title;
  upsertMeta('meta[name="description"]', { name: 'description', content: description });
  upsertMeta('meta[name="robots"]', { name: 'robots', content: robots });
  upsertLink('canonical', url);

  upsertMeta('meta[property="og:locale"]', { property: 'og:locale', content: 'es_ES' });
  upsertMeta('meta[property="og:type"]', { property: 'og:type', content: type });
  upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name', content: SITE_NAME });
  upsertMeta('meta[property="og:title"]', { property: 'og:title', content: title });
  upsertMeta('meta[property="og:description"]', { property: 'og:description', content: description });
  upsertMeta('meta[property="og:url"]', { property: 'og:url', content: url });
  upsertMeta('meta[property="og:image"]', { property: 'og:image', content: image });

  upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
  upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: title });
  upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: description });
  upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: image });

  if (input.jsonLd) upsertJsonLd(input.jsonLd);
}

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).toString();
}
