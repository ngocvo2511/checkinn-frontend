'use client';

import { useEffect, useState } from 'react';
import type { OperatorProfile, OperatorProfileInput } from '@/types/travel';
import { ErrorNote, card, errorText, inputClass, primaryButton } from './TravelShell';

/** The public brand shown to guests; it must be saved before any listing can be submitted for approval. */
export default function OperatorProfileCard({ load, save, label }: {
  load: () => Promise<OperatorProfile>;
  save: (input: OperatorProfileInput) => Promise<OperatorProfile>;
  label: string;
}) {
  const [name, setName] = useState('');
  const [hotline, setHotline] = useState('');
  const [saved, setSaved] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    load().then(p => { setName(p.displayName); setHotline(p.hotline ?? ''); setSaved(true); })
      .catch(e => { if (e?.code === 'NOT_FOUND') setSaved(false); else setError(errorText(e)); });
  }, [load]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const p = await save({ displayName: name.trim(), hotline: hotline.trim() || undefined });
      setName(p.displayName);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={card}>
      <h2 className="text-base font-semibold">Thông tin đơn vị</h2>
      {saved === false && <p className="mt-1 text-sm text-[#9A5B00]">Hãy lưu tên hiển thị trước khi gửi duyệt {label}.</p>}
      <form className="mt-3 grid gap-3 md:grid-cols-[1fr_12rem_auto] md:items-end" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <div>
          <label htmlFor="operator-name" className="mb-1 block text-sm font-medium">Tên hiển thị</label>
          <input id="operator-name" value={name} maxLength={120} onChange={e => setName(e.target.value)} className={inputClass} required />
        </div>
        <div>
          <label htmlFor="operator-hotline" className="mb-1 block text-sm font-medium">Hotline</label>
          <input id="operator-hotline" value={hotline} maxLength={30} onChange={e => setHotline(e.target.value)} className={inputClass} />
        </div>
        <button className={primaryButton} disabled={busy || !name.trim()}>Lưu</button>
      </form>
      <div className="mt-3"><ErrorNote message={error} /></div>
    </section>
  );
}
