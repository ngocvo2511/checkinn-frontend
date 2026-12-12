"use client";

import { errorMessage } from '@/lib/error-message';

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { bookingAttempt, createWithBusyRetry, createWithRetiredKeyRetry, type BookingAttempt } from "@/lib/booking/creation-command";
import { bookableNights, stayProblem, STAY_PROBLEM_MESSAGES } from "@/lib/booking/stay-validation";
import { Ban, CheckCircle2, Info, MinusCircle } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { bookingApi, loyaltyApi, type CreateBookingPayload, type CancellationPolicyDetails } from "@/lib/api/booking";
import { type AuthResponse } from "@/lib/api/auth";
import { useAuth } from "@/hooks/useAuth";
import { CustomerOnlyRoute } from "@/components/CustomerOnlyRoute";
import { usePointsQuote } from "@/hooks/usePointsQuote";

const formatPrice = (value?: number) => {
  if (value === undefined || value === null) return "Liên hệ";
  return `${value.toLocaleString("vi-VN")} VND`;
};

export default function BookingPage() {
  const creationAttempt = useRef<BookingAttempt | null>(null);
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user: authUser, isLoading: authLoading } = useAuth();
  const authUserId = authUser?.userId;

  const hotelId = searchParams.get("hotelId") || "";
  const hotelName = searchParams.get("hotelName") || "";
  const roomId = searchParams.get("roomId") || "";
  const roomName = searchParams.get("roomName") || "";
  const roomPrice = searchParams.get("roomPrice") || "0";
  const checkIn = searchParams.get("checkIn") || "";
  const checkOut = searchParams.get("checkOut") || "";
  const adults = searchParams.get("adults") || "1";
  const children = searchParams.get("children") || "0";
  const quantity = Number(searchParams.get("quantity") || "1");
  const problem = stayProblem({ checkIn, checkOut, quantity: searchParams.get("quantity") || "1", adults, children });
  const hotelBackHref = `/hotel/${encodeURIComponent(hotelId)}?${new URLSearchParams({
    ...(checkIn ? { checkIn } : {}), ...(checkOut ? { checkOut } : {}), adults, children, rooms: String(quantity || 1), pickDates: "1",
  }).toString()}`;

  const [guestName, setGuestName] = useState("");
  const [guestInfoName, setGuestInfoName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [specialRequests, setSpecialRequests] = useState("");
  const [bookForSelf, setBookForSelf] = useState(true);
  const [isEditingGuestName, setIsEditingGuestName] = useState(false);
  const [hasManuallyEditedGuestName, setHasManuallyEditedGuestName] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthResponse | null>(null);
  const [loyaltyPoints, setLoyaltyPoints] = useState<{
    totalPoints: number;
    usedPoints: number;
    availablePoints: number;
    reservedPoints?: number;
  } | null>(null);
  const [loadingPoints, setLoadingPoints] = useState(false);
  const [pointsToUse, setPointsToUse] = useState(0);
  const [cancellationPolicy, setCancellationPolicy] = useState<CancellationPolicyDetails | null>(null);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [policyError, setPolicyError] = useState(false);

  useEffect(() => {
    let active = true;
    bookingApi.getCancellationPolicy().then((policy) => {
      if (active) setCancellationPolicy(policy);
    }).catch(() => { if (active) setPolicyError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    // Wait for auth to finish loading
    if (authLoading) return;

    // Check if user is authenticated
    if (!authUserId) {
      router.push("/");
      return;
    }

    const stored = localStorage.getItem("user");
    if (!stored) return;
    try {
      const userData = JSON.parse(stored);
      setUser(userData);
      // Load user's loyalty points
      setLoadingPoints(true);
      loyaltyApi
        .getUserPoints(userData.userId)
        .then((res) => {
          setLoyaltyPoints(res);
        })
        .catch((err) => {
          console.error("Failed to load loyalty points", err);
          setLoyaltyPoints(null);
        })
        .finally(() => setLoadingPoints(false));
    } catch (err) {
      console.error("Failed to parse user", err);
    }
  }, [authUserId, authLoading, router]);

  // Validation states
  const [errors, setErrors] = useState({
    guestName: "",
    guestEmail: "",
    guestPhone: "",
  });

  const basePrice = Number(roomPrice);
  const taxAndFees = 0;
  const subtotalPerRoom = basePrice;
  const nights = useMemo(() => bookableNights(checkIn, checkOut), [checkIn, checkOut]);
  const totalPrice = subtotalPerRoom * quantity * nights;
  
  const pointsQuote = usePointsQuote(String(authUser?.userId || user?.userId || ''), totalPrice, problem ? 0 : pointsToUse);
  const quotedPoints = pointsQuote.quote?.pointsToUse ?? 0;
  const pointsDiscount = pointsQuote.quote?.discountAmount ?? 0;
  const pointsBlocked = pointsToUse > 0 && pointsQuote.status !== 'ready';

  // Request up to the balance; the server determines the rate and whole-point cap.
  const maxPointsUsable = useMemo(() => {
    if (!loyaltyPoints) return 0;
    return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.trunc(loyaltyPoints.availablePoints)));
  }, [loyaltyPoints]);

  // Validation functions
  const validateName = (value: string) => {
    if (!value.trim()) {
      return "Họ tên là phần bắt buộc";
    }
    if (value.trim().length < 2) {
      return "Họ tên tối thiểu là 2";
    }
    const nameRegex = /^[a-zA-Z\s]+$/;
    if (!nameRegex.test(value.trim())) {
      return "Rất tiếc, vui lòng chỉ nhập chữ (a-z)";
    }
    return "";
  };

  const validateEmail = (value: string) => {
    if (!value.trim()) {
      return "Email là phần bắt buộc";
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(value.trim())) {
      return "Email không hợp lệ";
    }
    return "";
  };

  const validatePhone = (value: string) => {
    if (!value.trim()) {
      return "Điện thoại là phần bắt buộc";
    }
    const phoneDigits = value.replace(/\D/g, "");
    if (phoneDigits.length !== 9) {
      return "Điện thoại phải là 9 ký tự số";
    }
    return "";
  };

  const handlePhoneChange = (value: string) => {
    let cleaned = value.replace(/\D/g, "");
    // Auto remove leading 0 if 10 digits
    if (cleaned.length === 10 && cleaned.startsWith("0")) {
      cleaned = cleaned.substring(1);
    }
    // Only allow up to 9 digits
    cleaned = cleaned.substring(0, 9);
    setGuestPhone(cleaned);
  };

  const handleContactBlur = () => {
    const newErrors = {
      guestName: validateName(guestName),
      guestEmail: validateEmail(guestEmail),
      guestPhone: validatePhone(guestPhone),
    };
    setErrors(newErrors);
  };

  // Sync guest info name from contact name only if booking for self
  const handleContactNameChange = (value: string) => {
    setGuestName(value);
    if (bookForSelf && !hasManuallyEditedGuestName) {
      setGuestInfoName(value);
    }
  };

  const runValidation = () => {
    const newErrors = {
      guestName: validateName(guestName),
      guestEmail: validateEmail(guestEmail),
      guestPhone: validatePhone(guestPhone),
    };
    setErrors(newErrors);
    return !newErrors.guestName && !newErrors.guestEmail && !newErrors.guestPhone;
  };

  const handleProceed = async () => {
    if (problem) return;
    if (pointsBlocked) {
      setSubmitError("Vui lòng chờ báo giá điểm hoặc xóa lựa chọn điểm trước khi tiếp tục.");
      return;
    }
    if (!cancellationPolicy || !policyAccepted) {
      setSubmitError("Vui lòng đọc và đồng ý chính sách hủy/hoàn tiền trước khi đặt phòng.");
      return;
    }
    const isValid = runValidation();
    if (!isValid) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload: CreateBookingPayload = {
        userId: user ? String(user.userId) : undefined,
        hotelId,
        hotelName,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        adults: Number(adults),
        children: Number(children),
        contactName: guestName,
        contactEmail: guestEmail,
        contactPhone: guestPhone,
        specialRequests,
        pointsToUse: quotedPoints > 0 ? quotedPoints : undefined,
        acceptedCancellationPolicyVersion: cancellationPolicy.version,
        items: [
          {
            roomTypeId: roomId,
            roomTypeName: roomName,
            ratePlanId: roomId,
            checkInDate: checkIn,
            checkOutDate: checkOut,
            quantity,
            unitPrice: Number(roomPrice),
            nights,
            guestName: guestInfoName || guestName,
            cancellationPolicy: "",
          },
        ],
      };

      const booking = await createWithRetiredKeyRetry(() => {
        creationAttempt.current = bookingAttempt(creationAttempt.current, payload);
        const key = creationAttempt.current.key;
        return createWithBusyRetry(() => bookingApi.createBooking({ ...payload, idempotencyKey: key }));
      }, () => { creationAttempt.current = null; });
      const params = new URLSearchParams({ bookingId: booking.id });
      router.push(`/booking/payment?${params.toString()}`);
    } catch (error: unknown) {
      setSubmitError(errorMessage(error) || "Không thể tạo đơn đặt phòng");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerOnlyRoute>
      <div className="bg-white text-[#111827]">
      <Header />

      <main className="bg-[#F8FAFC] pb-12">
        <div className="mx-auto max-w-screen-xl px-4 md:px-8 lg:px-12 pt-8">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold text-[#0F172A]">{hotelName}</h1>
            <p className="text-sm text-[#6B7280] mt-1">Hoàn tất đặt phòng của bạn</p>
          </div>

          {problem && (
            <div role="alert" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <p>{STAY_PROBLEM_MESSAGES[problem]}</p>
              <Link href={hotelBackHref} className="mt-2 inline-block font-semibold text-[#2563EB] underline">Quay lại trang khách sạn để chọn ngày</Link>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
            {/* Left: Booking Form */}
            <div className="space-y-6">
              {/* Contact Info */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <div className="flex items-center gap-2 mb-2">
                  <img 
                    src="https://ik.imagekit.io/tvlk/image/imageResource/2025/08/25/1756120137256-7e278d41d58093513143de6637fbf073.png?tr=dpr-2,h-24,q-75,w-24" 
                    alt="Contact" 
                    className="w-6 h-6"
                  />
                  <h2 className="text-xl font-semibold text-[#0F172A]">Liên hệ đặt chỗ</h2>
                </div>
                <p className="text-sm font-semibold text-[#6B7280] mb-4">
                  Thêm liên hệ để nhận xác nhận đặt chỗ.
                </p>

                <form className="space-y-4 rounded-xl p-6" style={{ backgroundColor: "rgb(245, 251, 255)" }}>
                  <div>
                    <label className="block text-sm font-semibold text-[#686776] mb-2">
                      Họ tên<span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={guestName}
                      onChange={(e) => handleContactNameChange(e.target.value)}
                      onBlur={() => {
                        const error = validateName(guestName);
                        setErrors(prev => ({ ...prev, guestName: error }));
                      }}
                      className={`w-full rounded-lg border bg-white px-4 py-2 text-sm focus:outline-none ${
                        errors.guestName
                          ? "border-red-500 focus:border-red-500"
                          : "border-[#E5E7EB] focus:border-[#2563EB]"
                      }`}
                    />
                    {errors.guestName && (
                      <p className="text-xs text-red-600 mt-1">{errors.guestName}</p>
                    )}
                    {!errors.guestName && (
                      <p className="text-sm font-semibold text-[#686776] mt-1">như trên CMND (không dấu)</p>
                    )}
                  </div>

                  <div className="grid gap-4 md:grid-cols-2 mt-7">
                    <div>
                      <label className="block text-sm font-semibold text-[#686776] mb-2">
                        Điện thoại di động<span className="text-red-600">*</span>
                      </label>
                      <div className="flex gap-2">
                        <select className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm focus:border-[#2563EB] focus:outline-none">
                          <option>+84</option>
                        </select>
                        <input
                          type="tel"
                          value={guestPhone}
                          onChange={(e) => handlePhoneChange(e.target.value)}
                          onBlur={() => {
                            const error = validatePhone(guestPhone);
                            setErrors(prev => ({ ...prev, guestPhone: error }));
                          }}
                          className={`flex-1 rounded-lg border bg-white px-4 py-2 text-sm focus:outline-none ${
                            errors.guestPhone
                              ? "border-red-500 focus:border-red-500"
                              : "border-[#E5E7EB] focus:border-[#2563EB]"
                          }`}
                        />
                      </div>
                      {errors.guestPhone && (
                        <p className="text-xs text-red-600 mt-1">{errors.guestPhone}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-[#686776] mb-2">
                        Email<span className="text-red-600">*</span>
                      </label>
                      <input
                        type="email"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        onBlur={() => {
                          const error = validateEmail(guestEmail);
                          setErrors(prev => ({ ...prev, guestEmail: error }));
                        }}
                        className={`w-full rounded-lg border bg-white px-4 py-2 text-sm focus:outline-none ${
                          errors.guestEmail
                            ? "border-red-500 focus:border-red-500"
                            : "border-[#E5E7EB] focus:border-[#2563EB]"
                        }`}
                      />
                      {errors.guestEmail && (
                        <p className="text-xs text-red-600 mt-1">{errors.guestEmail}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="checkbox"
                      id="bookForSelf"
                      checked={bookForSelf}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setBookForSelf(checked);
                        if (checked) {
                          // When checked, sync guest info name with contact name
                          if (!hasManuallyEditedGuestName) {
                            setGuestInfoName(guestName);
                          }
                        } else {
                          // When unchecked, clear guest info name
                          setGuestInfoName("");
                        }
                      }}
                      className="h-4 w-4 rounded border-[#E5E7EB] text-[#2563EB] focus:ring-[#2563EB]"
                    />
                    <label htmlFor="bookForSelf" className="text-sm text-[#4B5563]">
                      Tôi đặt chỗ cho chính mình
                    </label>
                  </div>
                </form>
              </div>

              {/* Guest Info */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <div className="flex items-center gap-2 mb-4">
                  <img 
                    src="https://ik.imagekit.io/tvlk/image/imageResource/2025/09/09/1757413856768-82169bde1d1bf00d0f25d5a4c690f038.png?tr=dpr-2,h-24,q-75,w-24" 
                    alt="Guest" 
                    className="w-6 h-6"
                  />
                  <h2 className="text-lg font-semibold text-[#0F172A]">Thông tin Khách hàng</h2>
                </div>
                <p className="text-sm text-[#6B7280] mb-4">
                  Vui lòng điền đầy đủ các thông tin để nhận xác nhận đơn hàng
                </p>
                {submitError && (
                  <p className="text-sm text-red-600 mb-2">{submitError}</p>
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold text-[#0F172A] mb-2">
                      Họ tên
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={guestInfoName}
                        onChange={(e) => {
                          setGuestInfoName(e.target.value);
                          if (isEditingGuestName) {
                            setHasManuallyEditedGuestName(true);
                          }
                        }}
                        readOnly={!isEditingGuestName}
                        className={`flex-1 rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm ${
                          isEditingGuestName ? "bg-white focus:border-[#2563EB] focus:outline-none" : "bg-[#F9FAFB]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setIsEditingGuestName(!isEditingGuestName)}
                        className="rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm text-[#2563EB] font-semibold hover:bg-[#F0F9FF] transition"
                      >
                        {isEditingGuestName ? "Lưu" : "Chỉnh sửa"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Loyalty Points Section */}
              {user && (
                <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 text-[#F59E0B]">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <h2 className="text-lg font-semibold text-[#0F172A]">Điểm Loyalty</h2>
                  </div>
                  
                  {loadingPoints ? (
                    <p className="text-sm text-[#6B7280]">Đang tải điểm...</p>
                  ) : (
                    <>
                      {loyaltyPoints ? (
                        <>
                          <div className="bg-[#FFFBEB] rounded-lg p-4 mb-4">
                            <div className="grid grid-cols-3 gap-4">
                              <div>
                                <p className="text-xs text-[#6B7280] mb-1">Tổng điểm tích luỹ</p>
                                <p className="text-xl font-bold text-[#F59E0B]">{loyaltyPoints.totalPoints.toLocaleString()}</p>
                              </div>
                              <div>
                                <p className="text-xs text-[#6B7280] mb-1">Đã sử dụng</p>
                                <p className="text-xl font-bold text-[#EF4444]">{loyaltyPoints.usedPoints.toLocaleString()}</p>
                              </div>
                              <div>
                                <p className="text-xs text-[#6B7280] mb-1">Có thể sử dụng</p>
                                <p className="text-xl font-bold text-[#10B981]">{loyaltyPoints.availablePoints.toLocaleString()}</p>
                              </div>
                            </div>
                          </div>

                          {(loyaltyPoints.reservedPoints ?? 0) > 0 && <p className="mb-3 text-sm text-[#6B7280]">
                            Đang giữ cho đặt phòng khác: {loyaltyPoints.reservedPoints?.toLocaleString()} điểm
                          </p>}
                          {loyaltyPoints.availablePoints > 0 && (
                            <div className="space-y-4">
                              <div>
                                <label className="block text-sm font-semibold text-[#0F172A] mb-2">
                                  Số điểm muốn sử dụng (khả dụng {maxPointsUsable.toLocaleString()})
                                </label>
                                <p className="text-xs text-[#6B7280] mb-2">
                                  Giới hạn: 50% tổng tiền hoặc {loyaltyPoints.availablePoints.toLocaleString()} điểm có sẵn
                                </p>
                                <div className="flex items-center gap-3">
                                  <input
                                    type="number"
                                    min="0"
                                    max={maxPointsUsable}
                                    value={pointsToUse}
                                    onChange={(e) => {
                                      const requested = Number(e.target.value);
                                      const val = Number.isFinite(requested) ? Math.min(Math.max(0, Math.trunc(requested)), maxPointsUsable) : 0;
                                      setPointsToUse(val);
                                    }}
                                    className="flex-1 rounded-lg border border-[#E5E7EB] px-4 py-2 text-sm focus:border-[#2563EB] focus:outline-none"
                                    placeholder="0"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setPointsToUse(maxPointsUsable)}
                                    className="rounded-lg bg-[#F0F9FF] text-[#2563EB] px-4 py-2 text-sm font-semibold hover:bg-[#E0F2FE] transition"
                                  >
                                    Dùng tối đa
                                  </button>
                                </div>
                                {pointsToUse > 0 && (
                                  <p className="text-sm text-[#10B981] mt-2">
                                    {pointsQuote.status === 'ready'
                                      ? `Báo giá: ${quotedPoints.toLocaleString()} điểm, giảm ${pointsDiscount.toLocaleString()} VND (1 điểm = ${pointsQuote.quote?.redemptionRate.toLocaleString()} VND)`
                                      : pointsQuote.status === 'loading' ? 'Đang kiểm tra giảm giá điểm…' : pointsQuote.error}
                                  </p>
                                )}
                                {pointsQuote.status === 'error' && <button type="button" onClick={pointsQuote.retry}
                                  className="mt-2 text-sm text-[#2563EB] underline">Thử lại báo giá điểm</button>}
                                {pointsToUse > 0 && <button type="button" onClick={() => setPointsToUse(0)}
                                  className="ml-3 mt-2 text-sm text-[#6B7280] underline">Không dùng điểm</button>}
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-sm text-[#6B7280]">Không thể tải thông tin điểm. Vui lòng thử lại.</p>
                      )}
                    </>
                  )}          
                </div>
              )}

              

              {/* Policies */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <div className="flex items-center gap-2 mb-4">
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                    <path d="M15 12h-5"/>
                    <path d="M15 8h-5"/>
                    <path d="M19 17V5a2 2 0 0 0-2-2H4"/>
                    <path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>
                  </svg>
                  <h2 className="text-lg font-semibold text-[#0F172A]">Chính sách Chỗ ở</h2>
                </div>

                <div className="space-y-4">
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F0F9FF] p-4">
                    <div className="flex items-start gap-2 mb-2">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-5 h-5 flex-shrink-0 mt-0.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
                      </svg>
                      <p className="text-sm font-semibold text-[#0F172A]">Lưu ý quan trọng</p>
                    </div>
                    <p className="text-sm text-[#4B5563]">
Khi nhận phòng, bạn phải mang theo Chứng minh thư. Các tài liệu cần thiết có thể ở dạng bản mềm.

 Chính sách về độ tuổi tối thiểu khi nhận phòng
Độ tuổi tối thiểu để nhận phòng là 18. Khách nhỏ tuổi phải có người lớn đi cùng khi nhận phòng.                    </p>
                    <button className="text-sm text-[#2563EB] font-semibold mt-2">Đọc tất cả</button>
                  </div>

                  <div>
                    <div className="flex items-start gap-2 mb-2">
                      <img 
                        src="https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303062126-7ff2e4dee7cbfef2179ab8692cdb8445.png?tr=h-18,q-75,w-18" 
                        alt="Documents" 
                        className="w-5 h-5 flex-shrink-0 mt-0.5"
                      />
                      <p className="text-sm font-semibold text-[#0F172A]">Giấy Tờ Bắt Buộc</p>
                    </div>
                    <p className="text-sm text-[#4B5563]">
                      Khí nhận phòng, bạn cần cung cấp CMND/CCCD. Các tài liệu có thể ở dạng bản mềm.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Price Summary */}
              <div className="space-y-6">
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6 sticky top-20">
                {/* F-9E-1: no stock/scarcity claim here — this page has no live availability source. */}
                <div className="mb-4">
                  <p className="text-sm font-semibold text-[#0F172A]">({quantity}x) {roomName}</p>
                </div>

                <div className="space-y-3 border-t border-[#E5E7EB] pt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Nhận phòng</span>
                    <span className="font-semibold text-[#0F172A]">{checkIn || "Chưa chọn"}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Trả phòng</span>
                    <span className="font-semibold text-[#0F172A]">{checkOut || "Chưa chọn"}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Khách</span>
                    <span className="font-semibold text-[#0F172A]">{adults} người lớn · {children} trẻ em</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Phòng</span>
                    <span className="font-semibold text-[#0F172A]">{quantity} phòng</span>
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#E5E7EB] pt-4 mt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Đặt phòng chờ hoàn tiền</span>
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Non-reschedulable</span>
                    <Ban className="h-4 w-4 text-[#9CA3AF]" />
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Chi tiết chính sách</span>
                    <Info className="h-4 w-4 text-[#2563EB]" />
                  </div>
                </div>

                {!problem && (
                <>
                <div className="space-y-2 border-t border-[#E5E7EB] pt-4 mt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Giá phòng/đêm</span>
                    <span className="text-[#0F172A]">{formatPrice(subtotalPerRoom)}</span>
                  </div>
                  {quantity > 1 && (
                    <div className="flex items-center justify-between text-sm text-[#6B7280]">
                      <span className="text-[#6B7280]">Số phòng</span>
                      <span className="text-[#0F172A]">× {quantity}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#6B7280]">Thuế và phí</span>
                    <span className="text-[#0F172A]">{formatPrice(taxAndFees)}</span>
                  </div>
                </div>

                {pointsToUse > 0 && (
                  <div className="space-y-2 border-t border-[#E5E7EB] pt-4 mt-4 bg-[#F0FDF4] p-3 rounded-lg">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-[#6B7280] font-semibold">Giảm giá từ điểm</span>
                      <span className="text-[#10B981] font-semibold">{pointsQuote.status === 'ready' ? `- ${pointsDiscount.toLocaleString()} VND` : 'Chờ báo giá'}</span>
                    </div>
                    <p className="text-xs text-[#6B7280]">
                      {pointsQuote.status === 'ready' ? `Sử dụng ${quotedPoints.toLocaleString()} điểm theo báo giá` : 'Chưa xác nhận số điểm sử dụng'}
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4 mt-4">
                  <span className="text-base font-semibold text-[#0F172A]">Tổng cộng</span>
                  <div className="text-right">
                    <p className="text-xl font-bold text-[#DC2626]">
                      {pointsBlocked ? 'Chờ báo giá điểm' : formatPrice(Math.max(0, totalPrice - pointsDiscount))}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-[#6B7280] mt-2">{quantity} phòng, {nights} đêm</p>
                </>
                )}

                <div className="mt-4 rounded-lg border border-[#E5E7EB] p-3 text-sm text-[#374151]">
                  {cancellationPolicy ? (
                    <>
                      <p>Nếu đã trả qua VNPay, miễn phí hủy trước giờ nhận phòng ít nhất {cancellationPolicy.freeCancellationHours} giờ.
                        Giờ nhận phòng: {cancellationPolicy.checkInTime} ({cancellationPolicy.timeZone}).</p>
                      <p className="mt-2">Nếu đã thanh toán, khoản hoàn tiền cần quản trị viên duyệt và được xác nhận riêng.
                        Trong hạn {cancellationPolicy.freeCancellationHours} giờ hoặc đã nhận phòng, vui lòng liên hệ hỗ trợ.
                        Chưa thanh toán có thể hủy trước giờ nhận phòng và không có khoản tiền cần hoàn.</p>
                      <label className="mt-3 flex items-start gap-2">
                        <input type="checkbox" checked={policyAccepted} onChange={(event) => setPolicyAccepted(event.target.checked)} />
                        <span>Tôi đã đọc và đồng ý chính sách hủy/hoàn tiền.</span>
                      </label>
                    </>
                  ) : <p>{policyError ? "Không tải được chính sách hủy. Vui lòng tải lại trang để tiếp tục." : "Đang tải chính sách hủy…"}</p>}
                </div>

                <button
                  onClick={handleProceed}
                  disabled={Boolean(problem) || submitting || pointsBlocked || !cancellationPolicy || !policyAccepted}
                  className={`w-full mt-6 rounded-lg px-4 py-3 text-white font-semibold shadow transition ${
                    submitting ? "bg-[#93C5FD]" : "bg-[#2563EB] hover:bg-[#1D4ED8]"
                  }`}
                >
                  {submitting ? "Đang xử lý..." : "Tiếp tục"}
                </button>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-1 text-xs text-[#6B7280]">
                  <span>Nhấn Tiếp tục nghĩa là bạn đồng ý</span>
                  <a href="#" className="text-[#2563EB] underline">Điều khoản và Điều kiện</a>
                  <span>,</span>
                  <a href="#" className="text-[#2563EB] underline">Chính sách Bảo mật</a>
                  <span>và</span>
                  <a href="#" className="text-[#2563EB] underline">Quy trình Hoàn tiền Lưu trú</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
      </div>
    </CustomerOnlyRoute>
  );
}
