import { useEffect, useState } from 'react';
import mockdata from './config/json/merged_json.json';
import './App.css';
import ErrorPage from './Error';
import CONFIG from './config/config';
import SearchPage from './SearchPage';
import type { NewsItem, TrendsItem } from './types';

type DataState =
  | { data: NewsItem[] }
  | { e: { description: string } };

type TrendsState =
  | { trends: TrendsItem[]; summary?: unknown }
  | { e: { description: string } };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === 'string';
}

function isNewsItem(value: unknown): value is NewsItem {
  if (!isRecord(value)) return false;

  const imageIsValid =
    value.image === undefined ||
    value.image === null ||
    typeof value.image === 'string' ||
    (isRecord(value.image) &&
      isOptionalString(value.image.url) &&
      isOptionalString(value.image.credits));

  return (
    typeof value.title === 'string' &&
    typeof value.url === 'string' &&
    (value.id === undefined ||
      typeof value.id === 'string' ||
      typeof value.id === 'number') &&
    isOptionalString(value.author) &&
    isOptionalString(value.date) &&
    isOptionalString(value.subtitle) &&
    isOptionalString(value.subtitles) &&
    isOptionalString(value.body) &&
    isOptionalString(value.newspaper) &&
    (value.tags === undefined ||
      (Array.isArray(value.tags) &&
        value.tags.every((tag) => typeof tag === 'string'))) &&
    imageIsValid
  );
}

function isTagCounts(value: unknown): value is {
  title: number;
  subtitle: number;
  total: number;
} {
  return (
    isRecord(value) &&
    typeof value.title === 'number' &&
    typeof value.subtitle === 'number' &&
    typeof value.total === 'number'
  );
}

function transformTagDictionary(payload: unknown): TrendsItem[] {
  if (!isRecord(payload)) {
    throw new TypeError('Formato de tendencias no válido');
  }

  return Object.entries(payload)
    .flatMap(([title, value]) =>
      title.trim().length > 0 && isTagCounts(value)
        ? [{
            id: title,
            title,
            news_count: value.total,
            title_count: value.title,
            subtitle_count: value.subtitle,
          }]
        : []
    )
    .sort((a, b) =>
      b.news_count - a.news_count ||
      a.title.localeCompare(b.title, 'es')
    )
    .slice(0, 10);
}

function getErrorMessage(error: unknown): string {
  return error instanceof globalThis.Error ? error.message : String(error);
}

function App() {
  const [dataState, setDataState] = useState<DataState>({ data: [] });
  const [trendsState, setTrendsState] = useState<TrendsState>({ trends: [] });
  const [loadingNews, setLoadingNews] = useState(true);
  const [loadingTrends, setLoadingTrends] = useState(true);

  useEffect(() => {
    async function downloadData() {
      try {
        if (!CONFIG.use_server) {
          setDataState({ data: mockdata });
          return;
        }

        const response = await fetch(CONFIG.news_url);
        if (!response.ok) {
          throw new globalThis.Error(
            `HTTP ${response.status}: ${response.statusText}`
          );
        }

        const payload: unknown = await response.json();
        if (!Array.isArray(payload) || !payload.every(isNewsItem)) {
          throw new TypeError('Formato de noticias no válido');
        }
        setDataState({ data: payload });
      } catch (error: unknown) {
        setDataState({ e: { description: getErrorMessage(error) } });
      } finally {
        setLoadingNews(false);
      }
    }

    async function downloadTrends() {
      try {
        const response = await fetch(CONFIG.trends_url);
        if (!response.ok) {
          throw new globalThis.Error(`HTTP ${response.status}`);
        }

        const payload: unknown = await response.json();
        const trends = transformTagDictionary(payload);
        setTrendsState({ trends });
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        setTrendsState({ e: { description: message } });
        console.warn('Trends no disponibles:', message);
      } finally {
        setLoadingTrends(false);
      }
    }

    void Promise.all([downloadData(), downloadTrends()]);
  }, []);

  // Las tendencias son complementarias: no bloquean el primer render de noticias.
  const loading = loadingNews;
  const hasNewsError = 'e' in dataState;
  const hasTrendsError = 'e' in trendsState;

  return (
    <>
      {loading ? (
        <div className="loading-container">
          <p>🔄 Cargando noticias...</p>
        </div>
      ) : hasNewsError ? (
        <ErrorPage error={dataState.e} />
      ) : (
        <SearchPage 
          items={dataState.data} 
          trends={('trends' in trendsState) ? trendsState.trends : []}
        />
      )}

      {/* Status trends si falla */}
      {!loadingTrends && hasTrendsError && (
        <div className="trends-warning">
          ⚠️ Trends temporalmente no disponibles
        </div>
      )}
    </>
  );
}

export default App;
