'use client';

import { useEffect, useState } from 'react';
import { Building2, MapPin, X } from 'lucide-react';
import { cityApi } from '@/lib/api/cities';
import { searchPlaces } from '@/lib/api/place-catalog';
import { inputClass } from '@/components/travel/TravelShell';
import type { ItineraryBase } from '@/types/itinerary';

interface Option extends ItineraryBase { key: string; label: string; detail: string; city: boolean }

async function search(term: string): Promise<Option[]> {
  const [cities, places] = await Promise.allSettled([cityApi.searchLocations(term), searchPlaces(term, { limit: 6 })]);
  if (cities.status === 'rejected' && places.status === 'rejected') throw cities.reason;
  const options: Option[] = [];
  if (cities.status === 'fulfilled') {
    for (const city of cities.value.slice(0, 6)) {
      // Not every city has coordinates, and a plan cannot start from an unknown point.
      if (typeof city.latitude !== 'number' || typeof city.longitude !== 'number') continue;
      options.push({ key: `city-${city.id}`, label: city.name, detail: city.parentName ?? 'Trung tâm', latitude: city.latitude, longitude: city.longitude, city: true });
    }
  }
  if (places.status === 'fulfilled') {
    for (const place of places.value.items) {
      options.push({ key: `place-${place.id}`, label: place.name, detail: [place.address, place.provinceName].filter(Boolean).join(' · '), latitude: place.latitude, longitude: place.longitude, city: false });
    }
  }
  return options;
}

export default function BasePicker({ value, onChange }: { value: ItineraryBase | null; onChange: (base: ItineraryBase | null) => void }) {
  const [keyword, setKeyword] = useState('');
  const [result, setResult] = useState<{ term: string; options: Option[]; failed: boolean } | null>(null);
  const term = keyword.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      search(term).then(
        options => { if (current) setResult({ term, options, failed: false }); },
        () => { if (current) setResult({ term, options: [], failed: true }); });
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [term]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0057FF] bg-[#E8EFFC] px-3 py-2">
        <span className="inline-flex min-w-0 items-center gap-2 text-sm font-medium text-[#0B2E68]"><MapPin className="h-4 w-4 shrink-0" /><span className="truncate">{value.label ?? 'Điểm đã chọn'}</span></span>
        <button type="button" onClick={() => onChange(null)} aria-label="Chọn điểm xuất phát khác" className="rounded p-1 text-[#0B2E68] hover:bg-white/60"><X className="h-4 w-4" /></button>
      </div>
    );
  }

  const ready = term.length >= 2 && result?.term === term;
  return (
    <div>
      <input id="plan-base" type="search" className={inputClass} value={keyword} maxLength={100} autoComplete="off"
        onChange={e => setKeyword(e.target.value)} placeholder="Ví dụ: Đà Lạt, hoặc một địa điểm gần nơi bạn ở" />
      {term.length >= 2 && !ready && <p className="mt-2 text-xs text-[#656F81]" aria-busy="true">Đang tìm…</p>}
      {ready && result.failed && <p role="alert" className="mt-2 text-xs text-[#B42318]">Chưa tìm được lúc này. Vui lòng thử lại.</p>}
      {ready && !result.failed && result.options.length === 0 && <p className="mt-2 text-xs text-[#656F81]">Không có kết quả phù hợp.</p>}
      {ready && result.options.length > 0 && (
        <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-[#DDDFE3] bg-white" aria-label="Kết quả điểm xuất phát">
          {result.options.map(option => (
            <li key={option.key}>
              <button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-[#F1F2F3]"
                onClick={() => { onChange({ latitude: option.latitude, longitude: option.longitude, label: option.label.slice(0, 200) }); setKeyword(''); }}>
                {option.city ? <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#656F81]" /> : <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#656F81]" />}
                <span className="min-w-0"><span className="block truncate font-medium">{option.label}</span><span className="block truncate text-xs text-[#656F81]">{option.detail}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
