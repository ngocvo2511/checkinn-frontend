import { useCallback, useEffect, useState } from 'react';
import { errorText } from '@/components/travel/TravelShell';
import type { Page } from '@/types/travel';

/** `load` must be memoized: a new function identity restarts the list from the first page. */
export function usePagedList<T>(load: ((page: number) => Promise<Page<T>>) | null) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!load) return;
    let active = true;
    load(page)
      .then(result => {
        if (!active) return;
        setItems(previous => (page === 0 ? result.items : [...previous, ...result.items]));
        setTotal(result.totalItems);
        setError(null);
      })
      .catch(e => { if (active) setError(errorText(e)); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [load, page, version]);

  const reset = useCallback(() => { setItems([]); setTotal(0); setPage(0); setLoaded(false); }, []);
  const reload = useCallback(() => { setPage(0); setVersion(v => v + 1); }, []);
  const loadMore = useCallback(() => setPage(p => p + 1), []);
  return { items, loaded, error, setError, hasMore: items.length < total, reset, reload, loadMore };
}
