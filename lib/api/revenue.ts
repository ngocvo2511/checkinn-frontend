import { getAccessToken } from '../auth/token-store.ts';
import axios from "axios";
import {safeReportError,ReportApiError} from '../reporting/errors.ts';
import {reportMonthKey} from '../reporting/calendar.ts';
import { refreshOnce } from './authed-fetch.ts';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080";

export interface RevenuePoint {
  periodStart: string; // LocalDate as ISO string
  amount: number;
}

export interface RevenueResponse {
  data: RevenuePoint[];
}

export interface SummaryResponse {
  totalRevenue: number;
  averageRevenue: number;
  occupancyRate: number | null;
  cancellationRate: number;
}

export interface OccupancyResponse {
  occupancyRate: number;
  roomNights: number;
  capacityNights: number;
}

export interface HotelRevenueSeries {
  hotelId: string;
  hotelName: string;
  revenue: RevenueResponse;
}

export interface OwnerRevenueResponse {
  totalRevenue: number;
  hotels: HotelRevenueSeries[];
}

export interface RoomTypeRevenue {
  roomTypeName: string;
  totalRevenue: number;
  bookingCount: number;
  averagePrice: number;
}

export interface BookingStatusBreakdown {
  confirmed: number;
  cancelled: number;
  noShow: number;
  total: number;
}

export interface HotelSummaryItem {
  hotelId: string;
  hotelName: string;
  totalRevenue: number;
  averageRevenue: number;
  occupancyRate: number;
  cancellationRate: number;
  adr?: number; // Average Daily Rate
  revPAR?: number; // Revenue per Available Room
  platformCommission?: number; // Commission amount
  netRevenue?: number; // Revenue after commission
  bookingStatusBreakdown?: BookingStatusBreakdown;
  roomTypeRevenue?: RoomTypeRevenue[];
}

export interface OwnerSummaryResponse {
  commissionRate?: number;
  totalRevenue: number;
  totalNetRevenue?: number;
  totalCommission?: number;
  hotels: HotelSummaryItem[];
}

export type GroupBy = "day" | "month" | "year";

// Admin-specific types for system-wide reporting
export interface TopHotelItem {
  hotelId: string;
  hotelName: string;
  city?: string;
  totalRevenue: number;
  bookingCount: number;
  occupancyRate: number;
}

export interface RegionalRevenue {
  region: string;
  totalRevenue: number;
  hotelCount: number;
  averageRevenue: number;
}

export interface GrowthMetrics {
  currentPeriod: number;
  previousPeriod: number;
  growthRate: number | null; // Percentage
  growthAmount: number;
}

export interface CustomerAnalytics {
  newCustomers: number;
  returningCustomers: number;
  totalCustomers: number;
  returningRate: number;
  totalHotelOwners?: number;
}

export interface ReportCoverage {
  complete: boolean;
  unresolvedBookings: number;
  unresolvedHotels: number;
}

export interface AdminSummaryResponse {
  totalRevenue: number;
  totalCommission: number;
  commissionRate?: number;
  totalBookings: number;
  systemCancellationRate: number;
  topHotels: TopHotelItem[];
  regionalBreakdown: RegionalRevenue[];
  monthlyGrowth?: GrowthMetrics;
  yearlyGrowth?: GrowthMetrics;
  customerAnalytics?: CustomerAnalytics;
  coverage?: ReportCoverage | null;
}

export interface AdminRevenueResponse {
  totalRevenue: number;
  data: RevenuePoint[];
  hotelBreakdown?: HotelRevenueSeries[];
  coverage?: ReportCoverage | null;
}

export type OperatorVertical = "BUS" | "TOUR";
export type ReportVertical = OperatorVertical | "HOTEL";
export type OperatorGroupBy = "DAY" | "MONTH" | "YEAR";

export interface OperatorListingRevenue {
  listingId: string;
  title: string;
  revenue: number;
  commission: number;
  netRevenue: number;
  soldUnits: number;
  guestCancellations: number;
  providerCancellations: number;
}

export interface OperatorRevenueResponse {
  vertical: OperatorVertical;
  operatorId: string;
  from: string;
  to: string;
  groupBy: OperatorGroupBy;
  totalRevenue: number;
  totalCommission: number;
  totalNetRevenue: number;
  commissionRate: number;
  soldUnits: number;
  guestCancellations: number;
  providerCancellations: number;
  series: RevenuePoint[];
  listings: OperatorListingRevenue[];
}

export type OperatorSummaryResponse = Omit<OperatorRevenueResponse, "series" | "groupBy">;

export interface VerticalRevenueItem {
  vertical: ReportVertical;
  unavailable: boolean;
  revenue: number | null;
  commission: number | null;
  netRevenue: number | null;
  incomplete?: boolean;
}

export interface VerticalsSummaryResponse {
  from: string;
  to: string;
  commissionRate: number;
  verticals: VerticalRevenueItem[];
}

const api = axios.create({
  timeout: 15000,
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});
api.interceptors.response.use(undefined, async error => {
  const config = error?.config;
  const stale = /^Bearer (.+)$/.exec(String(config?.headers?.get?.('Authorization') ?? ''))?.[1] ?? null;
  if (error?.response?.status !== 401 || !config || config.__retried || !stale) return Promise.reject(error);
  config.__retried = true;
  const renewed = await refreshOnce(stale).catch(() => null);
  return renewed ? api.request(config) : Promise.reject(error);
});

