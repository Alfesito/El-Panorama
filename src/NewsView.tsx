import { useCallback, useEffect, useMemo, useState } from 'react';
import './SearchPage.css';
import ErrorPage from './Error';
import LazyImage from './LazyImage';
import type { NewsItem, TrendsItem } from './types';

type SearchRequest = {
  id: number;
  text: string;
};

type NewsViewProps = {
  items: NewsItem[];
  trends?: TrendsItem[];
  newsLoading?: boolean;
  newsError?: string | null;
  searchRequest?: SearchRequest | null;
  onQueryChange?: (query: string) => void;
};

type PreparedNewsItem = {
  item: NewsItem;
  normalizedText: string;
  normalizedTags: string[];
  articleWords: Set<string>;
};

const INITIAL_NEWS_COUNT = 20;
const NEWS_BATCH_SIZE = 10;

const normalizeText = (text: string): string => text
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

function getNewsImage(item: NewsItem): string | null {
  const image = typeof item.image === 'string' ? item.image : item.image?.url;
  return image?.trim() || null;
}

function prepareNewsItems(items: NewsItem[]): PreparedNewsItem[] {
  return items.map((item) => {
    const tags = item.tags ?? [];
    const normalizedText = normalizeText([
      item.title,
      item.subtitle ?? item.subtitles ?? '',
      item.body ?? '',
      ...tags,
    ].join(' '));

    return {
      item,
      normalizedText,
      normalizedTags: tags.map(normalizeText),
      articleWords: new Set(normalizedText.split(/\W+/u).filter(Boolean)),
    };
  });
}

function prioritizeNewsByTopic(
  preparedItems: PreparedNewsItem[],
  trends?: TrendsItem[],
): NewsItem[] {
  const rankedTopics = [...(trends ?? [])]
    .filter((trend) => trend.news_count > 0)
    .sort((a, b) => b.news_count - a.news_count);

  if (rankedTopics.length === 0 || preparedItems.length < 2) {
    return preparedItems.map(({ item }) => item);
  }

  const topicBuckets = rankedTopics.map((topic) => {
    const topicText = normalizeText(topic.title);
    const topicWords = topicText.split(/\s+/).filter(Boolean);

    const matches = preparedItems
      .filter(({ normalizedTags, articleWords }) =>
        normalizedTags.some((tag) => tag === topicText) ||
        (topicWords.length > 0 && topicWords.every((word) => articleWords.has(word)))
      )
      .map(({ item }) => item);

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

  for (const { item } of preparedItems) {
    const key = item.url || String(item.id ?? item.title);
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(item);
  }

  return ordered;
}

function formatRelativeTime(dateString: string): string {
  try {
    if (!dateString) return 'Fecha no disponible';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return dateString;
    const now = new Date();
    const diffInMs = now.getTime() - date.getTime();
    const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
    const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
    const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

    if (diffInMinutes < 1) return 'Hace menos de 1 minuto';
    if (diffInMinutes < 60) {
      return `Hace ${diffInMinutes} minuto${diffInMinutes !== 1 ? 's' : ''}`;
    }
    if (diffInHours < 24) {
      return `Hace ${diffInHours} hora${diffInHours !== 1 ? 's' : ''}`;
    }
    if (diffInDays === 1) return 'Hace 1 día';
    if (diffInDays < 7) return `Hace ${diffInDays} días`;
    if (diffInDays < 30) {
      const weeks = Math.floor(diffInDays / 7);
      return `Hace ${weeks} semana${weeks !== 1 ? 's' : ''}`;
    }
    if (diffInDays < 365) {
      const months = Math.floor(diffInDays / 30);
      return `Hace ${months} mes${months !== 1 ? 'es' : ''}`;
    }

    const years = Math.floor(diffInDays / 365);
    return `Hace ${years} año${years !== 1 ? 's' : ''}`;
  } catch {
    return dateString;
  }
}

function formatDateTime(dateString: string): string | undefined {
  const date = new Date(dateString);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export default function NewsView({
  items,
  trends,
  newsLoading = false,
  newsError = null,
  searchRequest = null,
  onQueryChange,
}: NewsViewProps) {
  const [query, setQuery] = useState('');
  const [selectedNewspaper, setSelectedNewspaper] = useState<string | null>(null);
  const [filteredItems, setFilteredItems] = useState<NewsItem[] | null>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_NEWS_COUNT);
  const preparedItems = useMemo(() => prepareNewsItems(items), [items]);
  const prioritizedItems = useMemo(
    () => prioritizeNewsByTopic(preparedItems, trends),
    [preparedItems, trends],
  );
  const finaldata = filteredItems ?? prioritizedItems;
  const visibleItems = finaldata.slice(0, visibleCount);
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
  const visibleTrends = useMemo(() => (
    (trends ?? [])
      .filter((trend) => trend.news_count > 0)
      .slice()
      .sort((a, b) => b.news_count - a.news_count)
      .slice(0, 10)
  ), [trends]);

  const filterItems = useCallback((searchText: string, newspaper = selectedNewspaper): NewsItem[] => {
    const searchWords = searchText.trim().split(/\s+/).map(normalizeText).filter(Boolean);
    const uniqueTitles = new Set<string>();
    const matches = preparedItems.filter(({ item, normalizedText }) => {
      if (newspaper && item.newspaper?.trim() !== newspaper) return false;
      if (searchWords.length === 0) return true;

      const matchesQuery = searchWords.every((word) => normalizedText.includes(word));
      if (!matchesQuery || uniqueTitles.has(item.title)) return false;
      uniqueTitles.add(item.title);
      return true;
    });

    return prioritizeNewsByTopic(matches, trends);
  }, [preparedItems, selectedNewspaper, trends]);

  useEffect(() => {
    if (!searchRequest) return;
    setQuery(searchRequest.text);
    setFilteredItems(filterItems(searchRequest.text));
    setVisibleCount(INITIAL_NEWS_COUNT);
  }, [filterItems, searchRequest]);

  const filterByTrend = (trendTitle: string) => {
    setFilteredItems(filterItems(trendTitle));
    setQuery(trendTitle);
    onQueryChange?.(trendTitle);
    setVisibleCount(INITIAL_NEWS_COUNT);
  };

  const filterAllTopics = () => {
    setQuery('');
    onQueryChange?.('');
    setFilteredItems(filterItems('', selectedNewspaper));
    setVisibleCount(INITIAL_NEWS_COUNT);
  };

  const filterByNewspaper = (newspaper: string | null) => {
    setSelectedNewspaper(newspaper);
    setFilteredItems(filterItems(query, newspaper));
    setVisibleCount(INITIAL_NEWS_COUNT);
  };

  if (newsLoading) {
    return (
      <div className="loading-container" role="status" aria-live="polite">
        <p>🔄 Cargando noticias...</p>
      </div>
    );
  }

  if (newsError) {
    return <ErrorPage error={{ description: newsError }} />;
  }

  return (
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
          {visibleTrends.map((trend) => (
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
                        <LazyImage
                          className="news-image"
                          src={imageUrl}
                          alt={`Imagen de la noticia: ${item.title}`}
                          loading={isFeatured ? 'eager' : 'lazy'}
                          fetchPriority={isFeatured ? 'high' : 'auto'}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          width={1200}
                          height={675}
                          immediate={isFeatured}
                          rootMargin={isFeatured ? '0px' : '300px 0px'}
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
            <button
              type="button"
              className="load-more-btn"
              onClick={() => setVisibleCount((count) => Math.min(count + NEWS_BATCH_SIZE, finaldata.length))}
            >
              Ver más noticias
            </button>
          </div>
        )}
      </section>
    </>
  );
}
