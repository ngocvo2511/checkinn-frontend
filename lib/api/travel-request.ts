import type { Page } from '../../types/travel.ts';
import { fetchWithRefresh } from './authed-fetch.ts';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';

export type TravelErrorCode =
  | 'VALIDATION' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'RATE_LIMITED' | 'UNAVAILABLE' | 'NETWORK' | 'TIMEOUT' | 'INVALID_RESPONSE' | 'UNKNOWN';

const MESSAGES: Record<TravelErrorCode, string> = {
  VALIDATION: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.',
  UNAUTHORIZED: 'Vui lòng đăng nhập để tiếp tục.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Nội dung không còn tồn tại hoặc chưa được công bố.',
  CONFLICT: 'Dữ liệu vừa thay đổi hoặc chưa ở trạng thái phù hợp. Hãy tải lại rồi thử lại.',
  RATE_LIMITED: 'Bạn thao tác hơi nhanh. Vui lòng đợi một chút rồi thử lại.',
  UNAVAILABLE: 'Dịch vụ đang tạm gián đoạn. Vui lòng thử lại sau.',
  NETWORK: 'Không thể kết nối. Vui lòng thử lại.',
  TIMEOUT: 'Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.',
  INVALID_RESPONSE: 'Dữ liệu trả về không hợp lệ. Vui lòng thử lại.',
  UNKNOWN: 'Không thể xử lý yêu cầu lúc này.',
};

/** Server codes the UI explains in Vietnamese; any other code falls back to the status message. */
const SERVER_MESSAGES: Record<string, string> = {
  ROUTE_NOT_EDITABLE: 'Chỉ sửa được tuyến ở trạng thái nháp hoặc bị từ chối.',
  ROUTE_NOT_SUBMITTABLE: 'Tuyến này không thể gửi duyệt ở trạng thái hiện tại.',
  ROUTE_NOT_APPROVED: 'Chỉ thêm chuyến cho tuyến đã được duyệt.',
  ROUTE_NOT_PENDING: 'Tuyến này không còn chờ duyệt.',
  ROUTE_INACTIVE: 'Tuyến đang tạm ẩn, hãy bật lại trước khi thêm chuyến.',
  TOUR_INACTIVE: 'Tour đang tạm ẩn, hãy bật lại trước khi thêm lịch khởi hành.',
  TOUR_NOT_EDITABLE: 'Chỉ sửa được tour ở trạng thái nháp hoặc bị từ chối.',
  TOUR_NOT_SUBMITTABLE: 'Tour này không thể gửi duyệt ở trạng thái hiện tại.',
  TOUR_NOT_APPROVED: 'Chỉ thêm lịch khởi hành cho tour đã được duyệt.',
  TOUR_NOT_PENDING: 'Tour này không còn chờ duyệt.',
  OPERATOR_PROFILE_REQUIRED: 'Hãy lưu tên hiển thị của đơn vị trước khi gửi duyệt.',
  VEHICLE_EXISTS: 'Biển số này đã tồn tại.',
  VEHICLE_INACTIVE: 'Xe đang ngừng hoạt động.',
  VEHICLE_BUSY: 'Xe đã có chuyến khác trong khoảng thời gian này.',
  DEPARTURE_EXISTS: 'Tour đã có lịch khởi hành vào ngày này.',
  DEPARTURE_STARTED: 'Chuyến đã khởi hành, không thể hủy.',
  LOCATION_UNAVAILABLE: 'Chưa thể kiểm tra địa điểm lúc này. Vui lòng thử lại sau.',
  PLACES_UNAVAILABLE: 'Chưa thể kiểm tra danh sách điểm tham quan lúc này. Vui lòng thử lại sau.',
};

const STATUS_CODES: Record<number, TravelErrorCode> = {
  400: 'VALIDATION', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 422: 'VALIDATION', 429: 'RATE_LIMITED',
  502: 'UNAVAILABLE', 503: 'UNAVAILABLE', 504: 'TIMEOUT',
};

