import { ApiRequestError } from '../api/request-error.ts';

export interface BookingAttempt { input: string; key: string }

/** One mounted form attempt: retain the key on a retry, rotate when input changes. */
export function bookingAttempt(previous: BookingAttempt | null, payload: unknown): BookingAttempt {
  const input = JSON.stringify(payload);
  return previous?.input === input ? previous : { input, key: crypto.randomUUID() };
}

export const INVENTORY_BUSY_MESSAGE = 'Loại phòng này đang có nhiều khách đặt cùng lúc. Vui lòng thử lại sau giây lát.';
export const DEPENDENCY_UNAVAILABLE_MESSAGE = 'Hệ thống đặt phòng đang tạm thời gián đoạn. Thông tin bạn nhập vẫn được giữ, vui lòng thử lại sau ít phút.';
const MAX_BUSY_WAIT_SECONDS = 3;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function codeOf(error: unknown): string | undefined {
  return error instanceof ApiRequestError ? error.code : undefined;
}

function explained(error: unknown): unknown {
  if (!(error instanceof ApiRequestError)) return error;
  const message = error.code === 'INVENTORY_BUSY' ? INVENTORY_BUSY_MESSAGE
    : error.code === 'DEPENDENCY_UNAVAILABLE' ? DEPENDENCY_UNAVAILABLE_MESSAGE : undefined;
  return message ? new ApiRequestError(error.status, error.code, message, error.requestId, error.fieldErrors, error.retryAfterSeconds) : error;
}

/**
 * A busy room type created nothing on the server, so one automatic retry with the same idempotency key is safe.
 * The caller passes a closure that always sends the same key.
 */
export async function createWithBusyRetry<T>(create: () => Promise<T>, wait: (ms: number) => Promise<void> = sleep): Promise<T> {
  try {
    return await create();
  } catch (error) {
    if (codeOf(error) !== 'INVENTORY_BUSY') throw explained(error);
    const seconds = (error as ApiRequestError).retryAfterSeconds ?? 1;
    await wait(Math.min(MAX_BUSY_WAIT_SECONDS, Math.max(1, seconds)) * 1000);
    try {
      return await create();
    } catch (second) {
      throw explained(second);
    }
  }
}

export const KEY_RETIRED_MESSAGE = 'Giữ chỗ trước đó đã hết hiệu lực nên chưa thể tạo đơn. Vui lòng kiểm tra lại phòng trống và thử lại.';

/**
 * A retired key means its earlier hold was released, so a brand-new key is the only way to book.
 * The caller supplies the attempt reset and a sender that reads the current key; a second retirement is surfaced.
 */
export async function createWithRetiredKeyRetry<T>(send: () => Promise<T>, resetAttempt: () => void): Promise<T> {
  try {
    return await send();
  } catch (error) {
    if (codeOf(error) !== 'IDEMPOTENCY_KEY_RETIRED') throw error;
    resetAttempt();
    try {
      return await send();
    } catch (second) {
      if (codeOf(second) === 'IDEMPOTENCY_KEY_RETIRED') {
        resetAttempt();
        const e = second as ApiRequestError;
        throw new ApiRequestError(e.status, e.code, KEY_RETIRED_MESSAGE, e.requestId, e.fieldErrors);
      }
      throw second;
    }
  }
}
