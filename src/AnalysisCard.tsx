import { useEffect, useState } from 'react';
import CONFIG from './config/config';
import './AnalysisCard.css';
import type { NewsItem } from './types';

const SECTION_LABELS = {
  contexto: 'Contexto',
  desarrollo: 'Desarrollo',
  cronologia: 'Cronología',
  situacion_actual: 'Situación actual',
  perspectivas_informativas: 'Perspectivas informativas',
  cuestiones_pendientes: 'Cuestiones pendientes',
} as const;

type AnalysisSectionKey = keyof typeof SECTION_LABELS;
const FALLBACK_IMAGE = `${import.meta.env.BASE_URL}el-panorama.png`;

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

function isAnalysisDocument(value: unknown): value is AnalysisDocument {
  if (!isRecord(value)) {
    return false;
  }

  const sections = value.secciones;
  const media = value.medios;
  const statistics = value.estadisticas;
  if (!isRecord(sections) || !isRecord(media) || !isRecord(statistics)) {
    return false;
  }

  const parsedDate = typeof value.fecha_analisis === 'string'
    ? new Date(value.fecha_analisis).getTime()
    : Number.NaN;

  return typeof value.tema === 'string'
    && value.tema.length > 0
    && (value.id === undefined || (typeof value.id === 'string' && value.id.length > 0))
    && Number.isFinite(parsedDate)
    && Object.keys(SECTION_LABELS).every((key) => typeof sections[key] === 'string')
    && Object.values(media).every((medium) => (
      isRecord(medium)
      && isNonNegativeInteger(medium.articulos)
      && Array.isArray(medium.urls)
      && medium.urls.every((url) => typeof url === 'string')
    ))
    && isNonNegativeInteger(statistics.total_articulos)
    && isNonNegativeInteger(statistics.total_medios);
}

function parseAnalysisDocuments(value: unknown): AnalysisDocument[] {
  if (!Array.isArray(value) || !value.every(isAnalysisDocument)) {
    throw new Error('La respuesta recibida no tiene el formato de análisis esperado.');
  }

  return value;
}

function getAnalysisId(analysis: AnalysisDocument): string {
  return analysis.id ?? `${analysis.tema}-${analysis.fecha_analisis}`;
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

  useEffect(() => {
    const controller = new AbortController();

    async function loadAnalyses() {
      setLoading(true);
      setError(null);

      try {
        const response = await fetch(CONFIG.analysis_url, { signal: controller.signal });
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
    ? analyses.find((analysis) => getAnalysisId(analysis) === selectedId) ?? null
    : null;

  useEffect(() => {
    if (selectedId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [selectedId]);

  if (loading) {
    return <p className="analysis-status" role="status">Cargando análisis…</p>;
  }

  if (error) {
    return (
      <div className="analysis-status analysis-status--error" role="alert">
        <p>{error}</p>
        <button type="button" onClick={() => setReloadKey((key) => key + 1)}>
          Volver a intentar
        </button>
      </div>
    );
  }

  if (selectedId && !selectedAnalysis) {
    return (
      <div className="analysis-status analysis-status--error" role="alert">
        <p>No se encontró el análisis solicitado.</p>
        <button type="button" onClick={onBack}>
          Volver a los análisis
        </button>
      </div>
    );
  }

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
    return <p className="analysis-status" role="status">Cargando análisis…</p>;
  }

  if (error) {
    return (
      <div className="analysis-status analysis-status--error" role="alert">
        <p>{error}</p>
        <button type="button" onClick={() => setReloadKey((key) => key + 1)}>
          Volver a intentar
        </button>
      </div>
    );
  }

  if (analyses.length === 0) {
    return <p className="analysis-status">Todavía no hay análisis disponibles.</p>;
  }

  return (
    <section className="analysis-list-container" aria-labelledby="analysis-list-title">
      <header className="analysis-list-heading">
        <h2 id="analysis-list-title">Análisis de actualidad</h2>
      </header>
      <div className="analysis-items-list">
        {analyses.map((analysis) => {
          const mediaNames = Object.keys(analysis.medios);
          const id = getAnalysisId(analysis);

          return (
            <a
              key={id}
              className="analysis-list-item"
              href={`#/analisis/${encodeURIComponent(id)}`}
              onClick={(event) => {
                if (onSelect && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) {
                  event.preventDefault();
                  onSelect(id);
                }
              }}
            >
              <span className="analysis-card-image-wrap" aria-hidden="true">
                <img
                  className="analysis-card-image"
                  src={getArticleImage(newsItems.find((item) => item.url === analysis.medios[mediaNames[0]]?.urls[0]))}
                  alt=""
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
        <h2 className="analysis-detail-title">{analysis.tema}</h2>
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
