export type NewsItem = {
  id?: string | number;
  author?: string | null;
  date?: string | null;
  subtitle?: string | null;
  subtitles?: string | null;
  body?: string | null;
  tags?: string[];
  title: string;
  url: string;
  newspaper?: string | null;
  image?: string | { url?: string | null; credits?: string | null } | null;
};

export type TrendsItem = {
  id: number | string;
  title: string;
  news_count: number;
  title_count?: number;
  subtitle_count?: number;
};