api.interceptors.response.use(response=>{
  if(response.config.url?.endsWith('/revenue')) {
    const validPoints=(value:unknown):boolean=>Array.isArray(value) && value.every(point=>{
      if(typeof point?.periodStart!=='string' || typeof point?.amount!=='number' || !Number.isFinite(point.amount))return false;
      try {reportMonthKey(point.periodStart);return true;}catch{return false;}
    });
    const data=response.data;
    const valid=response.config.url.includes('/operator')
      ? Array.isArray(data?.listings) && typeof data?.totalRevenue==='number' && Number.isFinite(data.totalRevenue) && validPoints(data?.series)
      : response.config.url.includes('/owner/')
      ? typeof data?.totalRevenue==='number' && Number.isFinite(data.totalRevenue) && Array.isArray(data.hotels) && data.hotels.every((hotel:{revenue?:{data?:unknown}})=>validPoints(hotel?.revenue?.data))
      : validPoints(data?.data);
    if(!valid)throw new ReportApiError('INVALID_RESPONSE',502);
  }
  return response;
},error=>Promise.reject(safeReportError(error)));

api.interceptors.request.use(config => {
  if (typeof window !== "undefined") {
    const token = getAccessToken();
    if (token) config.headers.set("Authorization", `Bearer ${token}`);
  }
  return config;
});

export const revenueApi = {
  // Get revenue report for a hotel or all hotels
  getRevenue: async (
    from: string,
    to: string,
    hotelId?: string,
    groupBy?: GroupBy
  ): Promise<RevenueResponse> => {
    const params: Record<string, string> = { from, to };
    if (hotelId) params.hotelId = hotelId;
    if (groupBy) params.groupBy = groupBy;
    const response = await api.get("/api/reports/revenue", { params });
    return response.data;
  },

  // Get summary report for a hotel or all hotels
  getSummary: async (
    from: string,
    to: string,
    hotelId?: string
  ): Promise<SummaryResponse> => {
    const params: Record<string, string> = { from, to };
    if (hotelId) params.hotelId = hotelId;
    const response = await api.get("/api/reports/summary", { params });
    return response.data;
  },

  // Get occupancy report for a hotel
  getOccupancy: async (
    hotelId: string,
    from: string,
    to: string
  ): Promise<OccupancyResponse> => {
    const response = await api.get("/api/reports/occupancy", {
      params: { hotelId, from, to },
    });
    return response.data;
  },

  // Get revenue report for owner (across all their hotels)
  getOwnerRevenue: async (
    ownerId: string,
    from: string,
    to: string,
    groupBy?: GroupBy
  ): Promise<OwnerRevenueResponse> => {
    const params: Record<string, string> = { ownerId, from, to };
    if (groupBy) params.groupBy = groupBy;
    const response = await api.get("/api/reports/owner/revenue", { params });
    return response.data;
  },

  // Get summary report for owner (across all their hotels)
  getOwnerSummary: async (
    ownerId: string,
    from: string,
    to: string
  ): Promise<OwnerSummaryResponse> => {
    const response = await api.get("/api/reports/owner/summary", {
      params: { ownerId, from, to },
    });
    return response.data;
  },

  // Admin APIs - System-wide reporting
  getAdminSummary: async (
    from: string,
    to: string
  ): Promise<AdminSummaryResponse> => {
    const response = await api.get("/api/reports/admin/summary", {
      params: { from, to },
    });
    return response.data;
  },

  getAdminRevenue: async (
    from: string,
    to: string,
    groupBy?: GroupBy
  ): Promise<AdminRevenueResponse> => {
    const params: Record<string, string> = { from, to };
    if (groupBy) params.groupBy = groupBy;
    const response = await api.get("/api/reports/admin/revenue", { params });
    return response.data;
  },

  getTopHotels: async (
    from: string,
    to: string,
    limit?: number
  ): Promise<TopHotelItem[]> => {
    const params: Record<string, string | number> = { from, to };
    if (limit) params.limit = limit;
    const response = await api.get("/api/reports/admin/top-hotels", { params });
    return response.data;
  },

  getOperatorRevenue: async (
    from: string,
    to: string,
    groupBy: OperatorGroupBy
  ): Promise<OperatorRevenueResponse> => {
    const response = await api.get("/api/reports/operator/revenue", { params: { from, to, groupBy } });
    return response.data;
  },

  getOperatorSummary: async (from: string, to: string): Promise<OperatorSummaryResponse> => {
    const response = await api.get("/api/reports/operator/summary", { params: { from, to } });
    return response.data;
  },

  getAdminOperatorRevenue: async (
    operatorId: string,
    vertical: OperatorVertical,
    from: string,
    to: string,
    groupBy: OperatorGroupBy
  ): Promise<OperatorRevenueResponse> => {
    const response = await api.get(`/api/reports/admin/operators/${encodeURIComponent(operatorId)}/revenue`, {
      params: { vertical, from, to, groupBy },
    });
    return response.data;
  },

  getAdminVerticals: async (from: string, to: string): Promise<VerticalsSummaryResponse> => {
    const response = await api.get("/api/reports/admin/verticals", { params: { from, to } });
    return response.data;
  },
};
