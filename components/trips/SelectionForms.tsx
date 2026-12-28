'use client';

import { useEffect, useState } from 'react';
import hotelApi, { type Hotel, type RoomType } from '@/lib/api/hotels';
import { transportApi } from '@/lib/api/transport';
import { tourApi } from '@/lib/api/tours';
import { formatVnd } from '@/lib/api/travel-request';
import { PAST_DATE_MESSAGE, fromToday, isPastDay } from '@/lib/booking/bookable-date';
import { vietnamToday } from '@/lib/booking/stay-lifecycle';
import { addDays } from '@/lib/trips/flow';
import type { BusDeparture, PublicTour, SeatMap, TourSummary } from '@/types/travel';
import type { BusDepartureSelection, HotelStaySelection, TourDepartureSelection } from '@/types/trip';
import HotelPicker, { type PickedHotel } from '@/components/community/HotelPicker';
import CityPicker, { type PickedCity } from '@/components/travel/CityPicker';
import SeatMapView from '@/components/travel/SeatMapView';
import { ErrorNote, errorText, formatDate, formatTime, inputClass, primaryButton, secondaryButton } from '@/components/travel/TravelShell';

interface FormProps<S> {
  defaultDate: string;
  onSubmit: (selection: S) => void;
  busy?: boolean;
  submitLabel: string;
}

const label = 'mb-1 block text-sm font-medium text-[#383E48]';

function NumberField({ id, text, value, min, max, onChange }: { id: string; text: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      <input id={id} type="number" className={inputClass} min={min} max={max} value={value}
        onChange={e => onChange(Math.min(max, Math.max(min, Math.trunc(Number(e.target.value)) || min)))} />
    </div>
  );
}

