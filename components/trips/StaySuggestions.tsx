'use client';

import { useEffect, useMemo, useState } from 'react';
import { BedDouble, ExternalLink, Star, X } from 'lucide-react';
import { cityApi, type City } from '@/lib/api/cities';
import { hotelApi, type HotelOfferPage } from '@/lib/api/hotels';
import { formatVnd } from '@/lib/api/travel-request';
import { cityByName, nearestCity, nightsBetween, pointOf, rankByDistance } from '@/lib/trips/stays';
import { ErrorNote, card, formatDate, secondaryButton } from '@/components/travel/TravelShell';
import type { PlannedStay } from '@/types/itinerary';

type Offer = HotelOfferPage['content'][number];
type Found = { key: string; offers: Offer[] | null };
type Point = { latitude: number; longitude: number };
export type StayChoice = Omit<PlannedStay, 'previousBase'>;
/** A stay of a saved trip has no known price. */
export type ShownStay = Omit<StayChoice, 'totalPerNight'> & { totalPerNight: number | null };

const SHOWN = 3;
const GUESTS = [['adults', 'Người lớn', 1, 20], ['children', 'Trẻ em', 0, 20], ['rooms', 'Phòng', 1, 10]] as const;

export default function StaySuggestions({ checkIn, checkOut, center, destination, stops, stay, stayHint, busy, onChoose, onRemove }: {
  checkIn: string; checkOut: string;
  /** Hotels are searched in the city nearest to this point, or else in the city named by the destination. */
  center: Point | null; destination?: string; stops: readonly Point[];
  stay: ShownStay | undefined; stayHint: string; busy: boolean;
  onChoose: (stay: StayChoice, point: Point | null) => void; onRemove: () => void;
}) {
  const [cities, setCities] = useState<City[] | null>(null);
  const [failedCities, setFailedCities] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [guests, setGuests] = useState({ adults: stay?.adults ?? 2, children: stay?.children ?? 0, rooms: stay?.rooms ?? 1 });

  const nights = nightsBetween(checkIn, checkOut);
  const city = useMemo(() => cities && ((center && nearestCity(cities, center)) ?? cityByName(cities, destination ?? '')), [cities, center, destination]);
  const cityId = city?.id;
  const { adults, children, rooms } = guests;
  const key = JSON.stringify([cityId, checkIn, checkOut, adults, children, rooms, attempt]);

  useEffect(() => {
    let current = true;
    cityApi.getAllCities().then(all => { if (current) { setCities(all); setFailedCities(false); } }, () => { if (current) setFailedCities(true); });
    return () => { current = false; };
  }, [attempt]);

  useEffect(() => {
    if (!cityId) return;
    let current = true;
    const timer = setTimeout(() => {
      hotelApi.searchHotelOfferPage({ cityId, checkIn, checkOut, adults, children, rooms, size: 50 }).then(
        page => { if (current) setFound({ key, offers: page.content }); },
        () => { if (current) setFound({ key, offers: null }); });
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [key, cityId, checkIn, checkOut, adults, children, rooms]);

  const ready = found?.key === key ? found : null;
  const ranked = ready?.offers ? rankByDistance(ready.offers, stops) : [];
  const failed = failedCities || (ready !== null && ready.offers === null);
  const search = new URLSearchParams({ checkIn, checkOut, rooms: String(rooms), adults: String(adults), children: String(children) });

  return (
    <section className={`${card} space-y-3`} aria-label="Gợi ý chỗ ở">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><BedDouble className="h-5 w-5 text-[#0057FF]" />Gợi ý chỗ ở cho lịch trình</h2>
        <p className="text-xs text-[#656F81]">{city ? `${city.name} · ` : ''}{formatDate(checkIn)} – {formatDate(checkOut)} · {nights} đêm · ưu tiên nơi gần các điểm trong lịch trình</p>
      </div>
      {stay && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[#0057FF] bg-[#E8EFFC] px-3 py-2 text-sm text-[#0B2E68]" data-testid="chosen-stay">
          <div>
            <p className="font-medium">Đã chọn: {stay.hotelName}</p>
            <p className="text-xs">{stay.roomTypeName ? `${stay.roomTypeName} · ` : ''}{stay.rooms} phòng · {stay.totalPerNight === null ? `${nights} đêm` : `khoảng ${formatVnd(stay.totalPerNight * nights)} cho ${nights} đêm`}</p>
            <p className="text-xs">{stayHint}</p>
          </div>
          <button type="button" aria-label={`Bỏ chọn ${stay.hotelName}`} disabled={busy} className="rounded p-1 hover:bg-white/60 disabled:opacity-40" onClick={onRemove}><X className="h-4 w-4" /></button>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        {GUESTS.map(([field, text, min, max]) => (
          <label key={field} className="text-xs text-[#656F81]">{text}
            <input type="number" min={min} max={max} value={guests[field]} disabled={busy} className="mt-0.5 w-full rounded-lg border border-[#DDDFE3] bg-white px-2 py-1 text-sm text-[#1F2226]"
              onChange={e => setGuests(current => ({ ...current, [field]: Math.min(max, Math.max(min, Math.trunc(Number(e.target.value)) || min)) }))} />
          </label>
        ))}
      </div>
      {failed ? (
        <div className="space-y-2">
          <ErrorNote message="Chưa tìm được chỗ ở lúc này. Lịch trình của bạn không bị ảnh hưởng." />
          <button type="button" className={secondaryButton} onClick={() => setAttempt(count => count + 1)}>Thử lại</button>
        </div>
      ) : cities && !city ? <p className="text-sm text-[#656F81]">CheckInn chưa có khách sạn quanh khu vực này.</p>
        : !ready ? <p role="status" className="text-sm text-[#656F81]">Đang tìm phòng trống…</p>
          : ranked.length === 0 ? <p className="text-sm text-[#656F81]">Chưa có phòng trống phù hợp ở {city!.name} trong những ngày này.</p> : (
            <ul className="space-y-3">
              {ranked.slice(0, showAll ? undefined : SHOWN).map(({ hotel, averageKm }) => {
                const { matchedOffer: offer, reviews } = hotel;
                const room = hotel.roomTypes?.find(type => type.id === offer.roomTypeId);
                const image = hotel.mediaAssets?.[0]?.url;
                const chosen = stay?.hotelId === hotel.id && stay.roomTypeId === offer.roomTypeId && stay.rooms === rooms && stay.adults === adults && stay.children === children;
                return (
                  <li key={hotel.id} className="flex gap-3 rounded-xl border border-[#E8E9F1] p-3" data-testid="stay-option">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {image && <img src={image} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-lg object-cover" />}
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-semibold">{hotel.name}</p>
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#656F81]">
                        {!!hotel.starRating && <span className="inline-flex items-center">{hotel.starRating}<Star className="ml-0.5 h-3 w-3 fill-[#F5A623] text-[#F5A623]" /></span>}
                        <span>{reviews.averageRating === null ? 'Chưa có đánh giá' : `${reviews.averageRating.toFixed(1)}/10 (${reviews.totalReviews} đánh giá)`}</span>
                      </p>
                      {averageKm !== null && <p className="text-xs text-[#656F81]">Cách các điểm trung bình {averageKm.toFixed(1).replace('.', ',')} km đường chim bay</p>}
                      <p className="mt-1"><strong className="text-[#0057FF]">{formatVnd(offer.totalPerNight)}</strong><span className="text-xs text-[#656F81]"> /đêm{room ? ` · ${room.name}` : ''}</span></p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <button type="button" disabled={busy || chosen} className="rounded-lg bg-[#0057FF] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40" aria-label={`Chọn ${hotel.name}`}
                          onClick={() => onChoose({
                            hotelId: hotel.id, hotelName: hotel.name, roomTypeId: offer.roomTypeId, roomTypeName: room?.name ?? null,
                            checkIn, checkOut, rooms, adults, children, totalPerNight: offer.totalPerNight,
                          }, pointOf(hotel.address))}>{chosen ? 'Đã chọn' : 'Chọn'}</button>
                        <a href={`/hotel/${hotel.id}?${search}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[#0057FF] underline">Xem chi tiết<ExternalLink className="h-3 w-3" /></a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      {!showAll && ranked.length > SHOWN && <button type="button" className="text-sm text-[#0057FF] underline" onClick={() => setShowAll(true)}>Xem thêm {ranked.length - SHOWN} nơi khác</button>}
      <p className="text-xs text-[#656F81]">Giá mỗi đêm là giá cơ bản, chưa phải tổng tiền cuối cùng.</p>
    </section>
  );
}
