import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import './SearchPage.css';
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

const AnalysisCard = lazy(() => import('./AnalysisCard'));
const NewsView = lazy(() => import('./NewsView'));
const NewsletterDialog = lazy(() => import('./newsletter/NewsletterDialog'));

type SearchRequest = {
  id: number;
  text: string;
};

function NewsletterLauncher() {
  const [loaded, setLoaded] = useState(false);

  if (!loaded) {
    return (
      <button type="button" className="newsletter-toggle" onClick={() => setLoaded(true)}>
        Newsletter
      </button>
    );
  }

  return (
    <Suspense fallback={<span className="newsletter-toggle" role="status">Cargando…</span>}>
      <NewsletterDialog autoOpen />
    </Suspense>
  );
}

export default function SearchPage({ items, trends, newsLoading = false, newsError = null }: SearchPageProps) {
  const [query, setQuery] = useState('');
  const [searchRequest, setSearchRequest] = useState<SearchRequest | null>(null);
  const [route, setRoute] = useState<Route>(() => parseRouteFromLocation(window.location.pathname, window.location.hash));
  const [showSearch, setShowSearch] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const showAnalysis = route.view === 'analysis';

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

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchRequest((current) => ({ id: (current?.id ?? 0) + 1, text: query }));
    navigate({ view: 'news' });
    setShowSearch(false);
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
            <NewsletterLauncher />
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
        <Suspense fallback={<div className="loading-container" role="status">Cargando…</div>}>
          {showAnalysis ? (
            <AnalysisCard
              newsItems={items}
              selectedId={route.view === 'analysis' ? route.analysisId : null}
              onSelect={(id) => navigate({ view: 'analysis', analysisId: id })}
              onBack={() => navigate({ view: 'analysis', analysisId: null })}
            />
          ) : (
            <NewsView
              items={items}
              trends={trends}
              newsLoading={newsLoading}
              newsError={newsError}
              searchRequest={searchRequest}
              onQueryChange={setQuery}
            />
          )}
        </Suspense>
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
