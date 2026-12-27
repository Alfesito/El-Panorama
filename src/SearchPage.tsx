import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import './SearchPage.css';
import AnalysisCard from './AnalysisCard';
import NewsletterDialog from './newsletter/NewsletterDialog';
import ErrorPage from './Error';
import type { NewsItem, TrendsItem } from './types';
import { applySeo, absoluteUrl, DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_NAME, SITE_URL } from './seo';

type SearchPageProps = {
  items: NewsItem[];
  trends?: TrendsItem[];
  newsLoading?: boolean;
  newsError?: string | null;
};

type Route =
  | { view: 'analysis'; analysisId: string | null }
  | { view: 'news' };

const INITIAL_NEWS_COUNT = 20;
const NEWS_BATCH_SIZE = 10;

function normalizePathname(pathname: string): string {
  const value = pathname.replace(/\/+$/, '');
  return value === '' ? '/' : value;
}

function parseRouteFromLocation(pathname: string, hash: string): Route {
  // Compatibilidad con enlaces antiguos con hash.
  const hashValue = hash.replace(/^#\/?/, '').trim();
  if (hashValue) {
    if (hashValue.startsWith('noticias')) return { view: 'news' };
    if (hashValue.startsWith('analisis')) {
      const [, rawId] = hashValue.split('/');
      if (!rawId) return { view: 'analysis', analysisId: null };
      try {
        return { view: 'analysis', analysisId: decodeURIComponent(rawId) };
      } catch {
        return { view: 'analysis', analysisId: rawId };
      }
    }
  }

  const value = normalizePathname(pathname);
  if (value === '/noticias') return { view: 'news' };
  if (value === '/' || value === '/analisis') return { view: 'analysis', analysisId: null };
  if (value.startsWith('/analisis/')) {
    const rawId = value.slice('/analisis/'.length);
    if (!rawId) return { view: 'analysis', analysisId: null };
    try {
      return { view: 'analysis', analysisId: decodeURIComponent(rawId) };
    } catch {
      return { view: 'analysis', analysisId: rawId };
    }
  }
  return { view: 'analysis', analysisId: null };
}

function routeToPath(route: Route): string {
  if (route.view === 'news') return '/noticias/';
  if (route.analysisId) return `/analisis/${encodeURIComponent(route.analysisId)}/`;
  return '/';
}

const normalizeText = (text: string): string => text
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

function getNewsImage(item: NewsItem): string | null {
  const image = typeof item.image === 'string' ? item.image : item.image?.url;
  return image?.trim() || null;
}

function prioritizeNewsByTopic(items: NewsItem[], trends?: TrendsItem[]): NewsItem[] {
  const rankedTopics = [...(trends ?? [])]
    .filter((trend) => trend.news_count > 0)
    .sort((a, b) => b.news_count - a.news_count);

  if (rankedTopics.length === 0 || items.length < 2) return [...items];

  const topicBuckets = rankedTopics.map((topic) => {
    const topicText = normalizeText(topic.title);
    const topicWords = topicText.split(/\s+/).filter(Boolean);

    const matches = items.filter((item) => {
      const tags = item.tags ?? [];
      const normalizedTags = tags.map(normalizeText);
      const articleWords = normalizeText([
        item.title,
        item.subtitle ?? item.subtitles ?? '',
        item.body ?? '',
        ...tags
      ].join(' ')).split(/\W+/).filter(Boolean);

      return normalizedTags.some((tag) => tag === topicText) ||
        (topicWords.length > 0 && topicWords.every((word) => articleWords.includes(word)));
    });

    for (let index = matches.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [matches[index], matches[randomIndex]] = [matches[randomIndex], matches[index]];
    }

    return matches;
  });

  const ordered: NewsItem[] = [];
  const seen = new Set<string>();
  const maxBucketSize = Math.max(0, ...topicBuckets.map((bucket) => bucket.length));

  for (let round = 0; round < maxBucketSize; round += 1) {
    for (const bucket of topicBuckets) {
      const item = bucket[round];
      if (!item) continue;

      const key = item.url || String(item.id ?? item.title);
      if (seen.has(key)) continue;

      seen.add(key);
      ordered.push(item);
    }
  }

  for (const item of items) {
    const key = item.url || String(item.id ?? item.title);
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(item);
  }

  return ordered;
}

export default function SearchPage({ items, trends, newsLoading = false, newsError = null }: SearchPageProps) {
  const [query, setQuery] = useState('');
  const [selectedNewspaper, setSelectedNewspaper] = useState<string | null>(null);
  const prioritizedItems = useMemo(() => prioritizeNewsByTopic(items, trends), [items, trends]);
  const newspaperOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const newspaper = item.newspaper?.trim();
      if (newspaper) counts.set(newspaper, (counts.get(newspaper) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
  }, [items]);
  const [finaldata, setFinaldata] = useState<NewsItem[]>(prioritizedItems);
  const [visibleCount, setVisibleCount] = useState(INITIAL_NEWS_COUNT);
  const [route, setRoute] = useState<Route>(() => parseRouteFromLocation(window.location.pathname, window.location.hash));
  const [showSearch, setShowSearch] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const showAnalysis = route.view === 'analysis';

  const visibleItems = finaldata.slice(0, visibleCount);

  useEffect(() => {
    setFinaldata(prioritizedItems);
  }, [prioritizedItems]);

  useEffect(() => {
    setVisibleCount(Math.min(INITIAL_NEWS_COUNT, finaldata.length));
  }, [finaldata]);

  useEffect(() => {
    if (showSearch) searchInputRef.current?.focus();
  }, [showSearch]);

  useEffect(() => {
    const syncRoute = () => setRoute(parseRouteFromLocation(window.location.pathname, window.location.hash));
    window.addEventListener('popstate', syncRoute);

    const hasLegacyHash = window.location.hash.replace(/^#\/?/, '').trim().length > 0;
    const canonical = routeToPath(parseRouteFromLocation(window.location.pathname, window.location.hash));
    const current = normalizePathname(window.location.pathname);
    if (hasLegacyHash || current !== normalizePathname(canonical)) {
      window.history.replaceState(null, '', canonical);
      setRoute(parseRouteFromLocation(window.location.pathname, ''));
    }

    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  useEffect(() => {
    if (route.view === 'news') {
      applySeo({
        title: `Noticias | ${SITE_NAME}`,
        description: 'Últimas noticias recopiladas de medios españoles. Filtra por periódico o tema y accede a la fuente original.',
        path: '/noticias/',
        type: 'website',
      });
      return;
    }

    if (route.analysisId) {
      // El detalle del análisis actualiza metadatos cuando carga los datos.
      return;
    }

    applySeo({
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      path: '/',
      type: 'website',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'El Panoramax',
          url: absoluteUrl('/'),
          description: DEFAULT_DESCRIPTION,
          isPartOf: { '@id': `${SITE_URL}/#website` },
          inLanguage: 'es-ES',
        },
      ],
    });
  }, [route]);

  const navigate = (nextRoute: Route) => {
    const path = routeToPath(nextRoute);
    if (normalizePathname(window.location.pathname) === normalizePathname(path)) {
      setRoute(nextRoute);
      return;
    }
    window.history.pushState(null, '', path);
    setRoute(nextRoute);
  };

  const filterItems = (searchText: string, newspaper = selectedNewspaper): NewsItem[] => {
    const searchWords = searchText.trim().split(/\s+/).map(normalizeText).filter(Boolean);
    const uniqueTitles = new Set<string>();
    const matches = items.filter((item) => {
      if (newspaper && item.newspaper?.trim() !== newspaper) return false;
      if (searchWords.length === 0) return true;

      const itemText = normalizeText([
        item.title,
        item.subtitle ?? item.subtitles ?? '',
        item.body ?? '',
        ...(item.tags ?? [])
      ].join(' '));
      const matchesQuery = searchWords.every((word) => itemText.includes(word));
      if (!matchesQuery || uniqueTitles.has(item.title)) return false;
      uniqueTitles.add(item.title);
      return true;
    });

    return prioritizeNewsByTopic(matches, trends);
  };

  const formatRelativeTime = (dateString: string): string => {
    try {
      if (!dateString) return 'Fecha no disponible';
      const date = new Date(dateString);
      if (Number.isNaN(date.getTime())) return dateString;
      const now = new Date();
      const diffInMs = now.getTime() - date.getTime();
      const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
      const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
      const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

      if (diffInMinutes < 1) {
        return 'Hace menos de 1 minuto';
      } else if (diffInMinutes < 60) {
        return `Hace ${diffInMinutes} minuto${diffInMinutes !== 1 ? 's' : ''}`;
      } else if (diffInHours < 24) {
        return `Hace ${diffInHours} hora${diffInHours !== 1 ? 's' : ''}`;
      } else if (diffInDays === 1) {
        return 'Hace 1 día';
      } else if (diffInDays < 7) {
        return `Hace ${diffInDays} días`;
      } else if (diffInDays < 30) {
        const weeks = Math.floor(diffInDays / 7);
        return `Hace ${weeks} semana${weeks !== 1 ? 's' : ''}`;
      } else if (diffInDays < 365) {
        const months = Math.floor(diffInDays / 30);
        return `Hace ${months} mes${months !== 1 ? 'es' : ''}`;
      } else {
        const years = Math.floor(diffInDays / 365);
        return `Hace ${years} año${years !== 1 ? 's' : ''}`;
      }
    } catch {
      return dateString;
    }
  };

  const formatDateTime = (dateString: string): string | undefined => {
    const date = new Date(dateString);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  };

  const filterByQuery = () => {
    setFinaldata(filterItems(query));
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    filterByQuery();
    setShowSearch(false);
  };

  const filterByTrend = (trendTitle: string) => {
    setFinaldata(filterItems(trendTitle));
    setQuery(trendTitle);
    setShowSearch(false);
  };

  const filterAllTopics = () => {
    setQuery('');
    setFinaldata(filterItems('', selectedNewspaper));
    setShowSearch(false);
  };

  const filterByNewspaper = (newspaper: string | null) => {
    setSelectedNewspaper(newspaper);
    setFinaldata(filterItems(query, newspaper));
  };

  const loadNextBatch = () => {
    setVisibleCount((count) => Math.min(count + NEWS_BATCH_SIZE, finaldata.length));
  };

  return (
    <div className="search-page-container">
      <div className="main-layout">
        <header className="page-header">
          <a
            className="header-content brand-home-link"
            href="/"
            aria-label="Ir al inicio de El Panoramax"
            onClick={(event) => {
              event.preventDefault();
              navigate({ view: 'analysis', analysisId: null });
              setShowSearch(false);
            }}
          >
            <img
              className="logo-icon"
              src={`${import.meta.env.BASE_URL}el-panorama.png`}
              alt=""
              aria-hidden="true"
              width={32}
              height={32}
            />
            <div className="brand-block">
              <p className="brand-title">
                <span className="brand-prefix">El</span>{' '}
                <span>Panorama</span><span className="brand-x">x</span>
              </p>
              <p className="brand-tagline">Noticias de la actualidad mundial y española</p>
            </div>
          </a>

          <nav className="tabs-container" aria-label="Secciones">
            <button
              type="button"
              className={`tab-btn ${!showAnalysis ? 'active' : ''}`}
              aria-pressed={!showAnalysis}
              onClick={() => {
                navigate({ view: 'news' });
                setShowSearch(false);
              }}
            >
              Noticias
            </button>
            <button
              type="button"
              className={`tab-btn ${showAnalysis ? 'active' : ''}`}
              aria-pressed={showAnalysis}
              onClick={() => {
                navigate({ view: 'analysis', analysisId: null });
                setShowSearch(false);
              }}
            >
              Análisis
            </button>
          </nav>

          <div className="header-actions">
            <NewsletterDialog />
            <div className="header-search-container">
              <button
                type="button"
                className="header-search-toggle"
                aria-expanded={showSearch}
                aria-controls="news-search-panel"
                onClick={() => setShowSearch((isOpen) => !isOpen)}
              >
                <span aria-hidden="true">⌕</span>
                <span>Buscar</span>
              </button>
              {showSearch && (
                <form id="news-search-panel" className="header-search-panel" role="search" onSubmit={submitSearch}>
                  <label className="sr-only" htmlFor="news-search-input">Buscar noticias</label>
                  <input
                    ref={searchInputRef}
                    id="news-search-input"
                    className="search-input"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setShowSearch(false);
                    }}
                    placeholder="Buscar noticias, medios o temas…"
                  />
                </form>
              )}
            </div>
          </div>
        </header>

        <main id="contenido-principal" className="page-main">
        {showAnalysis ? (
          <AnalysisCard
            newsItems={items}
            selectedId={route.view === 'analysis' ? route.analysisId : null}
            onSelect={(id) => navigate({ view: 'analysis', analysisId: id })}
            onBack={() => navigate({ view: 'analysis', analysisId: null })}
          />
        ) : newsLoading ? (
          <div className="loading-container" role="status" aria-live="polite">
            <p>🔄 Cargando noticias...</p>
          </div>
        ) : newsError ? (
          <ErrorPage error={{ description: newsError }} />
        ) : (
          <>
            <h1 className="sr-only">Últimas noticias de medios españoles</h1>
            <section className="media-strip" aria-labelledby="media-heading">
              <div className="media-strip-heading">
                <h2 id="media-heading">Periódicos</h2>
                <span>Filtra por medio</span>
              </div>
              <div className="media-list">
                <button
                  type="button"
                  className="media-item"
                  aria-pressed={selectedNewspaper === null}
                  onClick={() => filterByNewspaper(null)}
                >
                  <span>Todos</span>
                  <span className="media-count">{items.length}</span>
                </button>
                {newspaperOptions.map(({ name, count }) => (
                  <button
                    key={name}
                    type="button"
                    className="media-item"
                    aria-pressed={selectedNewspaper === name}
                    onClick={() => filterByNewspaper(selectedNewspaper === name ? null : name)}
                  >
                    <span>{name}</span>
                    <span className="media-count">{count}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="trends-strip" aria-labelledby="trends-heading">
              <div className="trends-strip-heading">
                <h2 id="trends-heading">Temas en conversación</h2>
                <span>Con noticias en varios medios</span>
              </div>
              <div className="trends-list">
                <button
                  type="button"
                  className="trend-item trend-item-all"
                  aria-pressed={query === ''}
                  onClick={filterAllTopics}
                >
                  <span>Todas</span>
                </button>
                {trends
                  ?.filter((trend) => trend.news_count > 0)
                  .slice()
                  .sort((a, b) => b.news_count - a.news_count)
                  .slice(0, 10)
                  .map((trend) => (
                    <button
                      key={trend.id}
                      type="button"
                      className="trend-item"
                      aria-label={`${trend.title}, ${trend.news_count} noticias`}
                      aria-pressed={query === trend.title}
                      onClick={() => filterByTrend(trend.title)}
                    >
                      <span>{trend.title}</span>
                      <span className="trend-count">{trend.news_count}</span>
                    </button>
                  ))}
              </div>
            </section>

            <section className="resultados-card" aria-label="Últimas noticias">
            {visibleItems.length === 0 ? (
              <p className="news-empty">No se encontraron noticias para esta búsqueda.</p>
            ) : (
              <ul className="resultados-list">
                {visibleItems.map((item, index) => {
                  const imageUrl = getNewsImage(item);
                  const subtitle = item.subtitle ?? item.subtitles;
                  const isoDate = formatDateTime(item.date ?? '');
                  const isFeatured = index === 0;

                  return (
                    <li
                      key={item.id ?? item.url ?? `${item.newspaper ?? 'medio'}-${index}`}
                      className={`news-card ${isFeatured ? 'news-card-featured' : ''} ${imageUrl ? 'has-image' : ''}`}
                    >
                      {imageUrl && (
                        <figure className="news-image-figure">
                          <div className="news-image-wrap">
                            <img
                              className="news-image"
                              src={imageUrl}
                              alt={`Imagen de la noticia: ${item.title}`}
                              loading={isFeatured ? 'eager' : 'lazy'}
                              fetchPriority={isFeatured ? 'high' : 'auto'}
                              decoding="async"
                              width={1200}
                              height={675}
                            />
                          </div>
                        </figure>
                      )}

                      <div className="news-card-content">
                        <div className="news-eyebrow">
                          <span>{item.newspaper ?? 'Medio'}</span>
                          <time dateTime={isoDate}>{formatRelativeTime(item.date ?? '')}</time>
                        </div>
                        <h2 className="news-title">
                          {item.url ? (
                            <a className="news-title-link" href={item.url} target="_blank" rel="noopener noreferrer">
                              {item.title}
                            </a>
                          ) : (
                            item.title
                          )}
                        </h2>
                        {subtitle && <p className="news-excerpt">{subtitle}</p>}

                        <div className="news-card-footer">
                          <span className="news-author">{item.author || 'Redacción'}</span>
                          {item.url && (
                            <a
                              href={item.url}
                              className="read-more-btn"
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Leer en {item.newspaper ?? 'la fuente'} <span aria-hidden="true">↗</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {visibleCount < finaldata.length && (
              <div className="news-pagination">
                <span>Mostrando {visibleItems.length} de {finaldata.length} noticias</span>
                <button type="button" className="load-more-btn" onClick={loadNextBatch}>
                  Ver más noticias
                </button>
              </div>
            )}
            </section>
          </>
        )}
        </main>

        <footer className="site-footer" aria-label="Información del sitio">
          <p className="site-footer-text">
            El Panoramax reúne titulares de medios españoles y publica análisis comparativos de cobertura. Sin cookies, rastreo ni publicidad desesperante.
          </p>
          <nav className="site-footer-links" aria-label="Enlaces informativos">
            <a href="/sobre/">Qué es El Panoramax</a>
            <a href="/metodologia/">Metodología y fuentes</a>
            <a href="/transparencia/">Transparencia</a>
            <a href="/condiciones-newsletter.html">Newsletter y privacidad</a>
            <a href="mailto:elpanoramax@gmail.com">Contacto</a>
          </nav>
        </footer>
      </div>
    </div>
  );
}