export class TravelApiError extends Error {
  readonly code: TravelErrorCode;
  readonly status: number;
  readonly field: string | null;
  /** The server's machine code (body.error, or body.code in the agent's envelope), for callers that branch on a specific rule. */
  readonly serverCode: string | null;
  constructor(code: TravelErrorCode, status = 0, message?: string, field: string | null = null, serverCode: string | null = null) {
    super(message ?? MESSAGES[code]);
    this.name = 'TravelApiError';
    this.code = code;
    this.status = status;
    this.field = field;
    this.serverCode = serverCode;
  }
}

async function toError(response: Response, messages: Record<string, string>): Promise<TravelApiError> {
  const code = STATUS_CODES[response.status] ?? (response.status >= 500 ? 'UNAVAILABLE' : 'UNKNOWN');
  try {
    const body: unknown = await response.json();
    if (body && typeof body === 'object') {
      const { error, code: agentCode, fields } = body as { error?: unknown; code?: unknown; fields?: unknown };
      const serverCode = [error, agentCode].find((v): v is string => typeof v === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(v)) ?? null;
      const field = fields && typeof fields === 'object' && !Array.isArray(fields) ? Object.keys(fields)[0] ?? null : null;
      if (serverCode && messages[serverCode]) return new TravelApiError(code, response.status, messages[serverCode], field, serverCode);
      if (field) return new TravelApiError(code, response.status, `Trường "${field}" chưa hợp lệ.`, field, serverCode);
      return new TravelApiError(code, response.status, undefined, null, serverCode);
    }
  } catch { /* An empty or non-JSON error body still maps by status. */ }
  return new TravelApiError(code, response.status);
}

export interface TravelRequest {
  method?: string;
  token?: string | null;
  json?: unknown;
  headers?: Record<string, string>;
}

/** extraMessages adds Vietnamese texts for one API's own server codes. */
export function travelRequest(base: string, extraMessages: Record<string, string> = {}) {
  const root = `${API_BASE_URL}${base}`;
  const messages = { ...SERVER_MESSAGES, ...extraMessages };

  async function send(path: string, { method = 'GET', token, json, headers: extra }: TravelRequest = {}): Promise<Response> {
    const headers: Record<string, string> = { ...extra };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (json !== undefined) headers['Content-Type'] = 'application/json';
    try {
      return await fetchWithRefresh(`${root}${path}`, {
        method, headers, cache: 'no-store',
        body: json !== undefined ? JSON.stringify(json) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
      throw new TravelApiError(timedOut ? 'TIMEOUT' : 'NETWORK');
    }
  }

  async function parse<T>(response: Response, valid: (data: unknown) => boolean): Promise<T> {
    if (!response.ok) throw await toError(response, messages);
    let data: unknown;
    try { data = await response.json(); } catch { throw new TravelApiError('INVALID_RESPONSE', response.status); }
    if (!valid(data)) throw new TravelApiError('INVALID_RESPONSE', response.status);
    return data as T;
  }

  return {
    /** Public reads never send a token: listings are the same for everyone. */
    read: async <T>(path: string, valid: (data: unknown) => boolean) => parse<T>(await send(path), valid),
    call: async <T>(path: string, options: TravelRequest, valid: (data: unknown) => boolean) =>
      parse<T>(await send(path, options), valid),
    /** For 204 responses such as DELETE. */
    callEmpty: async (path: string, options: TravelRequest): Promise<void> => {
      const response = await send(path, options);
      if (!response.ok) throw await toError(response, messages);
    },
  };
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
export const isOptionalText = (value: unknown) => value === null || value === undefined || typeof value === 'string';
export const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;
export const isTextList = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string');

export function isPage<T>(item: (value: unknown) => boolean) {
  return (value: unknown): value is Page<T> => isObject(value) && Array.isArray(value.items) && value.items.every(item)
    && isCount(value.page) && isCount(value.size) && isCount(value.totalItems);
}

export const listOf = (item: (value: unknown) => boolean) => (value: unknown) => Array.isArray(value) && value.every(item);

export function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} ₫`;
}
