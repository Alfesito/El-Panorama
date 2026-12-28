import { useEffect, useState } from 'react';
import CONFIG from './config/config';
import './AnalysisCard.css';
import type { NewsItem } from './types';
import { applySeo, absoluteUrl, SITE_URL, SITE_NAME } from './seo';

const SECTION_LABELS = {
  contexto: 'Contexto',
  desarrollo: 'Desarrollo',
  cronologia: 'Cronología',
  situacion_actual: 'Situación actual',
  perspectivas_informativas: 'Perspectivas informativas',
  cuestiones_pendientes: 'Cuestiones pendientes',
} as const;

type AnalysisSectionKey = keyof typeof SECTION_LABELS;
const FALLBACK_IMAGE = `${import.meta.env.BASE_URL}el-panorama-160.webp`;
const INITIAL_ANALYSIS_COUNT = 40;
const ANALYSIS_BATCH_SIZE = 20;

type PreloadedFetches = Record<string, Promise<Response> | undefined>;

function consumePreloadedJson(url: string): Promise<Response> | null {
  const preloaded = (window as Window & { __EP_PRELOAD__?: PreloadedFetches }).__EP_PRELOAD__;
  const request = preloaded?.[url];
  if (!request) return null;
  delete preloaded[url];
  return request;
}

