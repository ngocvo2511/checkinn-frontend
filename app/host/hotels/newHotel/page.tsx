'use client';
import { getAccessToken } from '@/lib/auth/token-store';

import { errorMessage } from '@/lib/error-message';

import {MediaUploadBatch} from '@/lib/api/media-upload-batch';
import {preparePolicies,prepareQuestions,prepareAmenities} from '@/lib/api/hotel-content';
import type { ChangeEvent, FormEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import HostMenu from '@/components/host/menu/HostMenu';
import { cityApi, type City } from '@/lib/api/cities';
import { hotelApi } from '@/lib/api/hotels';
import LocationPickerMap from '@/components/map/LocationPickerMap';
import { geocodeAddress, parseGoogleMapsCoordinates } from '@/lib/mapUtils';
import NotificationModal, { useNotificationModal } from '@/components/NotificationModal';
import { Loader2 } from 'lucide-react';

type Policy = {
  category: string;
  content: string;
};

type PolicyCategory = {
  type: string;
};

type Question = {
  question: string;
  answer: string;
};

type AmenityItem = {
  title: string;
};

type AmenityCategory = {
  title: string;
  amenities: AmenityItem[];
};

import {AccommodationTypeSelect} from '@/components/AccommodationTypeSelect';
import { bookingFetch } from '@/lib/api/request-error';

type FormState = {
  accommodationType: string;
  name: string;
  description: string;
  starRating: string;
  cityId: string;
  addressStreet: string;
  addressCity: string;
  addressCountry: string;
  latitude: number | null;
  longitude: number | null;
  coordinateSource: string;
  contactEmail: string;
  contactPhone: string;
  businessLicenseNumber: string;
  taxId: string;
  operationLicenseNumber: string;
  ownerIdentityNumber: string;
  policies: Policy[];
  questions: Question[];
  amenityCategories: AmenityCategory[];
};

type PreviewFile = {
  file: File;
  preview: string;
};

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8080';
// Media uses the hotel gateway prefix without the /hotels resource segment.

const initialForm: FormState = {
  accommodationType: '',
  name: '',
  description: '',
  starRating: '4',
  cityId: '',
  addressStreet: '',
  addressCity: '',
  addressCountry: 'Vietnam',
  latitude: null,
  longitude: null,
  coordinateSource: "UNKNOWN",
  contactEmail: '',
  contactPhone: '',
  businessLicenseNumber: '',
  taxId: '',
  operationLicenseNumber: '',
  ownerIdentityNumber: '',
  policies: [],
  questions: [],
  amenityCategories: [],
};

export default function HostCreateHotelPage() {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(initialForm);
  const [cities, setCities] = useState<City[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [citiesError, setCitiesError] = useState<string | null>(null);

  const [policyCategories, setPolicyCategories] = useState<PolicyCategory[]>([]);
  const [loadingPolicyCategories, setLoadingPolicyCategories] = useState(false);

  const [cityInput, setCityInput] = useState('');
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [citySelected, setCitySelected] = useState(false);

  const [thumbnail, setThumbnail] = useState<PreviewFile | null>(null);
  const [gallery, setGallery] = useState<PreviewFile[]>([]);

  const [businessLicenseFile, setBusinessLicenseFile] = useState<File | null>(null);
  const [operationLicenseFile, setOperationLicenseFile] = useState<File | null>(null);
  const [ownerIdentityFrontFile, setOwnerIdentityFrontFile] = useState<File | null>(null);
  const [ownerIdentityBackFile, setOwnerIdentityBackFile] = useState<File | null>(null);

  const [mapHelperText, setMapHelperText] = useState<string | null>(null);
  const [gmapsInput, setGmapsInput] = useState('');
  const [gmapsError, setGmapsError] = useState<string | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const coordinateEditVersion = useRef(0);
  const geocodeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [createdHotelId, setCreatedHotelId] = useState<string | null>(null);
  const [docsUploaded, setDocsUploaded] = useState(false);
  const [mediaUploaded, setMediaUploaded] = useState(false);
  const mediaUploads=useRef(new MediaUploadBatch());
  const [mediaRecoveryRequired,setMediaRecoveryRequired]=useState(false);
  const { modalState, closeModal, showSuccess, showError, showWarning } = useNotificationModal();

  useEffect(() => {
    const fetchCities = async () => {
      try {
        setLoadingCities(true);
        const results = await cityApi.getAllCities();
        setCities(results);
      } catch (err: unknown) {
        setCitiesError(errorMessage(err) || 'Khong tai duoc danh sach thanh pho.');
      } finally {
        setLoadingCities(false);
      }
    };

    const fetchPolicyCategories = async () => {
      try {
        setLoadingPolicyCategories(true);
        const response = await bookingFetch(`${API_BASE_URL}/hotels/policies/categories`);
        if (!response.ok) throw new Error('Không thể tải danh sách loại chính sách');
        const data = await response.json();
        setPolicyCategories(data.result || data);
      } catch (err: unknown) {
        console.error('Lỗi tải policy categories:', err);
      } finally {
        setLoadingPolicyCategories(false);
      }
    };

    fetchCities();
    fetchPolicyCategories();
  }, []);

  useEffect(() => {
    if (!form.cityId) return;
    const selected = cities.find((c) => c.id === form.cityId);
    if (!selected) return;
    setForm((prev) => ({
      ...prev,
      addressCity: selected.name,
      addressCountry: prev.addressCountry || 'Vietnam',
      latitude: null,
      longitude: null,
      coordinateSource: "UNKNOWN",
    }));
    setCityInput(selected.name);
  }, [form.cityId, cities]);

  // Debounced address lookup; unresolved locations stay unknown.
  useEffect(() => {
    if (geocodeTimerRef.current) {
      clearTimeout(geocodeTimerRef.current);
    }

    const street = form.addressStreet.trim();
    const city = form.addressCity.trim();

    if (!street || street.length < 3 || !city) {
      return;
    }

    let cancelled = false;
    const version = coordinateEditVersion.current;
    geocodeTimerRef.current = setTimeout(async () => {
      setIsGeocoding(true);
      const coords = await geocodeAddress(street, city, form.addressCountry || 'Vietnam');
      if (cancelled || coordinateEditVersion.current !== version) return;
      setIsGeocoding(false);

      if (coords) {
        setForm((prev) => ({
          ...prev,
          latitude: coords.latitude,
          longitude: coords.longitude,
          coordinateSource: "GEOCODED",
        }));
        setMapHelperText(null);
      } else {
        setForm(prev => ({ ...prev, latitude: null, longitude: null, coordinateSource: 'UNKNOWN' }));
        setMapHelperText('Chưa xác định được vị trí khách sạn. Vui lòng chọn ghim trên bản đồ.');
      }
    }, 800);

    return () => {
      cancelled = true;
      setIsGeocoding(false);
      if (geocodeTimerRef.current) {
        clearTimeout(geocodeTimerRef.current);
      }
    };
  }, [form.addressStreet, form.addressCity, form.addressCountry, form.cityId, cities]);

  const handleGetCurrentLocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      showWarning('Không hỗ trợ GPS', 'Trình duyệt của bạn không hỗ trợ định vị GPS.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coordinateEditVersion.current++;
        setIsGeocoding(false);
        setGpsLoading(false);
        setForm((prev) => ({
          ...prev,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          coordinateSource: "OWNER_PROVIDED",
        }));
        setMapHelperText('Đã cập nhật vị trí từ GPS của bạn.');
      },
      (err) => {
        setGpsLoading(false);
        showError('Lỗi định vị', 'Không thể lấy vị trí hiện tại: ' + err.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleApplyGmapsLink = () => {
    setGmapsError(null);
    if (!gmapsInput.trim()) return;

    const coords = parseGoogleMapsCoordinates(gmapsInput);
    if (coords) {
      coordinateEditVersion.current++;
      setIsGeocoding(false);
      setForm((prev) => ({
        ...prev,
        latitude: coords.latitude,
        longitude: coords.longitude,
        coordinateSource: "OWNER_PROVIDED",
      }));
      setMapHelperText('Đã cập nhật vị trí từ liên kết Google Maps.');
      setGmapsInput('');
    } else {
      setGmapsError(
        'Không tìm thấy tọa độ hợp lệ. Thử nhập định dạng "16.0544, 108.2022" hoặc dán liên kết Google Maps.'
      );
    }
  };

  const filteredCities = useMemo(() => {
    if (!showCitySuggestions) return [];
    if (!cityInput.trim()) return cities.slice(0, 50);
    return cities.filter((c) => c.name.toLowerCase().includes(cityInput.toLowerCase()));
  }, [cities, cityInput, showCitySuggestions]);

  const handleInputChange = (field: keyof FormState) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.value;
    if (field === 'addressStreet' || field === 'addressCity' || field === 'addressCountry') {
      coordinateEditVersion.current++;
      setIsGeocoding(false);
      setForm(prev => ({ ...prev, [field]: value, latitude: null, longitude: null, coordinateSource: 'UNKNOWN' }));
    } else {
      setForm(prev => ({ ...prev, [field]: value }));
    }
  };

  // Policies handlers
  const addPolicy = () => {
    setForm((prev) => ({ ...prev, policies: [...prev.policies, { category: '', content: '' }] }));
  };

  const updatePolicy = (index: number, field: keyof Policy, value: string) => {
    setForm((prev) => {
      const newPolicies = [...prev.policies];
      newPolicies[index] = { ...newPolicies[index], [field]: value };
      return { ...prev, policies: newPolicies };
    });
  };

  const removePolicy = (index: number) => {
    setForm((prev) => ({ ...prev, policies: prev.policies.filter((_, i) => i !== index) }));
  };

  // FAQs handlers
  const addQuestion = () => {
    setForm((prev) => ({ ...prev, questions: [...(prev.questions ?? []), { question: '', answer: '' }] }));
  };

  const updateQuestion = (index: number, field: keyof Question, value: string) => {
    setForm((prev) => {
      const newQuestions = [...(prev.questions ?? [])];
      newQuestions[index] = { ...newQuestions[index], [field]: value };
      return { ...prev, questions: newQuestions };
    });
  };

  const removeQuestion = (index: number) => {
    setForm((prev) => ({ ...prev, questions: (prev.questions ?? []).filter((_, i) => i !== index) }));
  };

  // Amenity Categories handlers
  const addAmenityCategory = () => {
    setForm((prev) => ({ ...prev, amenityCategories: [...prev.amenityCategories, { title: '', amenities: [] }] }));
  };

  const updateAmenityCategoryTitle = (index: number, title: string) => {
    setForm((prev) => {
      const newCats = [...prev.amenityCategories];
      newCats[index] = { ...newCats[index], title };
      return { ...prev, amenityCategories: newCats };
    });
  };

  const removeAmenityCategory = (index: number) => {
    setForm((prev) => ({ ...prev, amenityCategories: prev.amenityCategories.filter((_, i) => i !== index) }));
  };

  const addAmenityItem = (catIndex: number) => {
    setForm((prev) => {
      const newCats = [...prev.amenityCategories];
      newCats[catIndex] = { ...newCats[catIndex], amenities: [...newCats[catIndex].amenities, { title: '' }] };
      return { ...prev, amenityCategories: newCats };
    });
  };

  const updateAmenityItem = (catIndex: number, itemIndex: number, title: string) => {
    setForm((prev) => {
      const newCats = [...prev.amenityCategories];
      const newItems = [...newCats[catIndex].amenities];
      newItems[itemIndex] = { title };
      newCats[catIndex] = { ...newCats[catIndex], amenities: newItems };
      return { ...prev, amenityCategories: newCats };
    });
  };

  const removeAmenityItem = (catIndex: number, itemIndex: number) => {
    setForm((prev) => {
      const newCats = [...prev.amenityCategories];
      newCats[catIndex] = { ...newCats[catIndex], amenities: newCats[catIndex].amenities.filter((_, i) => i !== itemIndex) };
      return { ...prev, amenityCategories: newCats };
    });
  };

  const handleThumbnailChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setThumbnail(null);
      return;
    }
    setThumbnail({ file, preview: URL.createObjectURL(file) });
  };

  const handleGalleryChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    setGallery((prev) => [...prev, ...files.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  };

  const removeGalleryItem = (index: number) => {
    setGallery((prev) => prev.filter((_, i) => i !== index));
  };

  const validateForm = (): string[] => {
    const missing: string[] = [];
    if (!form.accommodationType) missing.push('Loại hình lưu trú');
    if (!form.name.trim()) missing.push('Tên khách sạn');
    if (!form.cityId && !form.addressCity.trim()) missing.push('Thành phố');
    if (!form.addressStreet.trim()) missing.push('Địa chỉ đường');
    if (!form.addressCountry.trim()) missing.push('Quốc gia');
    if (!form.businessLicenseNumber.trim()) missing.push('Số đăng ký kinh doanh');
    if (!businessLicenseFile) missing.push('Ảnh/Scan Giấy phép kinh doanh');
    if (!form.taxId.trim()) missing.push('Mã số thuế');
    if (!form.ownerIdentityNumber.trim()) missing.push('Số CCCD/hộ chiếu chủ khách sạn');
    if (!ownerIdentityFrontFile) missing.push('Ảnh CCCD mặt trước');
    if (!ownerIdentityBackFile) missing.push('Ảnh CCCD mặt sau');
    if (!thumbnail) missing.push('Ảnh thumbnail');
    return missing;
  };

  const uploadMediaAssets = async (hotelId:string) => {
    const entries=[...(thumbnail?[{file:thumbnail.file,thumbnail:true}]:[]),...gallery.map(item=>({file:item.file,thumbnail:false}))];
    try{
      await mediaUploads.current.run(entries,async(entry,index)=>{
        setStatusMessage('Đang tải hình ảnh khách sạn...');
        return hotelApi.uploadMedia(hotelId,'HOTEL',entry.file,entry.thumbnail,index);
      });
    }catch(error){setMediaRecoveryRequired(true);throw error;}
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if(submitting || mediaRecoveryRequired)return;
    setSubmitError(null);
    setStatusMessage(null);

    const missing = validateForm();
    if (missing.length) {
      showWarning(
        'Thiếu thông tin bắt buộc',
        'Vui lòng bổ sung các thông tin sau trước khi tiếp tục:\n• ' + missing.join('\n• ')
      );
      return;
    }

    const token = getAccessToken();
    if (!token) {
      showError('Yêu cầu đăng nhập', 'Vui lòng đăng nhập lại tài khoản chủ khách sạn để tiếp tục.');
      return;
    }

    let policies: ReturnType<typeof preparePolicies>, questions: ReturnType<typeof prepareQuestions>, amenityCategories: ReturnType<typeof prepareAmenities>;
    try { policies = preparePolicies(form.policies); questions = prepareQuestions(form.questions ?? []); amenityCategories = prepareAmenities(form.amenityCategories); }
    catch (error) { setSubmitError(error instanceof Error ? error.message : 'Nội dung chính sách hoặc FAQ không hợp lệ.'); return; }

    const payload = {
      accommodationType: form.accommodationType,
      name: form.name.trim(),
      description: form.description.trim() || null,
      starRating: form.starRating ? Number(form.starRating) : null,
      cityId: form.cityId,
      address: {
        street: form.addressStreet.trim(),
        city: form.addressCity.trim(),
        country: form.addressCountry.trim(),
        latitude: form.latitude,
        longitude: form.longitude,
        coordinateSource: form.coordinateSource,
      },
      contactEmail: form.contactEmail.trim() || null,
      contactPhone: form.contactPhone.trim() || null,
      businessLicenseNumber: form.businessLicenseNumber.trim(),
      taxId: form.taxId.trim() || null,
      operationLicenseNumber: form.operationLicenseNumber.trim() || null,
      ownerIdentityNumber: form.ownerIdentityNumber.trim(),
      policies,
      questions,
      amenityCategories,
    };

    let persistedHotelId=createdHotelId;
    setSubmitting(true);
    try {
      let hotelId = createdHotelId;

      if (!hotelId) {
        setStatusMessage('Đang tạo bản nháp khách sạn...');
        const response = await bookingFetch(`${API_BASE_URL}/hotels`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const text = await response.text();
          throw new Error(text || 'Không tạo được khách sạn.');
        }

        const data = await response.json();
        hotelId = data.id;
        setCreatedHotelId(data.id);
        persistedHotelId=data.id;
      }

      // Upload private verification documents if selected and not yet uploaded
      if (!docsUploaded && (businessLicenseFile || operationLicenseFile || ownerIdentityFrontFile || ownerIdentityBackFile)) {
        setStatusMessage('Đang tải tài liệu xác thực kinh doanh (bảo mật)...');
        const docFormData = new FormData();
        if (businessLicenseFile) docFormData.append('businessLicense', businessLicenseFile);
        if (operationLicenseFile) docFormData.append('operationLicense', operationLicenseFile);
        if (ownerIdentityFrontFile) docFormData.append('ownerIdentityFront', ownerIdentityFrontFile);
        if (ownerIdentityBackFile) docFormData.append('ownerIdentityBack', ownerIdentityBackFile);

        await hotelApi.uploadHotelDocuments(hotelId!, docFormData);
        setDocsUploaded(true);
      }

      if (!mediaUploaded && (thumbnail || gallery.length)) {
        await uploadMediaAssets(hotelId!);
        setMediaUploaded(true);
      }

      setStatusMessage('Đang gửi hồ sơ để quản trị viên phê duyệt...');
      await hotelApi.submitHotelApproval(hotelId!);

      showSuccess(
        'Gửi duyệt khách sạn thành công!',
        'Hồ sơ khách sạn đã được gửi tới Ban quản trị kiểm duyệt. Bạn có thể theo dõi tiến độ duyệt tại danh sách khách sạn.',
        () => router.push('/host/hotels')
      );
    } catch (err: unknown) {
      let rawMsg = errorMessage(err) || 'Có lỗi xảy ra, vui lòng thử lại.';
      try {
        const parsed = JSON.parse(rawMsg);
        rawMsg = parsed.message || parsed.error || rawMsg;
      } catch (_) {}
      if (persistedHotelId) {
        showWarning(
          'Lưu bản nháp thành công - Chưa gửi duyệt',
          `${rawMsg}

${mediaUploads.current.blocked ? 'Ảnh có thể đã được lưu một phần. Hãy mở bản nháp để kiểm tra và hoàn thiện trước khi gửi duyệt.' : 'Khách sạn đã được lưu tạm dạng Bản nháp (DRAFT). Bạn có thể tiếp tục bổ sung các thông tin còn thiếu và gửi duyệt.'}`
        );
      } else {
        showError('Không thể tạo khách sạn', rawMsg);
      }
    } finally {
      setSubmitting(false);
      setStatusMessage(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9F9F9]">
      <HostMenu />
      <main className="ml-[280px] px-8 py-6">
        <div className="max-w-7xl">
          <div className="space-y-6">
            <div className="rounded-xl bg-gradient-to-br from-[#0B1B3F] via-[#0E264F] to-[#0A3D8F] px-5 py-4 text-white">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-white/70">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FFCC00]" />
                Tạo khách sạn mới
              </div>
              <h1 className="mt-2 text-2xl font-semibold">Thông tin khách sạn</h1>
            </div>

            {/* Synchronized Draft Status Banner */}
          {mediaRecoveryRequired && createdHotelId && (
          <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
            <p>Đã dừng tải ảnh để tránh gửi trùng. Hãy kiểm tra ảnh trong bản nháp trước khi bổ sung hoặc gửi duyệt.</p>
            <button type="button" className="mt-2 underline" onClick={()=>router.push(`/host/hotels/${createdHotelId}`)}>Mở bản nháp để kiểm tra ảnh</button>
          </div>
        )}
          {createdHotelId && (
              <div className="rounded-2xl bg-[#EBF3FF] border border-[#0057FF]/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                <div className="flex items-start gap-3.5">
                  <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#0057FF]/10 flex items-center justify-center text-[#0057FF] mt-0.5">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-[#0057FF]">Khách sạn đang ở trạng thái Bản nháp (DRAFT)</h4>
                    <p className="mt-1 text-xs text-[#4E6180] leading-relaxed">
                      Hồ sơ đã được lưu tạm trong hệ thống. Vui lòng đảm bảo bạn đã tải lên đầy đủ ảnh đại diện, bộ ảnh khách sạn và giấy tờ pháp lý trước khi gửi duyệt.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/host/hotels/${createdHotelId}`)}
                  className="flex-shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-[#0057FF] bg-white px-4 py-2 text-xs font-semibold text-[#0057FF] transition hover:bg-[#EBF3FF]"
                >
                  Xem chi tiết bản nháp
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Thông tin cơ bản</p>
                    <AccommodationTypeSelect value={form.accommodationType} required onChange={accommodationType=>setForm(prev=>({...prev,accommodationType}))}/>
                    <h2 className="text-xl font-semibold text-[#1F2226]">Mô tả khách sạn</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push('/host/hotels')}
                    className="text-base font-semibold text-[#0057FF] hover:underline"
                  >
                    Quay lại danh sách
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Tên khách sạn *</label>
                    <input
                      value={form.name}
                      onChange={handleInputChange('name')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="Vi du: Blue Sea Resort"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Đánh giá sao</label>
                    <select
                      value={form.starRating}
                      onChange={handleInputChange('starRating')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] focus:border-[#0057FF] focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((star) => (
                        <option key={star} value={star}>
                          {star} sao
                        </option>
                      ))}
                      <option value="">Chưa xác định</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-base font-semibold text-[#1F2226]">Mô tả ngắn</label>
                  <textarea
                    value={form.description}
                    onChange={handleInputChange('description')}
                    rows={4}
                    className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                    placeholder="Noi bat tien ich, vi tri, phong..."
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Liên hệ</p>
                  <h2 className="text-xl font-semibold text-[#1F2226]">Thông tin liên hệ</h2>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Email liên hệ</label>
                    <input
                      value={form.contactEmail}
                      onChange={handleInputChange('contactEmail')}
                      type="email"
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="contact@hotel.com"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Số điện thoại liên hệ</label>
                    <input
                      value={form.contactPhone}
                      onChange={handleInputChange('contactPhone')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="+84 123 456 789"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Địa chỉ</p>
                    <h2 className="text-xl font-semibold text-[#1F2226]">Thông tin vị trí & Ghim bản đồ</h2>
                  </div>
                  {form.latitude != null && form.longitude != null && (
                    <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span>Tọa độ: {form.latitude.toFixed(6)}, {form.longitude.toFixed(6)}</span>
                    </div>
                  )}
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Đường / số nhà *</label>
                    <input
                      value={form.addressStreet}
                      onChange={handleInputChange('addressStreet')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="123 Nguyen Van Linh"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Thành phố *</label>
                    <div className="relative">
                      <input
                        value={cityInput}
                        onChange={(e) => {
                          coordinateEditVersion.current++;
                          setIsGeocoding(false);
                          setForm(prev => ({ ...prev, latitude: null, longitude: null, coordinateSource: 'UNKNOWN' }));
                          setCityInput(e.target.value);
                          setCitySelected(false);
                        }}
                        onFocus={() => setShowCitySuggestions(true)}
                        onBlur={() => {
                          if (!citySelected) {
                            // Tìm exact match trước
                            let matched = cities.find(c => c.name.toLowerCase() === cityInput.toLowerCase().trim());
                            
                            // Nếu không tìm thấy exact match, tìm closest match
                            if (!matched && cityInput.trim()) {
                              matched = cities.find(c => 
                                c.name.toLowerCase().includes(cityInput.toLowerCase().trim()) || 
                                cityInput.toLowerCase().trim().includes(c.name.toLowerCase())
                              );
                            }
                            
                            if (matched) {
                              setForm(prev => ({ ...prev, cityId: matched.id, addressCity: matched.name }));
                              setCityInput(matched.name); // Cập nhật input để hiển thị tên chính xác
                            } else if (cityInput.trim()) {
                              // Nếu không tìm thấy match nhưng có text, vẫn lưu addressCity
                              setForm(prev => ({ ...prev, cityId: '', addressCity: cityInput.trim() }));
                            } else {
                              setCityInput('');
                              setForm(prev => ({ ...prev, cityId: '', addressCity: '' }));
                            }
                          }
                          setCitySelected(false);
                          setTimeout(() => setShowCitySuggestions(false), 200);
                        }}
                        className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                        placeholder="Nhap ten thanh pho..."
                      />
                      {showCitySuggestions && filteredCities.length > 0 && (
                        <div className="absolute z-10 w-full mt-1 bg-white border border-[#E8E9F1] rounded-xl shadow-lg max-h-60 overflow-y-auto">
                          {filteredCities.map((city) => (
                            <button
                              type="button"
                              key={city.id}
                              onMouseDown={() => {
                                setCityInput(city.name);
                                setForm((prev) => ({ ...prev, cityId: city.id, addressCity: city.name }));
                                setCitySelected(true);
                                setShowCitySuggestions(false);
                              }}
                              className="flex w-full items-center justify-between px-4 py-2 text-left text-base hover:bg-[#F7F8FA] transition"
                            >
                              <span className="font-semibold">{city.name}</span>
                              <span className="text-sm text-[#656F81]">{city.parentName || ('parentCode' in city ? city.parentCode as string : undefined) || 'Vietnam'}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Quốc gia *</label>
                    <input
                      value={form.addressCountry}
                      onChange={handleInputChange('addressCountry')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="Vietnam"
                    />
                  </div>
                </div>

                {/* Location Helper Tools (GPS & Google Maps URL) */}
                <div className="pt-2 border-t border-[#F0F2F6] space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleGetCurrentLocation}
                      disabled={gpsLoading}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#0057FF] bg-blue-50/50 text-[#0057FF] hover:bg-blue-100/50 font-medium text-sm transition disabled:opacity-50"
                    >
                      <svg className={`w-4 h-4 ${gpsLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 2v2m0 16v2m10-10h-2M4 12H2m15.071-7.071l-1.414 1.414M8.343 17.657l-1.414 1.414m12.728 0l-1.414-1.414M8.343 6.343L6.929 4.929M12 8a4 4 0 100 8 4 4 0 000-8z" />
                      </svg>
                      {gpsLoading ? 'Đang xác định GPS...' : 'Lấy vị trí hiện tại'}
                    </button>

                    <div className="flex flex-1 items-center gap-2 max-w-md">
                      <input
                        value={gmapsInput}
                        onChange={(e) => {
                          setGmapsInput(e.target.value);
                          if (gmapsError) setGmapsError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyGmapsLink();
                          }
                        }}
                        placeholder="Dán link Google Maps hoặc tọa độ..."
                        className="flex-1 rounded-xl border border-[#E8E9F1] px-3.5 py-2 text-sm text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyGmapsLink}
                        className="px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-medium transition"
                      >
                        Áp dụng
                      </button>
                    </div>
                  </div>

                  {gmapsError && (
                    <p className="text-xs text-red-600 font-medium">{gmapsError}</p>
                  )}

                  {isGeocoding && (
                    <div className="flex items-center gap-2 text-xs text-blue-600 font-medium">
                      <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Đang tự động tìm tọa độ theo địa chỉ...
                    </div>
                  )}

                  <div className="space-y-1">
                    <p className="text-xs text-gray-500">
                      Nhấp vào bản đồ hoặc kéo thả ghim để tinh chỉnh vị trí khách sạn của bạn.
                    </p>
                    <LocationPickerMap
                      latitude={form.latitude}
                      longitude={form.longitude}
                      helperText={mapHelperText ?? undefined}
                      onChange={({ latitude, longitude }) => {
                        coordinateEditVersion.current++;
                        setIsGeocoding(false);
                        setForm((prev) => ({ ...prev, latitude, longitude, coordinateSource: "OWNER_PROVIDED" }));
                        setMapHelperText(null);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Giấy tờ pháp lý</p>
                  <h2 className="text-xl font-semibold text-[#1F2226]">Thông tin chủ khách sạn</h2>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Số đăng ký kinh doanh *</label>
                    <input
                      value={form.businessLicenseNumber}
                      onChange={handleInputChange('businessLicenseNumber')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="0123456789"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Mã số thuế *</label>
                    <input
                      value={form.taxId}
                      onChange={handleInputChange('taxId')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="Tùy chọn"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">Giấy phép hoạt động</label>
                    <input
                      value={form.operationLicenseNumber}
                      onChange={handleInputChange('operationLicenseNumber')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="Số giấy phép (nếu có)"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-base font-semibold text-[#1F2226]">CCCD/Hộ chiếu chủ khách sạn *</label>
                    <input
                      value={form.ownerIdentityNumber}
                      onChange={handleInputChange('ownerIdentityNumber')}
                      className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                      placeholder="012345678901"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E8E9F1]">
                  <p className="text-base font-semibold text-[#1F2226] mb-1">Tải lên hình ảnh / bản scan giấy tờ xác thực</p>
                  <p className="text-xs text-[#8B94A4] mb-4">Các tài liệu này được lưu trữ bảo mật trong hệ thống riêng và chỉ dùng để Quản trị viên đối chiếu khi duyệt khách sạn.</p>

                  <div className="grid gap-4 md:grid-cols-2">
                    {/* Giấy phép kinh doanh */}
                    <div className="rounded-xl border border-dashed border-[#CCD0DC] p-4 bg-[#F8FAFC]">
                      <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                        Ảnh/Scan Giấy phép kinh doanh <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => setBusinessLicenseFile(e.target.files?.[0] || null)}
                        className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                      />
                      {businessLicenseFile && (
                        <p className="mt-1 text-xs text-green-600 font-medium">Đã chọn: {businessLicenseFile.name}</p>
                      )}
                    </div>

                    {/* Giấy phép hoạt động / PCCC */}
                    <div className="rounded-xl border border-dashed border-[#CCD0DC] p-4 bg-[#F8FAFC]">
                      <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                        Giấy chứng nhận ANTT / PCCC <span className="text-gray-400 font-normal">(Tùy chọn)</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => setOperationLicenseFile(e.target.files?.[0] || null)}
                        className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                      />
                      {operationLicenseFile && (
                        <p className="mt-1 text-xs text-green-600 font-medium">Đã chọn: {operationLicenseFile.name}</p>
                      )}
                    </div>

                    {/* CCCD mặt trước */}
                    <div className="rounded-xl border border-dashed border-[#CCD0DC] p-4 bg-[#F8FAFC]">
                      <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                        Ảnh CCCD mặt trước <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setOwnerIdentityFrontFile(e.target.files?.[0] || null)}
                        className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                      />
                      {ownerIdentityFrontFile && (
                        <p className="mt-1 text-xs text-green-600 font-medium">Đã chọn: {ownerIdentityFrontFile.name}</p>
                      )}
                    </div>

                    {/* CCCD mặt sau */}
                    <div className="rounded-xl border border-dashed border-[#CCD0DC] p-4 bg-[#F8FAFC]">
                      <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                        Ảnh CCCD mặt sau <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setOwnerIdentityBackFile(e.target.files?.[0] || null)}
                        className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                      />
                      {ownerIdentityBackFile && (
                        <p className="mt-1 text-xs text-green-600 font-medium">Đã chọn: {ownerIdentityBackFile.name}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Chính sách</p>
                    <h2 className="text-xl font-semibold text-[#1F2226]">Chính sách khách sạn</h2>
                  </div>
                  <button
                    type="button"
                    onClick={addPolicy}
                    className="text-base font-semibold text-[#0057FF] hover:underline"
                  >
                    + Thêm chính sách
                  </button>
                </div>
                <div className="space-y-4">
                  {form.policies.map((policy, index) => (
                    <div key={index} className="rounded-xl border border-[#E8E9F1] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold text-[#1F2226]">Chinh sach {index + 1}</h3>
                        <button
                          type="button"
                          onClick={() => removePolicy(index)}
                          className="text-red-600 hover:text-red-800"
                        >
                          Xóa
                        </button>
                      </div>
                      <div className="space-y-2">
                        <label className="text-base font-semibold text-[#1F2226]">Loại chính sách</label>
                        <select
                          value={policy.category}
                          onChange={(e) => updatePolicy(index, 'category', e.target.value)}
                          className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] focus:border-[#0057FF] focus:outline-none"
                          disabled={loadingPolicyCategories}
                        >
                          <option value="">-- Chọn loại chính sách --</option>
                          {policyCategories.map((cat) => (
                            <option key={cat.type} value={cat.type}>
                              {cat.type}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-base font-semibold text-[#1F2226]">Nội dung</label>
                        <textarea
                          value={policy.content}
                          onChange={(e) => updatePolicy(index, 'content', e.target.value)}
                          rows={3}
                          className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                          placeholder="Mo ta chi tiet chinh sach..."
                        />
                      </div>
                    </div>
                  ))}
                  {form.policies.length === 0 && (
                    <p className="text-base text-[#656F81] text-center py-4">Chưa có chính sách nào. Click &quot;Thêm chính sách&quot; để thêm.</p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">FAQ</p>
                    <h2 className="text-xl font-semibold text-[#1F2226]">Câu hỏi thường gặp</h2>
                  </div>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="text-base font-semibold text-[#0057FF] hover:underline"
                  >
                    + Thêm câu hỏi
                  </button>
                </div>
                <div className="space-y-4">
                  {(form.questions ?? []).map((faq, index) => (
                    <div key={index} className="rounded-xl border border-[#E8E9F1] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold text-[#1F2226]">Câu hỏi {index + 1}</h3>
                        <button
                          type="button"
                          onClick={() => removeQuestion(index)}
                          className="text-red-600 hover:text-red-800"
                        >
                          Xóa
                        </button>
                      </div>
                      <div className="space-y-2">
                        <label className="text-base font-semibold text-[#1F2226]">Câu hỏi</label>
                        <input
                          value={faq.question}
                          onChange={(e) => updateQuestion(index, 'question', e.target.value)}
                          className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                          placeholder="Ví dụ: Giờ nhận phòng?"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-base font-semibold text-[#1F2226]">Câu trả lời</label>
                        <textarea
                          value={faq.answer}
                          onChange={(e) => updateQuestion(index, 'answer', e.target.value)}
                          rows={3}
                          className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                          placeholder="Ví dụ: Nhận phòng từ 14:00"
                        />
                      </div>
                    </div>
                  ))}
                  {(form.questions ?? []).length === 0 && (
                    <p className="text-base text-[#656F81] text-center py-4">Chưa có FAQ nào. Click &quot;Thêm câu hỏi&quot; để thêm.</p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Tiện ích</p>
                    <h2 className="text-xl font-semibold text-[#1F2226]">Tiện ích và dịch vụ</h2>
                  </div>
                  <button
                    type="button"
                    onClick={addAmenityCategory}
                    className="text-base font-semibold text-[#0057FF] hover:underline"
                  >
                    + Thêm danh mục tiện ích
                  </button>
                </div>
                <div className="space-y-4">
                  {form.amenityCategories.map((category, catIndex) => (
                    <div key={catIndex} className="rounded-xl border border-[#E8E9F1] p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold text-[#1F2226]">Danh mục {catIndex + 1}</h3>
                        <button
                          type="button"
                          onClick={() => removeAmenityCategory(catIndex)}
                          className="text-red-600 hover:text-red-800"
                        >
                          Xóa
                        </button>
                      </div>
                      <div className="space-y-2">
                        <label className="text-base font-semibold text-[#1F2226]">Tên danh mục</label>
                        <input
                          value={category.title}
                          onChange={(e) => updateAmenityCategoryTitle(catIndex, e.target.value)}
                          className="w-full rounded-xl border border-[#E8E9F1] px-4 py-3 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                          placeholder="Vi du: Tien ich phong"
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-base font-semibold text-[#1F2226]">Các tiện ích</label>
                          <button
                            type="button"
                            onClick={() => addAmenityItem(catIndex)}
                            className="text-base text-[#0057FF] hover:underline"
                          >
                            + Thêm tiện ích
                          </button>
                        </div>
                        <div className="space-y-2">
                          {category.amenities.map((item, itemIndex) => (
                            <div key={itemIndex} className="flex items-center gap-2">
                              <input
                                value={item.title}
                                onChange={(e) => updateAmenityItem(catIndex, itemIndex, e.target.value)}
                                className="flex-1 rounded-xl border border-[#E8E9F1] px-4 py-2 text-base text-[#1F2226] placeholder:text-[#A3A8B4] focus:border-[#0057FF] focus:outline-none"
                                placeholder="Vi du: Wifi mien phi"
                              />
                              <button
                                type="button"
                                onClick={() => removeAmenityItem(catIndex, itemIndex)}
                                className="text-red-600 hover:text-red-800 px-2"
                              >
                                X
                              </button>
                            </div>
                          ))}
                          {category.amenities.length === 0 && (
                            <p className="text-base text-[#656F81] text-center py-2">Chưa có tiện ích nào.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {form.amenityCategories.length === 0 && (
                    <p className="text-base text-[#656F81] text-center py-4">Chưa có danh mục tiện ích nào. Click &quot;Thêm danh mục tiện ích&quot; để thêm.</p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8E9F1] bg-white p-6 shadow-[0_14px_30px_rgba(0,0,0,0.08)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Hình ảnh</p>
                    <h2 className="text-xl font-semibold text-[#1F2226]">Thumbnail & thư viện</h2>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-3">
                    <label className="text-base font-semibold text-[#1F2226]">Ảnh thumbnail <span className="text-red-500">*</span></label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleThumbnailChange}
                      disabled={submitting || mediaUploaded || mediaRecoveryRequired}
                      className="w-full rounded-xl border border-dashed border-[#C6CCE2] px-4 py-3 text-base text-[#1F2226] focus:border-[#0057FF] focus:outline-none"
                    />
                    {thumbnail ? (
                      <div className="relative overflow-hidden rounded-xl border border-[#E8E9F1]">
                        <img src={thumbnail.preview} alt="Thumbnail preview" className="h-40 w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setThumbnail(null)}
                      disabled={submitting || mediaUploaded || mediaRecoveryRequired}
                          className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-1 text-sm font-semibold text-red-600 shadow"
                        >
                          Xóa
                        </button>
                      </div>
                    ) : (
                      <p className="text-base text-[#656F81]">Ảnh thumbnail</p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <label className="text-base font-semibold text-[#1F2226]">Thư viện ảnh khách sạn</label>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      ref={galleryInputRef}
                      onChange={handleGalleryChange}
                      disabled={submitting || mediaUploaded || mediaRecoveryRequired}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      disabled={submitting || mediaUploaded || mediaRecoveryRequired}
                      className="w-full rounded-xl border border-dashed border-[#C6CCE2] px-4 py-3 text-base text-[#1F2226] hover:border-[#0057FF] focus:border-[#0057FF] focus:outline-none"
                    >
                      Chọn ảnh để thêm vào thư viện
                    </button>
                    {gallery.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3">
                        {gallery.map((item, idx) => (
                          <div key={item.preview} className="relative overflow-hidden rounded-xl border border-[#E8E9F1]">
                            <img src={item.preview} alt={`Hotel media ${idx + 1}`} className="h-28 w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => removeGalleryItem(idx)}
                      disabled={submitting || mediaUploaded || mediaRecoveryRequired}
                              className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-1 text-sm font-semibold text-red-600 shadow"
                            >
                              Xóa
                            </button>
                            <span className="absolute left-2 bottom-2 rounded-full bg-white/90 px-2 py-1 text-[11px] font-semibold text-[#0B2E68]">
                              sort {idx + 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-base text-[#656F81]">Có thể chọn nhiều ảnh.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting || mediaRecoveryRequired}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0057FF] px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-[#0046CC] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      {statusMessage || 'Đang xử lý...'}
                    </>
                  ) : (
                    createdHotelId ? 'Tiếp tục gửi duyệt' : 'Tạo khách sạn'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      {/* Unified Notification & Confirmation Popup Modal */}
      <NotificationModal {...modalState} onClose={closeModal} />
    </div>
  );
}
