const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Date-only strings are parsed as UTC midnight so nights never shift with the browser's time zone. */
export function parseDateOnly(value: string | null | undefined): number | null {
  const match = DATE_ONLY.exec(value ?? '');
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? time : null;
}

/** Whole nights between two date-only strings, or 0 when either is missing/invalid or checkout is not after checkin. */
export function stayNights(checkIn: string | null | undefined, checkOut: string | null | undefined): number {
  const start = parseDateOnly(checkIn);
  const end = parseDateOnly(checkOut);
  if (start === null || end === null) return 0;
  const nights = Math.round((end - start) / 86_400_000);
  return nights >= 1 ? nights : 0;
}

const wholeNumber = (value: string | null | undefined, min: number): number | null => {
  if (value === null || value === undefined || !/^\d{1,4}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= min ? parsed : null;
};

export interface StayParams { checkIn: string | null; checkOut: string | null; quantity: string | null; adults: string | null; children: string | null }

export type StayProblem = 'DATES' | 'QUANTITY' | 'PARTY';

/** Returns the first reason the URL cannot describe a bookable stay, or null. */
export function stayProblem(params: StayParams): StayProblem | null {
  if (stayNights(params.checkIn, params.checkOut) < 1) return 'DATES';
  if (wholeNumber(params.quantity, 1) === null) return 'QUANTITY';
  if (wholeNumber(params.adults, 1) === null || wholeNumber(params.children, 0) === null) return 'PARTY';
  return null;
}

export const STAY_PROBLEM_MESSAGES: Record<StayProblem, string> = {
  DATES: 'Vui lòng chọn ngày nhận phòng và trả phòng hợp lệ (ít nhất 1 đêm) trước khi đặt phòng.',
  QUANTITY: 'Số phòng không hợp lệ. Vui lòng chọn lại phòng.',
  PARTY: 'Số lượng khách không hợp lệ. Vui lòng chọn lại phòng.',
};

export interface RoomStayCheck { ok: boolean; message?: string; maxQuantity: number }

/** Combines dated availability with the room's party capacity; capacity is per room, so it scales with the quantity; children may use adult beds. */
export function roomStayCheck(input: {
  nights: number; freeRooms: number | null; quantity: number; adults: number; children: number;
  capacity: { adults: number; children: number } | null;
}): RoomStayCheck {
  const { nights, freeRooms, quantity, adults, children, capacity } = input;
  if (nights < 1) return { ok: false, message: 'Chọn ngày nhận và trả phòng để xem phòng trống.', maxQuantity: 0 };
  if (freeRooms === null) return { ok: false, maxQuantity: 0 };
  if (freeRooms < 1) return { ok: false, message: 'Hết phòng', maxQuantity: 0 };
  if (!capacity) return { ok: false, message: 'Chưa xác minh sức chứa', maxQuantity: freeRooms };
  if (quantity > freeRooms) return { ok: false, message: `Chỉ còn ${freeRooms} phòng trống`, maxQuantity: freeRooms };
  if (adults > capacity.adults * quantity || adults + children > (capacity.adults + capacity.children) * quantity) {
    return { ok: false, message: 'Số khách vượt quá sức chứa của phòng đã chọn', maxQuantity: freeRooms };
  }
  return { ok: true, maxQuantity: freeRooms };
}
