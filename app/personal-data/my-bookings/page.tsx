'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import ReviewForm from '@/components/ReviewForm';
import ReviewSection from '@/components/ReviewSection';
import { bookingApi, type BookingResponse } from '@/lib/api/booking';
import { loginHref } from '@/lib/community/login';
import { errorMessage } from '@/lib/error-message';
import { formatStayDate } from '@/lib/search/stay-dates';
import { getAccessToken } from '@/lib/auth/token-store';
import { readAuth } from '@/lib/auth/session';

const COMPLETED_STATUSES = ['COMPLETED', 'CHECKED_OUT'];

export default function MyBookingsPage() {
  const router = useRouter();
  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedBookingForReview, setSelectedBookingForReview] = useState<string | null>(null);
  const [userToken, setUserToken] = useState<string>('');
  const [userId, setUserId] = useState<string>('');

  const fetchMyBookings = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      setBookings(await bookingApi.getUserBookings(id));
    } catch (error) {
      setLoadError(errorMessage(error) || 'Không tải được đơn đặt phòng');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    const storedUserId = readAuth(localStorage)?.userId;

    if (!token || !storedUserId) {
      router.push(loginHref('/personal-data/my-bookings'));
      return;
    }

    setUserToken(token);
    setUserId(String(storedUserId));
    fetchMyBookings(String(storedUserId));
  }, [router, fetchMyBookings]);

  const completedBookings = bookings.filter(b => COMPLETED_STATUSES.includes(b.status));

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="spinner mb-4"></div>
          <p className="text-gray-600">Đang tải đơn đặt phòng...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-6xl mx-auto px-4">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Đơn đặt phòng của tôi</h1>

        {loadError ? (
          <div role="alert" className="bg-white rounded-lg shadow p-8 text-center">
            <p className="text-red-600 mb-4">{loadError}</p>
            <button
              onClick={() => fetchMyBookings(userId)}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition"
            >
              Thử lại
            </button>
          </div>
        ) : completedBookings.length === 0 ? (
          <div className="bg-white rounded-lg shadow p-8 text-center">
            <p className="text-gray-600 mb-4">Bạn chưa có đơn đặt phòng nào đã hoàn thành</p>
            <button
              onClick={() => router.push('/search')}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition"
            >
              Tìm kiếm khách sạn
            </button>
          </div>
        ) : (
          <div className="grid gap-6">
            {completedBookings.map((booking) => (
              <div
                key={booking.id}
                className="bg-white rounded-lg shadow overflow-hidden hover:shadow-lg transition"
              >
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-6">
                  {/* Hotel Image */}
                  <div className="md:col-span-1">
                    <img
                      src="/placeholder-hotel.jpg"
                      alt={booking.hotelName}
                      className="w-full h-40 object-cover rounded-lg"
                    />
                  </div>

                  {/* Booking Details */}
                  <div className="md:col-span-2">
                    <h3 className="text-xl font-semibold text-gray-900 mb-3">
                      {booking.hotelName}
                    </h3>
                    <div className="space-y-2 text-sm text-gray-600">
                      <p>
                        <span className="font-medium">Check-in:</span> {formatStayDate(booking.checkInDate)}
                      </p>
                      <p>
                        <span className="font-medium">Check-out:</span> {formatStayDate(booking.checkOutDate)}
                      </p>
                      <p>
                        <span className="font-medium">Tổng tiền:</span> {(booking.totalAmount ?? 0).toLocaleString('vi-VN')} ₫
                      </p>
                      <p>
                        <span className="font-medium">Trạng thái:</span>{' '}
                        <span className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-xs font-medium">
                          Đã hoàn thành
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="md:col-span-1 flex flex-col justify-center gap-2">
                    <button
                      onClick={() => setSelectedBookingForReview(booking.id)}
                      className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition text-sm font-medium"
                    >
                      Viết đánh giá
                    </button>
                    <button
                      onClick={() => router.push(`/hotel/${booking.hotelId}`)}
                      className="bg-gray-200 text-gray-800 px-4 py-2 rounded-lg hover:bg-gray-300 transition text-sm font-medium"
                    >
                      Xem khách sạn
                    </button>
                  </div>
                </div>

                {/* Review Form Modal/Section */}
                {selectedBookingForReview === booking.id && (
                  <div className="border-t border-gray-200 bg-gray-50 p-6">
                    <div className="flex justify-between items-center mb-4">
                      <h4 className="text-lg font-semibold text-gray-900">Viết đánh giá</h4>
                      <button
                        onClick={() => setSelectedBookingForReview(null)}
                        className="text-gray-500 hover:text-gray-700 text-2xl"
                      >
                        ×
                      </button>
                    </div>
                    <ReviewForm
                      hotelId={booking.hotelId}
                      bookingId={booking.id}
                      userToken={userToken}
                      onSuccess={() => {
                        setSelectedBookingForReview(null);
                        // Có thể refresh danh sách hoặc navigate
                      }}
                      onCancel={() => setSelectedBookingForReview(null)}
                    />
                  </div>
                )}

                {/* Reviews Section */}
                <div className="border-t border-gray-200 bg-gray-50 p-6">
                  <h4 className="text-lg font-semibold text-gray-900 mb-4">Đánh giá cho khách sạn này</h4>
                  <ReviewSection
                    hotelId={booking.hotelId}
                    userToken={userToken}
                    userId={userId}
                    userRole="CUSTOMER"
                    ownerId=""
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