type AnalysisDocument = {
  id?: string;
  tema: string;
  fecha_analisis: string;
  secciones: Record<string, string>;
  medios: Record<string, {
    articulos: number;
    urls: string[];
  }>;
  estadisticas: {
    total_articulos: number;
    total_medios: number;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function normalizeAnalysisDocument(value: unknown): AnalysisDocument | null {
  if (!isRecord(value)) {
    return null;
  }

  const tema = typeof value.tema === 'string' ? value.tema.trim() : '';
  const fechaAnalisis = typeof value.fecha_analisis === 'string' ? value.fecha_analisis : '';
  const parsedDate = fechaAnalisis ? new Date(fechaAnalisis).getTime() : Number.NaN;
  const id = value.id;

  if (!tema || !Number.isFinite(parsedDate)) {
    return null;
  }
  if (id !== undefined && !(typeof id === 'string' && id.trim().length > 0)) {
    return null;
  }

  const rawSections = isRecord(value.secciones) ? value.secciones : {};
  const secciones: Record<string, string> = {};
  for (const [key, text] of Object.entries(rawSections)) {
    if (typeof text === 'string' && text.trim().length > 0) {
      secciones[key] = text;
    }
  }

  const rawMedia = isRecord(value.medios) ? value.medios : {};
  const medios: AnalysisDocument['medios'] = {};
  for (const [name, details] of Object.entries(rawMedia)) {
    if (!isRecord(details)) {
      continue;
    }
    const urls = Array.isArray(details.urls)
      ? details.urls.filter((url): url is string => typeof url === 'string' && url.length > 0)
      : [];
    const articulos = isNonNegativeInteger(details.articulos) ? details.articulos : urls.length;
    medios[name] = { articulos, urls };
  }

  const rawStats = isRecord(value.estadisticas) ? value.estadisticas : {};
  const totalArticulos = isNonNegativeInteger(rawStats.total_articulos)
    ? rawStats.total_articulos
    : Object.values(medios).reduce((sum, medium) => sum + medium.articulos, 0);
  const totalMedios = isNonNegativeInteger(rawStats.total_medios)
    ? rawStats.total_medios
    : Object.keys(medios).length;

  return {
    id: typeof id === 'string' ? id : undefined,
    tema,
    fecha_analisis: fechaAnalisis,
    secciones,
    medios,
    estadisticas: {
      total_articulos: totalArticulos,
      total_medios: totalMedios,
    },
  };
}

function parseAnalysisDocuments(value: unknown): AnalysisDocument[] {
  if (!Array.isArray(value)) {
    throw new Error('La respuesta recibida no tiene el formato de análisis esperado.');
  }

  const analyses = value.flatMap((item, index) => {
    const normalized = normalizeAnalysisDocument(item);
    if (!normalized) {
      console.warn('Se omitió un análisis con formato no válido.', { index, item });
      return [];
    }
    return [normalized];
  });

  if (analyses.length === 0 && value.length > 0) {
    throw new Error('La respuesta recibida no tiene el formato de análisis esperado.');
  }

  return analyses;
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

function getAnalysisSlug(analysis: AnalysisDocument): string {
  return slugify(analysis.tema) || analysis.id || `${slugify(analysis.tema)}-${analysis.fecha_analisis}`;
}

function getAnalysisId(analysis: AnalysisDocument): string {
  return analysis.id ?? `${analysis.tema}-${analysis.fecha_analisis}`;
}

function matchesAnalysisRoute(analysis: AnalysisDocument, routeId: string): boolean {
  return getAnalysisSlug(analysis) === routeId || getAnalysisId(analysis) === routeId || analysis.id === routeId;
}

function formatAnalysisDate(date: string): string {
  return new Date(date).toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function getArticleImage(article: NewsItem | undefined): string {
  if (!article) return FALLBACK_IMAGE;

  const image = typeof article.image === 'string' ? article.image : article.image?.url;
  return image?.trim() || FALLBACK_IMAGE;
}

function getArticleTitle(article: NewsItem | undefined, medium: string): string {
  return article?.title?.trim() || `Artículo de ${medium}`;
}

function SectionText({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).map((paragraph) => (
    paragraph.split('\n').map((line) => line.trim()).filter(Boolean)
  )).filter((lines) => lines.length > 0);

  return (
    <div className="analysis-section-copy">
      {paragraphs.map((lines, index) => {
        if (lines.every((line) => line.startsWith('- '))) {
          return (
            <ul key={index}>
              {lines.map((line, lineIndex) => (
                <li key={`${lineIndex}-${line}`}>{line.slice(2)}</li>
              ))}
            </ul>
          );
        }

        return <p key={index}>{lines.join(' ')}</p>;
      })}
    </div>
  );
}

type AnalysisCardProps = {
  newsItems?: NewsItem[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onBack?: () => void;
};

export default function AnalysisCard({ newsItems = [], selectedId = null, onSelect, onBack }: AnalysisCardProps) {
  const [analyses, setAnalyses] = useState<AnalysisDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [visibleCount, setVisibleCount] = useState(INITIAL_ANALYSIS_COUNT);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAnalyses() {
      setLoading(true);
      setError(null);

      try {
        const response = await (consumePreloadedJson(CONFIG.analysis_url) ?? fetch(CONFIG.analysis_url, { signal: controller.signal }));
        if (controller.signal.aborted) return;
        if (!response.ok) {
          throw new Error(`No se pudieron cargar los análisis (HTTP ${response.status}).`);
        }

        const payload: unknown = await response.json();
        setAnalyses(parseAnalysisDocuments(payload));
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error
            ? loadError.message
            : 'No se pudieron cargar los análisis.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadAnalyses();
    return () => controller.abort();
  }, [reloadKey]);

  const selectedAnalysis = selectedId
    ? analyses.find((analysis) => matchesAnalysisRoute(analysis, selectedId)) ?? null
    : null;

  useEffect(() => {
    if (selectedId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [selectedId]);

  useEffect(() => {
    if (selectedAnalysis) {
      const id = getAnalysisSlug(selectedAnalysis);
      const path = `/analisis/${encodeURIComponent(id)}/`;
      const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
      const canonicalPath = path.replace(/\/+$/, '') || '/';
      if (currentPath !== canonicalPath) {
        window.history.replaceState(null, '', path);
      }
      const description = (selectedAnalysis.secciones?.contexto || `Análisis comparativo de la cobertura mediática sobre ${selectedAnalysis.tema}.`)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
      applySeo({
        title: `${selectedAnalysis.tema} | Análisis de cobertura | ${SITE_NAME}`,
        description,
        path,
        type: 'article',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: selectedAnalysis.tema,
            description,
            datePublished: selectedAnalysis.fecha_analisis,
            dateModified: selectedAnalysis.fecha_analisis,
            inLanguage: 'es-ES',
            mainEntityOfPage: absoluteUrl(path),
            author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
            publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL, logo: { '@type': 'ImageObject', url: `${SITE_URL}/el-panorama.png` } },
            isBasedOn: Object.values(selectedAnalysis.medios).flatMap((m) => m.urls).slice(0, 30),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Análisis', item: `${SITE_URL}/analisis/` },
              { '@type': 'ListItem', position: 3, name: selectedAnalysis.tema, item: absoluteUrl(path) },
            ],
          },
        ],
      });
    } else if (!selectedId && analyses.length > 0) {
      applySeo({
        title: `Análisis de actualidad | ${SITE_NAME}`,
        description: 'Análisis comparativos sobre cómo distintos medios españoles cubren los temas de actualidad, con contexto, cronología y fuentes consultadas.',
        path: '/',
        type: 'website',
      });
    }
  }, [selectedAnalysis, selectedId, analyses.length]);

  if (selectedAnalysis) {
    return (
      <AnalysisDetail
        analysis={selectedAnalysis}
        newsItems={newsItems}
        onBack={() => onBack?.()}
      />
    );
  }

  if (loading) {
    return (
      <section className="analysis-list-container analysis-state-container" aria-labelledby="analysis-list-title" aria-busy="true">
        <header className="analysis-list-heading">
          <h1 id="analysis-list-title">Análisis de actualidad</h1>
          <p className="analysis-list-subtitle">Compara cómo distintos medios españoles cubren los temas de actualidad.</p>
        </header>
        <div className="analysis-items-list analysis-items-list-loading" aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => (
            <div className="analysis-list-item analysis-list-item-skeleton" key={index}>
              <span className="analysis-card-image-wrap" />
              <div className="analysis-item-content">
                <span className="analysis-skeleton-line analysis-skeleton-line-title" />
                <span className="analysis-skeleton-line analysis-skeleton-line-meta" />
              </div>
              <span className="analysis-item-arrow">→</span>
            </div>
          ))}
        </div>
        <p className="sr-only" role="status">Cargando análisis…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="analysis-list-container analysis-state-container" aria-labelledby="analysis-list-title">
        <header className="analysis-list-heading">
          <h1 id="analysis-list-title">Análisis de actualidad</h1>
          <p className="analysis-list-subtitle">Compara cómo distintos medios españoles cubren los temas de actualidad.</p>
        </header>
        <div className="analysis-status analysis-status--error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)}>
            Volver a intentar
          </button>
        </div>
      </section>
    );
  }

  if (selectedId && !selectedAnalysis) {
    return (
      <section className="analysis-list-container analysis-state-container" aria-labelledby="analysis-list-title">
        <header className="analysis-list-heading">
          <h1 id="analysis-list-title">Análisis de actualidad</h1>
          <p className="analysis-list-subtitle">Compara cómo distintos medios españoles cubren los temas de actualidad.</p>
        </header>
        <div className="analysis-status analysis-status--error" role="alert">
          <p>No se encontró el análisis solicitado.</p>
          <button type="button" onClick={onBack}>
            Volver a los análisis
          </button>
        </div>
      </section>
    );
  }

  if (analyses.length === 0) {
    return (
      <section className="analysis-list-container analysis-state-container" aria-labelledby="analysis-list-title">
        <header className="analysis-list-heading">
          <h1 id="analysis-list-title">Análisis de actualidad</h1>
          <p className="analysis-list-subtitle">Compara cómo distintos medios españoles cubren los temas de actualidad.</p>
        </header>
        <p className="analysis-status">Todavía no hay análisis disponibles.</p>
      </section>
    );
  }

  const visibleAnalyses = analyses.slice(0, visibleCount);

  return (
    <section className="analysis-list-container" aria-labelledby="analysis-list-title">
      <header className="analysis-list-heading">
        <h1 id="analysis-list-title">Análisis de actualidad</h1>
        <p className="analysis-list-subtitle">Compara cómo distintos medios españoles cubren los temas de actualidad.</p>
      </header>
      <div className="analysis-items-list">
        {visibleAnalyses.map((analysis) => {
          const mediaNames = Object.keys(analysis.medios);
          const id = getAnalysisId(analysis);
          const slug = getAnalysisSlug(analysis);

          return (
            <a
              key={id}
              className="analysis-list-item"
              href={`${import.meta.env.BASE_URL}analisis/${encodeURIComponent(slug)}/`}
              onClick={(event) => {
                if (onSelect && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) {
                  event.preventDefault();
                  onSelect(slug);
                }
              }}
            >
              <span className="analysis-card-image-wrap" aria-hidden="true">
                <img
                  className="analysis-card-image"
                  src={getArticleImage(newsItems.find((item) => item.url === analysis.medios[mediaNames[0]]?.urls[0]))}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  width={112}
                  height={104}
                />
              </span>
              <span className="analysis-item-content">
                <span className="analysis-item-title">{analysis.tema}</span>
                <span className="analysis-item-date">
                  <time dateTime={analysis.fecha_analisis}>{formatAnalysisDate(analysis.fecha_analisis)}</time>
                  <span>{analysis.estadisticas.total_medios} medios</span>
                </span>
              </span>
              <span className="analysis-item-arrow" aria-hidden="true">→</span>
            </a>
          );
        })}
      </div>

      {visibleCount < analyses.length && (
        <div className="news-pagination">
          <span>Mostrando {visibleAnalyses.length} de {analyses.length} análisis</span>
          <button
            type="button"
            className="load-more-btn"
            onClick={() => setVisibleCount((count) => Math.min(count + ANALYSIS_BATCH_SIZE, analyses.length))}
          >
            Ver más análisis
          </button>
        </div>
      )}
    </section>
  );
}

function AnalysisDetail({
  analysis,
  newsItems,
  onBack,
}: {
  analysis: AnalysisDocument;
  newsItems: NewsItem[];
  onBack: () => void;
}) {
  return (
    <article className="analysis-detail-container">
      <header className="analysis-detail-header">
        <button type="button" className="analysis-back-button" onClick={onBack}>
          <span aria-hidden="true">←</span> Volver a los análisis
        </button>
        <p className="analysis-eyebrow">Análisis de cobertura</p>
        <h1 className="analysis-detail-title">{analysis.tema}</h1>
        <p className="analysis-detail-date">
          Publicado <time dateTime={analysis.fecha_analisis}>{formatAnalysisDate(analysis.fecha_analisis)}</time>
        </p>
      </header>

      <div className="analysis-detail-content">
        <div className="analysis-sections">
          {Object.entries(analysis.secciones).map(([key, text]) => (
            <section className="analysis-detail-section" key={key}>
              <h3>{SECTION_LABELS[key as AnalysisSectionKey] ?? key}</h3>
              <SectionText text={text} />
            </section>
          ))}
        </div>

        <section className="analysis-detail-section analysis-media-section">
          <div className="analysis-section-heading">
            <div>
              <p className="analysis-eyebrow">Fuentes consultadas</p>
              <h3>Artículos por medio</h3>
            </div>
          </div>
          <div className="analysis-media-grid">
            {Object.entries(analysis.medios).map(([medium, details]) => (
              <section className="analysis-medium" key={medium}>
                <div className="analysis-medium-heading">
                  <h4>{medium}</h4>
                </div>
                {details.urls.length > 0 && (
                  <ul className="analysis-urls-list">
                    {details.urls.map((articleUrl, index) => {
                      const href = safeExternalUrl(articleUrl);
                      const article = newsItems.find((item) => item.url === articleUrl);
                      const articleTitle = getArticleTitle(article, medium);
                      return (
                        <li key={`${articleUrl}-${index}`}>
                          <article className="analysis-article">
                            <img
                              className="analysis-article-image"
                              src={getArticleImage(article)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              width={96}
                              height={96}
                              onError={(event) => {
                                event.currentTarget.src = FALLBACK_IMAGE;
                              }}
                            />
                            {href ? (
                              <a href={href} target="_blank" rel="noopener noreferrer">
                                <span>{articleTitle}</span>
                                <span className="analysis-article-link-icon" aria-hidden="true">↗</span>
                              </a>
                            ) : (
                              <span className="analysis-invalid-url">{articleTitle}</span>
                            )}
                          </article>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </section>

        <section className="analysis-stats" aria-label="Datos de cobertura">
          <div className="analysis-stat">
            <span>Artículos analizados</span>
            <strong>{analysis.estadisticas.total_articulos}</strong>
          </div>
          <div className="analysis-stat">
            <span>Medios incluidos</span>
            <strong>{analysis.estadisticas.total_medios}</strong>
          </div>
        </section>

        <p className="analysis-editorial-note">
          Este análisis resume la información incluida en las fuentes disponibles; no sustituye la consulta de los artículos originales.
        </p>
      </div>
    </article>
  );
}
