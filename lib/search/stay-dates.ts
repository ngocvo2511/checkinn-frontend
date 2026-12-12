/** Stay dates are civil calendar days, not UTC instants. Unknown input stays null. */
export function parseStayDate(value?: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year,month,day]=value.split('-').map(Number);
  const date=new Date(0);
  date.setFullYear(year,month-1,day);date.setHours(0,0,0,0);
  return date.getFullYear()===year && date.getMonth()===month-1 && date.getDate()===day ? date : null;
}
/** Count nights by calendar dates even across 23/25-hour daylight-saving days. */
export function stayNights(checkIn: Date, checkOut: Date): number | null {
  if (!Number.isFinite(checkIn.getTime()) || !Number.isFinite(checkOut.getTime())) return null;
  const day=(date:Date)=>{const utc=new Date(0);utc.setUTCFullYear(date.getFullYear(),date.getMonth(),date.getDate());return utc.getTime();};
  return (day(checkOut)-day(checkIn))/86400000;
}

const DISPLAY_ZONE = 'Asia/Ho_Chi_Minh';

/** Formats a date-only value from its parts, so no timezone can shift the day; full timestamps are shown as the calendar day in the hotel's zone. */
export function formatStayDate(value?: string | null, fallback = '--'): string {
  if (!value) return fallback;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return parseStayDate(value) ? `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}` : fallback;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return fallback;
  return new Intl.DateTimeFormat('vi-VN', { timeZone: DISPLAY_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(instant);
}
