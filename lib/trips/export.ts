import type { Itinerary, PlannedStay } from '../../types/itinerary.ts';
import type { TripDetail, TripItem } from '../../types/trip.ts';
import { formatVnd } from '../api/travel-request.ts';
import { addDays } from './flow.ts';
import { MEAL_LABELS, THEME_LABELS, VIOLATION_LABELS, duration } from './itinerary.ts';
import { stayDates } from './stays.ts';

/** One line of the file. Without both times it is an all-day entry of its dates. */
export interface ExportEntry {
  id: string;
  name: string;
  date: string;
  endDate: string;
  start: string | null;
  end: string | null;
  notes: string[];
  location: string | null;
  point: { latitude: number; longitude: number } | null;
  /** False for entries that say nothing about when, such as a note. */
  calendar: boolean;
}

export interface ExportPlan {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  days: { date: string; summary: string | null; entries: ExportEntry[] }[];
  remarks: string[];
}

export const PLACE_CREDIT = 'Dữ liệu địa điểm © những người đóng góp OpenStreetMap (openstreetmap.org/copyright).';
const HOURS_REMARK = 'Giờ mở cửa ghi "ước tính" cần được kiểm tra trước khi đi.';
const NOT_HELD = 'Chưa giữ phòng, giá có thể thay đổi';

export function showDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

const allDay = { start: null, end: null, point: null, location: null, calendar: true };

function plannedStay(stay: PlannedStay): ExportEntry {
  const { nights } = stayDates({ startDate: stay.checkIn, endDate: stay.checkOut });
  return {
    ...allDay, id: `stay-${stay.hotelId}`, name: `Lưu trú: ${stay.hotelName}`, date: stay.checkIn, endDate: stay.checkOut,
    notes: [
      `${stay.roomTypeName ? `${stay.roomTypeName} · ` : ''}${stay.rooms} phòng · ${stay.adults + stay.children} khách`,
      `${showDate(stay.checkIn)} – ${showDate(stay.checkOut)} · ${nights} đêm · khoảng ${formatVnd(stay.totalPerNight * nights)}`, NOT_HELD,
    ],
  };
}

export function exportItinerary(plan: Itinerary, title: string, destination: string, stay?: PlannedStay): ExportPlan {
  const stops = plan.days.flatMap(day => day.stops);
  return {
    title, destination, startDate: plan.startDate, endDate: plan.endDate,
    days: plan.days.map((day, index) => ({
      date: day.date,
      summary: day.stops.length > 0 ? `${day.startTime} – ${day.endTime} · di chuyển ${duration(day.travelMinutes)}` : null,
      entries: [
        ...(index === 0 && stay ? [plannedStay(stay)] : []),
        ...day.stops.map((stop): ExportEntry => {
          // A stop pushed to midnight by an edit has no usable time range.
          const timed = stop.end > stop.start;
          const label = stop.kind === 'MEAL' ? (stop.mealType ? MEAL_LABELS[stop.mealType] : 'Bữa ăn') : stop.theme && THEME_LABELS[stop.theme];
          return {
            id: stop.placeId, name: stop.name, date: day.date, endDate: day.date, start: timed ? stop.start : null, end: timed ? stop.end : null,
            notes: [
              [label, stop.hoursSource === 'ASSUMED' ? 'giờ mở cửa ước tính' : null].filter(Boolean).join(' · '),
              `Di chuyển đến đây: ${duration(stop.travelMinutes)}${stop.travelEstimated ? ' (ước tính)' : ''}`,
              ...stop.violations.map(violation => VIOLATION_LABELS[violation]),
            ].filter(Boolean),
            location: destination, point: { latitude: stop.latitude, longitude: stop.longitude }, calendar: true,
          };
        }),
      ],
    })),
    remarks: [...(stops.some(stop => stop.hoursSource === 'ASSUMED') ? [HOURS_REMARK] : []), PLACE_CREDIT],
  };
}

const localTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function local(iso: string): { date: string; time: string } {
  const parts = Object.fromEntries(localTime.formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function tripEntry(item: TripItem, date: string): ExportEntry {
  const base = { ...allDay, id: item.id, date, endDate: date, notes: item.note ? [item.note] : [] };
  switch (item.type) {
    case 'PLACE':
      return { ...base, name: item.title ?? item.display.name, start: item.plannedStart ?? null, end: item.plannedEnd ?? null, location: item.display.address };
    case 'NOTE':
      return { ...base, name: item.title ?? 'Ghi chú', calendar: false };
    case 'HOTEL_STAY': {
      const s = item.selection;
      return { ...base, name: `Lưu trú: ${item.display.hotelName}`, date: s.checkInDate, endDate: s.checkOutDate, location: item.display.cityName,
        notes: [`${item.display.roomTypeName} · ${s.quantity} phòng · ${s.adults + s.children} khách`, `${showDate(s.checkInDate)} – ${showDate(s.checkOutDate)}`, ...base.notes] };
    }
    case 'BUS_DEPARTURE': {
      const d = item.display;
      const from = local(d.departureAt);
      const to = local(d.arrivalAt);
      return { ...base, name: `Xe khách: ${d.originCityName} – ${d.destinationCityName}`, date: from.date, start: from.time, endDate: to.date, end: to.time,
        notes: [`${d.operatorName ? `${d.operatorName} · ` : ''}ghế ${item.selection.seatCodes.join(', ')}`, ...base.notes] };
    }
    case 'TOUR_DEPARTURE': {
      const d = item.display;
      return { ...base, name: `Tour: ${d.tourTitle}`, date: d.startDate, endDate: addDays(d.startDate, d.durationDays - 1), notes: [`${item.selection.slots} khách`, ...base.notes] };
    }
  }
}

export function exportTrip(trip: TripDetail): ExportPlan {
  const places = trip.days.some(day => day.items.some(item => item.type === 'PLACE'));
  return {
    title: trip.title, destination: trip.destination, startDate: trip.startDate, endDate: trip.endDate,
    days: trip.days.map(day => ({ date: day.date, summary: null, entries: day.items.map(item => tripEntry(item, day.date)) })),
    remarks: places ? [PLACE_CREDIT] : [],
  };
}

export function exportFileName(title: string, extension: string): string {
  const slug = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${slug || 'lich-trinh'}.${extension}`;
}

const escapeText = (value: string): string => value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** RFC 5545 allows 75 octets a line; a longer one continues after a line break and a space. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let result = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) { result += '\r\n '; size = 1; }
    result += char;
    size += bytes;
  }
  return result;
}

const compact = (iso: string): string => iso.replace(/[-:]/g, '').replace(/\.\d+/, '');
/** Vietnam has had one fixed offset since 1975, so UTC needs no time zone block in the file. */
const utc = (date: string, time: string): string => compact(new Date(`${date}T${time}:00+07:00`).toISOString());

export function toCalendar(plan: ExportPlan, now: Date): string {
  const stamp = compact(now.toISOString());
  const events = plan.days.flatMap(day => day.entries).filter(entry => entry.calendar).flatMap(entry => [
    'BEGIN:VEVENT',
    `UID:${entry.id}-${entry.date}@checkinn`,
    `DTSTAMP:${stamp}`,
    ...(entry.start && entry.end
      ? [`DTSTART:${utc(entry.date, entry.start)}`, `DTEND:${utc(entry.endDate, entry.end)}`]
      : [`DTSTART;VALUE=DATE:${compact(entry.date)}`, `DTEND;VALUE=DATE:${compact(addDays(entry.endDate, 1))}`, 'TRANSP:TRANSPARENT']),
    `SUMMARY:${escapeText(entry.name)}`,
    ...(entry.notes.length > 0 ? [`DESCRIPTION:${escapeText(entry.notes.join('\n'))}`] : []),
    ...(entry.location ? [`LOCATION:${escapeText(entry.location)}`] : []),
    ...(entry.point ? [`GEO:${entry.point.latitude.toFixed(6)};${entry.point.longitude.toFixed(6)}`] : []),
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CheckInn//Itinerary//VI', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escapeText(plan.title)}`, ...events, 'END:VCALENDAR', '']
    .map(fold).join('\r\n');
}

const timeText = (entry: ExportEntry): string => !entry.start || !entry.end ? (entry.endDate > entry.date ? 'Cả ngày' : '')
  : entry.endDate > entry.date ? `${entry.start} – ${entry.end} (${showDate(entry.endDate)})` : `${entry.start} – ${entry.end}`;

/** A pdfmake document; its Roboto font has the Vietnamese letters. */
export function toPdfDocument(plan: ExportPlan): Record<string, unknown> {
  return {
    info: { title: plan.title },
    pageSize: 'A4',
    pageMargins: [40, 44, 40, 48],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#1F2226', lineHeight: 1.15 },
    footer: (page: number, pages: number) => ({ text: `CheckInn · trang ${page}/${pages}`, alignment: 'center', fontSize: 8, color: '#656F81', margin: [0, 16, 0, 0] }),
    content: [
      { text: plan.title, fontSize: 20, bold: true },
      { text: `${plan.destination} · ${showDate(plan.startDate)} – ${showDate(plan.endDate)}`, color: '#656F81', margin: [0, 2, 0, 10] },
      ...plan.days.flatMap((day, index) => [
        { text: `Ngày ${index + 1} · ${showDate(day.date)}`, fontSize: 13, bold: true, color: '#0057FF', margin: [0, 10, 0, 2], headlineLevel: 1 },
        ...(day.summary ? [{ text: day.summary, fontSize: 9, color: '#656F81', margin: [0, 0, 0, 4] }] : []),
        day.entries.length === 0 ? { text: 'Chưa có mục nào trong ngày này.', color: '#656F81' } : {
          layout: 'lightHorizontalLines',
          table: {
            widths: [82, '*'], dontBreakRows: true,
            body: day.entries.map(entry => [
              { text: timeText(entry), color: '#0057FF', margin: [0, 3, 0, 3] },
              { margin: [0, 3, 0, 3], stack: [{ text: entry.name, bold: true }, ...entry.notes.map(note => ({ text: note, fontSize: 9, color: '#656F81' }))] },
            ]),
          },
        },
      ]),
      ...plan.remarks.map((remark, index) => ({ text: remark, fontSize: 8, color: '#656F81', margin: [0, index === 0 ? 16 : 2, 0, 0] })),
    ],
    pageBreakBefore: (node: { headlineLevel?: number }, nodes: { getFollowingNodesOnPage?: () => unknown[] }) =>
      node.headlineLevel === 1 && nodes.getFollowingNodesOnPage?.().length === 0,
  };
}
