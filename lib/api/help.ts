import { readArray, readJson, ReadApiError } from './read-request.ts';

export interface HelpArticle { id: string; group: string; title: string; body: string }
export interface HelpGroup { name: string; articles: HelpArticle[] }

/** Ids are used in links to one article. */
export const validArticleId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
export const articleHref = (id: string) => `/help-center#${id}`;

const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

export async function getHelpArticles(): Promise<HelpArticle[]> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
  const data = await readJson(`${base}/api/hotel/help-articles`) as { articles?: unknown } | null;
  const articles = readArray<HelpArticle>(data?.articles, a => validArticleId(a.id) && text(a.group) && text(a.title) && text(a.body));
  if (articles.length === 0 || new Set(articles.map(a => a.id)).size !== articles.length) throw new ReadApiError('INVALID_RESPONSE');
  return articles;
}

const folded = (v: string) => v.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();

/** Articles whose title holds every typed word, with or without accents, in the groups and order of the server. */
export function groupArticles(articles: HelpArticle[], filter = ''): HelpGroup[] {
  const words = folded(filter).split(' ').filter(Boolean);
  const groups = new Map<string, HelpArticle[]>();
  for (const article of articles) {
    const title = folded(article.title);
    if (words.every(word => title.includes(word))) groups.set(article.group, [...(groups.get(article.group) ?? []), article]);
  }
  return [...groups].map(([name, list]) => ({ name, articles: list }));
}