export function HotelSelectionForm({ defaultDate, onSubmit, busy, submitLabel, initial }: FormProps<HotelStaySelection> & { initial?: HotelStaySelection }) {
  const [picked, setPicked] = useState<PickedHotel | null>(null);
  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [roomTypeId, setRoomTypeId] = useState('');
  const [checkIn, setCheckIn] = useState(fromToday(initial?.checkInDate ?? defaultDate));
  const [checkOut, setCheckOut] = useState(initial && initial.checkOutDate > checkIn ? initial.checkOutDate : addDays(checkIn, 1));
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [adults, setAdults] = useState(initial?.adults ?? 2);
  const [children, setChildren] = useState(initial?.children ?? 0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!picked) return;
    let current = true;
    hotelApi.getHotelById(picked.id)
      .then(found => { if (current) { setHotel(found); setRoomTypeId(''); setError(null); } })
      .catch(e => { if (current) setError(errorText(e)); });
    return () => { current = false; };
  }, [picked]);

  const rooms: RoomType[] = (hotel?.roomTypes ?? []).filter(room => room.isActive !== false);
  const nights = checkOut > checkIn ? Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000) : 0;
  const valid = !!hotel && !!roomTypeId && nights >= 1 && nights <= 30 && !isPastDay(checkIn);

  return (
    <div className="space-y-3">
      <HotelPicker value={picked} onChange={next => { setPicked(next); if (!next) { setHotel(null); setRoomTypeId(''); } }} />
      <ErrorNote message={error} />
      {hotel && rooms.length === 0 && <p className="text-sm text-[#656F81]">Khách sạn này chưa có loại phòng đang mở bán.</p>}
      {rooms.length > 0 && (
        <fieldset className="space-y-2">
          <legend className={label}>Loại phòng</legend>
          {rooms.map(room => (
            <label key={room.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm ${roomTypeId === room.id ? 'border-[#0057FF] bg-[#F1F5FF]' : 'border-[#DDDFE3] bg-white'}`}>
              <span className="flex items-center gap-2"><input type="radio" name="room-type" checked={roomTypeId === room.id} onChange={() => setRoomTypeId(room.id)} />{room.name}</span>
              {(room.pricePerNight ?? room.basePrice) != null && <span className="text-[#656F81]">{formatVnd((room.pricePerNight ?? room.basePrice) as number)}/đêm</span>}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="stay-in" className={label}>Nhận phòng</label>
          <input id="stay-in" type="date" className={inputClass} min={vietnamToday()} value={checkIn} onChange={e => setCheckIn(e.target.value)} /></div>
        <div><label htmlFor="stay-out" className={label}>Trả phòng</label>
          <input id="stay-out" type="date" className={inputClass} min={checkIn} value={checkOut} onChange={e => setCheckOut(e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <NumberField id="stay-rooms" text="Số phòng" value={quantity} min={1} max={10} onChange={setQuantity} />
        <NumberField id="stay-adults" text="Người lớn" value={adults} min={1} max={40} onChange={setAdults} />
        <NumberField id="stay-children" text="Trẻ em" value={children} min={0} max={40} onChange={setChildren} />
      </div>
      {isPastDay(checkIn) && <p role="alert" className="text-sm text-[#B42318]">{PAST_DATE_MESSAGE}</p>}
      {nights > 30 && <p role="alert" className="text-sm text-[#B42318]">Tối đa 30 đêm cho mỗi lần lưu trú.</p>}
      <p className="text-xs text-[#656F81]">Giá và tình trạng phòng được kiểm tra khi bạn đặt gói chuyến đi. Việc thêm vào lịch trình chưa giữ phòng.</p>
      <button type="button" className={primaryButton} disabled={!valid || busy}
        onClick={() => onSubmit({ hotelId: hotel!.id, roomTypeId, checkInDate: checkIn, checkOutDate: checkOut, quantity, adults, children })}>{submitLabel}</button>
    </div>
  );
}

export function BusSelectionForm({ defaultDate, onSubmit, busy, submitLabel }: FormProps<BusDepartureSelection>) {
  const [origin, setOrigin] = useState<PickedCity | null>(null);
  const [destination, setDestination] = useState<PickedCity | null>(null);
  const [date, setDate] = useState(fromToday(defaultDate));
  const [results, setResults] = useState<BusDeparture[] | null>(null);
  const [chosen, setChosen] = useState<BusDeparture | null>(null);
  const [map, setMap] = useState<SeatMap | null>(null);
  const [seats, setSeats] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function search() {
    if (!origin || !destination) return;
    setLoading(true); setError(null); setChosen(null); setMap(null); setSeats([]);
    try {
      setResults((await transportApi.search({ originCityId: origin.id, destinationCityId: destination.id, date, size: 20 })).items);
    } catch (e) { setError(errorText(e)); setResults(null); } finally { setLoading(false); }
  }

  async function choose(departure: BusDeparture) {
    setChosen(departure); setMap(null); setSeats([]); setError(null);
    try { setMap(await transportApi.seatMap(departure.id)); } catch (e) { setError(errorText(e)); }
  }

  const toggle = (code: string) => setSeats(current => current.includes(code) ? current.filter(c => c !== code) : [...current, code]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <CityPicker label="Điểm đi" value={origin} onChange={setOrigin} />
        <CityPicker label="Điểm đến" value={destination} onChange={setDestination} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div><label htmlFor="bus-date" className={label}>Ngày đi</label>
          <input id="bus-date" type="date" className={inputClass} min={vietnamToday()} value={date} onChange={e => setDate(e.target.value)} /></div>
        <button type="button" className={secondaryButton} disabled={!origin || !destination || origin.id === destination.id || !date || isPastDay(date) || loading} onClick={search}>Tìm chuyến</button>
      </div>
      <ErrorNote message={isPastDay(date) ? PAST_DATE_MESSAGE : error} />
      {loading && <p className="text-sm text-[#656F81]">Đang tìm chuyến…</p>}
      {results?.length === 0 && <p className="text-sm text-[#656F81]">Chưa có chuyến phù hợp trong ngày này.</p>}
      {results && results.length > 0 && (
        <ul className="space-y-2" aria-label="Chuyến xe">
          {results.map(d => (
            <li key={d.id}>
              <button type="button" onClick={() => choose(d)}
                className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm ${chosen?.id === d.id ? 'border-[#0057FF] bg-[#F1F5FF]' : 'border-[#DDDFE3] bg-white hover:border-[#0057FF]'}`}>
                <span><strong>{formatTime(d.departureAt)} → {formatTime(d.arrivalAt)}</strong> · {d.operatorName ?? 'Nhà xe'}</span>
                <span className="text-[#656F81]">{formatVnd(d.seatPrice)}/ghế · còn {d.availableSeats} ghế</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen && map && (
        <div className="space-y-2">
          <p className={label}>Chọn ghế (tối đa 10)</p>
          <SeatMapView map={map} selected={seats} onToggle={toggle} />
          <p className="text-sm">Đã chọn: <strong>{seats.length ? seats.join(', ') : 'chưa có'}</strong>{seats.length > 0 && <> · tạm tính {formatVnd(chosen.seatPrice * seats.length)}</>}</p>
        </div>
      )}
      <p className="text-xs text-[#656F81]">Ghế được giữ khi bạn đặt gói chuyến đi, việc chọn ở đây chưa giữ chỗ.</p>
      <button type="button" className={primaryButton} disabled={!chosen || seats.length === 0 || busy}
        onClick={() => onSubmit({ departureId: chosen!.id, seatCodes: seats })}>{submitLabel}</button>
    </div>
  );
}

export function TourSelectionForm({ defaultDate, onSubmit, busy, submitLabel }: FormProps<TourDepartureSelection>) {
  const [destination, setDestination] = useState<PickedCity | null>(null);
  const [from, setFrom] = useState(fromToday(defaultDate));
  const [to, setTo] = useState(addDays(from, 14));
  const [results, setResults] = useState<TourSummary[] | null>(null);
  const [tour, setTour] = useState<PublicTour | null>(null);
  const [departureId, setDepartureId] = useState('');
  const [slots, setSlots] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function search() {
    if (!destination) return;
    setLoading(true); setError(null); setTour(null); setDepartureId('');
    try { setResults((await tourApi.search({ destinationCityId: destination.id, from, to, size: 20 })).items); }
    catch (e) { setError(errorText(e)); setResults(null); } finally { setLoading(false); }
  }

  async function choose(summary: TourSummary) {
    setDepartureId(''); setError(null);
    try { setTour(await tourApi.tour(summary.id)); } catch (e) { setError(errorText(e)); }
  }

  const departure = tour?.departures.find(d => d.id === departureId) ?? null;
  const maxSlots = Math.max(1, Math.min(20, departure?.availableSlots ?? 20));

  return (
    <div className="space-y-3">
      <CityPicker label="Điểm đến của tour" value={destination} onChange={setDestination} />
      <div className="flex flex-wrap items-end gap-3">
        <div><label htmlFor="tour-from" className={label}>Khởi hành từ</label>
          <input id="tour-from" type="date" className={inputClass} min={vietnamToday()} value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label htmlFor="tour-to" className={label}>đến</label>
          <input id="tour-to" type="date" className={inputClass} min={from} value={to} onChange={e => setTo(e.target.value)} /></div>
        <button type="button" className={secondaryButton} disabled={!destination || isPastDay(from) || loading} onClick={search}>Tìm tour</button>
      </div>
      <ErrorNote message={isPastDay(from) ? PAST_DATE_MESSAGE : error} />
      {loading && <p className="text-sm text-[#656F81]">Đang tìm tour…</p>}
      {results?.length === 0 && <p className="text-sm text-[#656F81]">Chưa có tour phù hợp.</p>}
      {results && results.length > 0 && (
        <ul className="space-y-2" aria-label="Tour">
          {results.map(t => (
            <li key={t.id}>
              <button type="button" onClick={() => choose(t)}
                className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm ${tour?.id === t.id ? 'border-[#0057FF] bg-[#F1F5FF]' : 'border-[#DDDFE3] bg-white hover:border-[#0057FF]'}`}>
                <span><strong>{t.title}</strong> · {t.durationDays} ngày</span>
                <span className="text-[#656F81]">từ {formatVnd(t.priceFrom)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {tour && (
        <fieldset className="space-y-2">
          <legend className={label}>Ngày khởi hành</legend>
          {tour.departures.length === 0 && <p className="text-sm text-[#656F81]">Tour này chưa có lịch khởi hành mở bán.</p>}
          {tour.departures.map(d => (
            <label key={d.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm ${departureId === d.id ? 'border-[#0057FF] bg-[#F1F5FF]' : 'border-[#DDDFE3] bg-white'} ${d.availableSlots === 0 ? 'opacity-50' : ''}`}>
              <span className="flex items-center gap-2"><input type="radio" name="tour-departure" disabled={d.availableSlots === 0} checked={departureId === d.id}
                onChange={() => { setDepartureId(d.id); setSlots(s => Math.min(s, Math.max(1, d.availableSlots))); }} />{formatDate(d.startDate)}</span>
              <span className="text-[#656F81]">{formatVnd(d.price)}/khách · {d.availableSlots > 0 ? `còn ${d.availableSlots} chỗ` : 'hết chỗ'}</span>
            </label>
          ))}
        </fieldset>
      )}
      {departure && (
        <div className="max-w-[10rem]"><NumberField id="tour-slots" text="Số khách" value={slots} min={1} max={maxSlots} onChange={setSlots} /></div>
      )}
      <button type="button" className={primaryButton} disabled={!departure || busy} onClick={() => onSubmit({ departureId, slots })}>{submitLabel}</button>
    </div>
  );
}
