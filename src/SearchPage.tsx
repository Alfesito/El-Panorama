import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import './SearchPage.css';
import WebViewPage from './WebViewPage';
import AnalysisCard from './AnalysisCard';
import NewsletterDialog from './newsletter/NewsletterDialog';
import ErrorPage from './Error';
import type { NewsItem, TrendsItem } from './types';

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

function parseRoute(hash: string): Route {
  const value = hash.replace(/^#\/?/, '').trim();
  if (value.startsWith('noticias')) {
    return { view: 'news' };
  }

  if (value.startsWith('analisis')) {
    const [, rawId] = value.split('/');
    if (!rawId) return { view: 'analysis', analysisId: null };
    try {
      return { view: 'analysis', analysisId: decodeURIComponent(rawId) };
    } catch {
      return { view: 'analysis', analysisId: rawId };
    }
  }

  // Por defecto se muestra la pestaña de análisis.
  return { view: 'analysis', analysisId: null };
}

function routeToHash(route: Route): string {
  if (route.view === 'news') return '#/noticias';
  if (route.analysisId) return `#/analisis/${encodeURIComponent(route.analysisId)}`;
  return '#/analisis';
}

const normalizeText = (text: string): string => text
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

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

    // Baraja cada tema para que varias cargas no muestren siempre el mismo artículo primero.
    for (let index = matches.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [matches[index], matches[randomIndex]] = [matches[randomIndex], matches[index]];
    }

    return matches;
  });

  const ordered: NewsItem[] = [];
  const seen = new Set<string>();
  const maxBucketSize = Math.max(0, ...topicBuckets.map((bucket) => bucket.length));

  // Reparte los artículos en rondas siguiendo la puntuación descendente de los temas.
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

  // Conserva también al final noticias que no estén asociadas a un tema puntuado.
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
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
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
    const syncRoute = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', syncRoute);

    const canonical = routeToHash(parseRoute(window.location.hash));
    if (window.location.hash !== canonical) {
      window.history.replaceState(null, '', canonical);
      setRoute(parseRoute(canonical));
    }

    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  const navigate = (nextRoute: Route) => {
    const hash = routeToHash(nextRoute);
    if (window.location.hash === hash) {
      setRoute(nextRoute);
      return;
    }
    window.location.hash = hash;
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
      const matches = searchWords.every((word) => itemText.includes(word));
      if (!matches || uniqueTitles.has(item.title)) return false;
      uniqueTitles.add(item.title);
      return true;
    });

    return prioritizeNewsByTopic(matches, trends);
  };

  // Función para formatear fecha relativa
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

  return selectedUrl ? (
    <WebViewPage url={selectedUrl} onBack={() => setSelectedUrl(null)} />
  ) : (
    <div className="search-page-container">
      {/* Layout principal */}
      <div className="main-layout">
        <header className="page-header">
          <div className="header-content">
            <img
              className="logo-icon"
              src={`${import.meta.env.BASE_URL}el-panorama.png`}
              alt=""
              aria-hidden="true"
            />
            <h1 className="brand-title" aria-label="El Panoramax">
              <span className="brand-prefix">El</span>{' '}
              <span>Panorama</span><span className="brand-x">x</span>
            </h1>
          </div>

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
                  const imageUrl = typeof item.image === 'string' ? item.image : item.image?.url;
                  const subtitle = item.subtitle ?? item.subtitles;

                  return (
                    <li
                      key={item.id ?? item.url ?? `${item.newspaper ?? 'medio'}-${index}`}
                      className={`news-card ${index === 0 ? 'news-card-featured' : ''} ${imageUrl ? 'has-image' : ''}`}
                    >
                      {imageUrl && (
                        <figure className="news-image-figure">
                          <div className="news-image-wrap">
                            <img
                              className="news-image"
                              src={imageUrl}
                              alt=""
                              loading={index === 0 ? 'eager' : 'lazy'}
                              decoding="async"
                            />
                          </div>
                        </figure>
                      )}

                      <div className="news-card-content">
                        <div className="news-eyebrow">
                          <span>{item.newspaper ?? 'Medio'}</span>
                          <span>{formatRelativeTime(item.date ?? '')}</span>
                        </div>
                        <h2 className="news-title">{item.title}</h2>
                        {subtitle && <p className="news-excerpt">{subtitle}</p>}

                        <div className="news-card-footer">
                          <span className="news-author">{item.author || 'Redacción'}</span>
                          <button
                            onClick={() => setSelectedUrl(item.url)}
                            className="read-more-btn"
                            disabled={!item.url}
                          >
                            Leer noticia <span aria-hidden="true">↗</span>
                          </button>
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
      </div>
    </div>
  );
}
