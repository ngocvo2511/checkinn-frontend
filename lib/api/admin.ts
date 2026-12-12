import { bookingFetch, responseError } from './request-error.ts';
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';

export interface AdminDashboardStats {
  totalApprovedHotels: number;
  pendingHotels: number;
  totalUsers: number;
  totalBookings: number;
  todayBookings: number;
}

export const adminApi = {
  getDashboardStats: async (token: string): Promise<AdminDashboardStats> => {
    const [pendingResponse, hotelsResponse, usersResponse, todayBookingsResponse] = await Promise.all([
      bookingFetch(`${API_BASE_URL}/hotels/pending`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }),
      bookingFetch(`${API_BASE_URL}/hotels`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }),
      bookingFetch(`${API_BASE_URL}/api/user/count`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }),
      bookingFetch(`${API_BASE_URL}/api/bookings/count/today`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
      }),
    ]);

    const failedResponse = [pendingResponse, hotelsResponse, usersResponse, todayBookingsResponse]
      .find(response => !response.ok);
    if (failedResponse) throw await responseError(failedResponse);

    const [pendingHotels, allHotels, totalUsers, todayBookings] = await Promise.all([
      pendingResponse.json(),
      hotelsResponse.json(),
      usersResponse.json(),
      todayBookingsResponse.json(),
    ]);
    const pendingCount = Array.isArray(pendingHotels) ? pendingHotels.length : 0;
    const approvedCount = Array.isArray(allHotels)
      ? allHotels.filter((h) => h.approvedStatus === 'APPROVED').length
      : 0;

    return {
      totalApprovedHotels: approvedCount,
      pendingHotels: pendingCount,
      totalUsers,
      totalBookings: 0,
      todayBookings,
    };
  },
};
