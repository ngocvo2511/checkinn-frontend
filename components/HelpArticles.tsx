'use client';

import { useEffect, useState } from 'react';
import { getHelpArticles, groupArticles, type HelpArticle } from '@/lib/api/help';

export default function HelpArticles() {
  const [articles, setArticles] = useState<HelpArticle[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let current = true;
    getHelpArticles().then(list => { if (current) setArticles(list); })
      .catch(failure => { if (current) setError(failure instanceof Error ? failure.message : 'Không thể tải dữ liệu lúc này. Vui lòng thử lại.'); });
    return () => { current = false; };
  }, [attempt]);

  // The articles arrive after the page, so the browser cannot follow the link to one of them by itself.
  useEffect(() => {
    if (!articles) return;
    const follow = () => {
      const id = window.location.hash.slice(1);
      if (!articles.some(a => a.id === id)) return;
      setFilter('');
      setOpen(ids => new Set(ids).add(id));
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [articles]);

  if (error) return (
    <div role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">
      <p>Chưa tải được bài trợ giúp. {error}</p>
      <button type="button" className="mt-3 rounded-lg bg-[#0057FF] px-4 py-2 font-medium text-white"
        onClick={() => { setError(''); setAttempt(n => n + 1); }}>Tải lại</button>
    </div>
  );
  if (!articles) return <p role="status" className="text-[#6A7282]">Đang tải bài trợ giúp…</p>;

  const groups = groupArticles(articles, filter);
  const toggle = (id: string, shown: boolean) => setOpen(ids => {
    if (ids.has(id) === shown) return ids;
    const next = new Set(ids);
    if (shown) next.add(id); else next.delete(id);
    return next;
  });
  return (
    <div className="flex flex-col gap-8">
      <div>
        <label htmlFor="help-filter" className="mb-2 block text-sm font-medium text-[#454C58]">Lọc theo tiêu đề</label>
        <input id="help-filter" type="search" value={filter} onChange={e => setFilter(e.target.value)} maxLength={100} placeholder="Ví dụ: hủy phòng"
          className="h-12 w-full max-w-lg rounded-xl border border-[#DDDFE3] px-4 focus:outline-[#0057FF]" />
      </div>
      {groups.length === 0 && <p role="status" className="text-[#6A7282]">Không có bài nào có tiêu đề như vậy.</p>}
      {groups.map(group => (
        <section key={group.name} aria-label={group.name}>
          <h2 className="mb-3 text-xl font-semibold text-[#454C58]">{group.name}</h2>
          <div className="divide-y divide-[#DDDFE3] rounded-xl border border-[#DDDFE3]">
            {group.articles.map(article => (
              <details key={article.id} id={article.id} open={open.has(article.id)} onToggle={e => toggle(article.id, e.currentTarget.open)} className="scroll-mt-28 p-4">
                <summary className="cursor-pointer font-medium text-[#1F2226]">{article.title}</summary>
                <p className="mt-3 whitespace-pre-line leading-7 text-[#383E48]">{article.body}</p>
                <a href={`#${article.id}`} className="mt-2 inline-block text-sm text-[#0057FF] underline">Link tới bài này</a>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
