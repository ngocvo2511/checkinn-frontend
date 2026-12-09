'use client';

import { useState } from 'react';
import { BedDouble, Bus, MapPin, Mountain, StickyNote } from 'lucide-react';
import { defaultRequired } from '@/lib/trips/flow';
import type { SellableTripItemType, TripItemInput, TripItemType } from '@/types/trip';
import PlacePicker, { type PickedPlace } from '@/components/community/PlacePicker';
import { BusSelectionForm, HotelSelectionForm, TourSelectionForm } from '@/components/trips/SelectionForms';
import { ErrorNote, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

const TYPES: Array<{ type: TripItemType; label: string; icon: typeof MapPin }> = [
  { type: 'PLACE', label: 'Địa điểm', icon: MapPin },
  { type: 'HOTEL_STAY', label: 'Khách sạn', icon: BedDouble },
  { type: 'BUS_DEPARTURE', label: 'Xe khách', icon: Bus },
  { type: 'TOUR_DEPARTURE', label: 'Tour', icon: Mountain },
  { type: 'NOTE', label: 'Ghi chú', icon: StickyNote },
];

export default function AddItemPanel({ date, onAdd, onClose, error }: {
  date: string;
  onAdd: (input: TripItemInput) => Promise<void>;
  onClose: () => void;
  error: string | null;
}) {
  const [type, setType] = useState<TripItemType>('PLACE');
  const [required, setRequired] = useState(true);
  const [busy, setBusy] = useState(false);
  const [place, setPlace] = useState<PickedPlace | null>(null);
  const [note, setNote] = useState('');

  async function submit(input: TripItemInput) {
    setBusy(true);
    try { await onAdd(input); } finally { setBusy(false); }
  }

  const pick = (next: TripItemType) => {
    setType(next);
    if (next === 'HOTEL_STAY' || next === 'BUS_DEPARTURE' || next === 'TOUR_DEPARTURE') setRequired(defaultRequired(next as SellableTripItemType));
  };
  const sellable = type === 'HOTEL_STAY' || type === 'BUS_DEPARTURE' || type === 'TOUR_DEPARTURE';

  return (
    <div className="mt-3 space-y-4 rounded-2xl border border-[#B8C7E8] bg-[#F8FAFF] p-4" role="group" aria-label="Thêm vào ngày">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Loại mục">
        {TYPES.map(({ type: t, label, icon: Icon }) => (
          <button key={t} type="button" role="tab" aria-selected={type === t} onClick={() => pick(t)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${type === t ? 'bg-[#0057FF] text-white' : 'bg-white text-[#383E48] hover:bg-[#F1F2F3]'}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {sellable && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)} />
          Bắt buộc (nếu không giữ/xác nhận được dịch vụ này, cả đơn sẽ được hoàn tiền)
        </label>
      )}

      {type === 'PLACE' && (
        <div className="space-y-3">
          <PlacePicker value={place} onChange={setPlace} />
          <button type="button" className={primaryButton} disabled={!place || busy}
            onClick={() => submit({ type: 'PLACE', selection: { placeId: place!.id } })}>Thêm địa điểm</button>
        </div>
      )}
      {type === 'HOTEL_STAY' && <HotelSelectionForm defaultDate={date} busy={busy} submitLabel="Thêm khách sạn"
        onSubmit={selection => submit({ type: 'HOTEL_STAY', required, selection })} />}
      {type === 'BUS_DEPARTURE' && <BusSelectionForm defaultDate={date} busy={busy} submitLabel="Thêm chuyến xe"
        onSubmit={selection => submit({ type: 'BUS_DEPARTURE', required, selection })} />}
      {type === 'TOUR_DEPARTURE' && <TourSelectionForm defaultDate={date} busy={busy} submitLabel="Thêm tour"
        onSubmit={selection => submit({ type: 'TOUR_DEPARTURE', required, selection })} />}
      {type === 'NOTE' && (
        <div className="space-y-3">
          <label htmlFor="note-text" className="block text-sm font-medium">Ghi chú</label>
          <textarea id="note-text" className={inputClass} rows={3} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} />
          <button type="button" className={primaryButton} disabled={!note.trim() || busy}
            onClick={() => submit({ type: 'NOTE', note: note.trim(), selection: {} })}>Thêm ghi chú</button>
        </div>
      )}

      <ErrorNote message={error} />
      <button type="button" className={secondaryButton} onClick={onClose}>Đóng</button>
    </div>
  );
}
