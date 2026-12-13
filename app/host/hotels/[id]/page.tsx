"use client";
import { getAccessToken } from '@/lib/auth/token-store';

import { errorMessage } from '@/lib/error-message';

import MediaWriteNotice from '@/components/host/MediaWriteNotice';
import {orderMedia,appendMedia,selectMedia,removeMedia,nextMediaOrder,mediaNeedsReload,mediaErrorMessage} from '@/lib/api/media-state';


import {HotelAmenityMappings} from '@/components/HotelAmenityMappings';
import {HotelAccommodationEditor} from '@/components/HotelAccommodationEditor';

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {VerificationDocumentBoundary} from '@/components/VerificationDocumentBoundary';
import HostMenu from "@/components/host/menu/HostMenu";
import { ApiRequestError } from "@/lib/api/request-error";
import { DocumentApiError } from "@/lib/api/hotel-documents";
import { hotelApi, type City, Hotel as ApiHotel, RoomType, MediaAsset, HotelVerificationDocuments, LegalChange } from "@/lib/api/hotels";
import NotificationModal, { useNotificationModal } from "@/components/NotificationModal";

type AmenityFormCategory = {
  title: string;
  items: string[];
};

type PolicyFormItem = {
  category: string;
  content: string;
};

type PolicyCategory = {
  type: string;
};

type QuestionFormItem = {
  question: string;
  answer: string;
};

const formatPrice = (value?: number) => {
  if (value === undefined || value === null) return "Liên hệ";
  return `${value.toLocaleString("vi-VN")} VND`;
};

const formatAddress = (address?: ApiHotel['address']) => {
  if (!address) return '';
  return [address.street, ('district' in address ? address.district : undefined), address.city, address.country].filter(Boolean).join(', ');
};

const formatStatus = (status?: string) => {
  switch (status) {
    case "DRAFT":
      return "Bản nháp";
    case "APPROVED":
      return "Đã duyệt";
    case "PENDING":
      return "Chờ duyệt";
    case "REJECTED":
      return "Từ chối";
    default:
      return status || "Không xác định";
  }
};

const statusBadgeClass = (status?: string) => {
  switch (status) {
    case "DRAFT":
      return "bg-[#EBF3FF] text-[#0B4DB7]";
    case "APPROVED":
      return "bg-[#D1F2E9] text-[#0B6E4F]";
    case "PENDING":
      return "bg-[#FFF3D5] text-[#A65628]";
    case "REJECTED":
      return "bg-[#FFE8E6] text-[#9C1F23]";
    default:
      return "bg-[#E8E9F1] text-[#383E48]";
  }
};

// Icon set for known policy categories (kept inline to mirror guest-facing detail page)
const policyCategoryIcons: Record<string, string> = {
  'Thời gian nhận phòng/trả phòng': 'https://via.placeholder.com/24?text=T',
  'Giấy Tờ Bắt Buộc': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303062126-7ff2e4dee7cbfef2179ab8692cdb8445.png?tr=dpr-2,h-24,q-75,w-24',
  'Bữa sáng': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303044943-16a7f9237ecc5f8ef53017f20f9352e1.png?tr=dpr-2,h-24,q-75,w-24',
  'Hút thuốc': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303183805-1f9089402093bca18a74f87786ff4db7.png?tr=dpr-2,h-24,q-75,w-24',
  'Thú cưng': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303178485-041b197f4a58d8b0a7d3df8e479a2a31.png?tr=dpr-2,h-24,q-75,w-24',
  'Chính Sách Bổ Sung': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303039228-e8d58e0c5637ec0f262ac2a18b5b3796.png?tr=dpr-2,h-24,q-75,w-24',
  'Đưa đón sân bay': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303042410-47c7c45550cb8dca266638e558a33c6c.png?tr=dpr-2,h-24,q-75,w-24',
  'Hướng Dẫn Nhận Phòng Chung': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303166332-9509e705d4f7add6f628bb488b7a39f8.png?tr=dpr-2,h-24,q-75,w-24',
  'Chính sách về độ tuổi tối thiểu': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303171533-933466334334be7c091b64037e4d92c8.png?tr=dpr-2,h-24,q-75,w-24',
  'Nhận phòng sớm': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303114232-d7a69eda4caa4afa1fc05ae83c404731.png?tr=dpr-2,h-24,q-75,w-24',
  'Trả phòng trễ': 'https://ik.imagekit.io/tvlk/image/imageResource/2022/07/20/1658303169127-17694cc343283908e1d04723a09f5002.png?tr=dpr-2,h-24,q-75,w-24',
  Khác: 'https://via.placeholder.com/24?text=O',
};

const PolicyIcon = ({ category }: { category?: string }) => {
  if (!category) return null;
  if (category === 'Thời gian nhận phòng/trả phòng') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 flex-shrink-0 mt-0.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
      </svg>
    );
  }
  if (category === 'Khác') {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-6 h-6 flex-shrink-0 mt-0.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
      </svg>
    );
  }
  const iconUrl = policyCategoryIcons[category];
  if (!iconUrl) {
    return (
      <span className="w-6 h-6 flex items-center justify-center rounded-full bg-[#E5E7EB] text-[10px] font-semibold text-[#4B5563] mt-0.5">
        {category.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return <img src={iconUrl} alt={category} className="w-6 h-6 object-contain flex-shrink-0 mt-0.5" />;
};

export default function HostHotelDetailPage() {
  const params = useParams();
  const router = useRouter();
  const hotelId = typeof params?.id === "string" ? params.id : Array.isArray(params?.id) ? params.id[0] : "";

  const [hotel, setHotel] = useState<ApiHotel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState("overview");
  const [showAllImages, setShowAllImages] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [lifecycleSaving,setLifecycleSaving]=useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [mediaBusy,setMediaBusy]=useState(false);
  const [mediaReloadRequired,setMediaReloadRequired]=useState(false);
  const [mediaError,setMediaError]=useState<string|null>(null);

  const [deletingImageId, setDeletingImageId] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [cities, setCities] = useState<City[]>([]);
  const [cityInput, setCityInput] = useState('');
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [citySelected, setCitySelected] = useState(false);
  const [amenityForm, setAmenityForm] = useState<AmenityFormCategory[]>([]);
  const [showAmenityModal, setShowAmenityModal] = useState(false);
  const contentWritePending=useRef(false);
  const [amenitySaving, setAmenitySaving] = useState(false);
  const [amenityError, setAmenityError] = useState<string | null>(null);
  const [availableAmenityCategories, setAvailableAmenityCategories] = useState<string[]>([]);
  const [loadingAmenityCategories, setLoadingAmenityCategories] = useState(false);
  const [amenityCategoryError, setAmenityCategoryError] = useState<string | null>(null);
  const [amenityCategoryRetry, setAmenityCategoryRetry] = useState(0);
  const [openAmenityPicker, setOpenAmenityPicker] = useState<number | null>(null);
  const [policyForm, setPolicyForm] = useState<PolicyFormItem[]>([]);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policySaving, setPolicySaving] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [policyCategories, setPolicyCategories] = useState<PolicyCategory[]>([]);
  const [loadingPolicyCategories, setLoadingPolicyCategories] = useState(false);
  const [policyCategoryError, setPolicyCategoryError] = useState<string | null>(null);
  const [policyCategoryRetry, setPolicyCategoryRetry] = useState(0);
  const [questionForm, setQuestionForm] = useState<QuestionFormItem[]>([]);
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [questionSaving, setQuestionSaving] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    starRating: 0,
    cityId: '',
    contactEmail: '',
    contactPhone: '',
    address: {
      street: '',
      city: '',
      country: '',
    }
  });

  // Verification Documents state
  const [verificationDocs, setVerificationDocs] = useState<HotelVerificationDocuments | null>(null);
  const [verificationDocsError,setVerificationDocsError]=useState<string|null>(null);
  const [documentsLoading,setDocumentsLoading]=useState(false);
  const documentGeneration=useRef(0);
  const [legalChanges, setLegalChanges] = useState<LegalChange[]>([]);
  const [showDocModal, setShowDocModal] = useState(false);
  const [docSaving, setDocSaving] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string } | null>(null);
  const [docForm, setDocForm] = useState({
    businessLicenseNumber: '',
    taxId: '',
    operationLicenseNumber: '',
    ownerIdentityNumber: '',
  });
  const [newBusinessLicenseFile, setNewBusinessLicenseFile] = useState<File | null>(null);
  const [newOperationLicenseFile, setNewOperationLicenseFile] = useState<File | null>(null);
  const [newOwnerIdentityFrontFile, setNewOwnerIdentityFrontFile] = useState<File | null>(null);
  const [newOwnerIdentityBackFile, setNewOwnerIdentityBackFile] = useState<File | null>(null);
  const { modalState, closeModal, showSuccess, showError, showWarning, showConfirm } = useNotificationModal();

  const handleSubmitApprovalClick = () => {
    if (!hotel || contentWritePending.current) return;
    showConfirm({
      title: 'Gửi hồ sơ xét duyệt?',
      message: 'Hồ sơ khách sạn sẽ được chuyển tới Ban quản trị để phê duyệt (trạng thái Chờ duyệt). Hãy chắc chắn bạn đã tải lên đầy đủ ảnh đại diện và giấy tờ pháp lý.',
      confirmText: 'Gửi duyệt ngay',
      cancelText: 'Kiểm tra lại',
      onConfirm: async () => {
        if(contentWritePending.current)return;
        contentWritePending.current=true;setLifecycleSaving(true);
        try {
          await hotelApi.submitHotelApproval(hotel.id);
          showSuccess(
            'Gửi duyệt thành công!',
            'Hồ sơ khách sạn đã được gửi tới Ban quản trị kiểm duyệt thành công. Ban quản trị sẽ thẩm định hồ sơ trong vòng 24-48 giờ.',
            () => window.location.reload()
          );
        } catch (err: unknown) {
          showError(
            'Chưa thể gửi duyệt',
            errorMessage(err) || 'Vui lòng kiểm tra lại giấy tờ pháp lý và ảnh đại diện của khách sạn.'
          );
        } finally {contentWritePending.current=false;setLifecycleSaving(false);}
      },
    });
  };

  const handleDeleteDraftClick = () => {
    if (!hotel || contentWritePending.current) return;
    showConfirm({
      title: 'Xóa bản nháp khách sạn?',
      message: `Bạn có chắc chắn muốn xóa bản nháp "${hotel.name}"? Mọi thông tin và giấy tờ liên quan sẽ bị xóa vĩnh viễn và không thể khôi phục.`,
      confirmVariant: 'danger',
      confirmText: 'Xóa bản nháp',
      cancelText: 'Hủy',
      onConfirm: async () => {
        if(contentWritePending.current)return;
        contentWritePending.current=true;setLifecycleSaving(true);
        try {
          await hotelApi.deleteDraftHotel(hotel.id);
          showSuccess(
            'Đã xóa bản nháp!',
            `Bản nháp "${hotel.name}" đã được xóa thành công.`,
            () => router.push('/host/hotels')
          );
        } catch (err: unknown) {
          showError(
            'Không thể xóa bản nháp',
            errorMessage(err) || 'Có lỗi xảy ra khi xóa bản nháp.'
          );
        } finally {contentWritePending.current=false;setLifecycleSaving(false);}
      },
    });
  };

  const sectionList = useMemo(
    () => [
      { id: "overview", label: "Tổng quan" },
      { id: "documents", label: "Giấy tờ pháp lý" },
      { id: "photos", label: "Hình ảnh" },
      { id: "rooms", label: "Phòng" },
      { id: "amenities", label: "Tiện ích" },
      { id: "policies", label: "Chính sách" },
      { id: "faqs", label: "FAQ" },
    ],
    []
  );

  const filteredCities = useMemo(() => {
    if (!cityInput.trim()) return cities;
    const searchTerm = cityInput.toLowerCase().trim();
    return cities.filter(
      (city) =>
        city.name.toLowerCase().includes(searchTerm) ||
        (city.parentName && city.parentName.toLowerCase().includes(searchTerm))
    );
  }, [cityInput, cities]);

  const handleScrollTo = (id: string) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (!el) return;
    const offset = 96 + 52; // nav height
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top, behavior: "auto" });
  };

  const loadVerificationDocuments=async()=>{
    const generation=++documentGeneration.current;
    setDocumentsLoading(true);setVerificationDocsError(null);
    try {
      const docs=await hotelApi.getHotelDocuments(hotelId);
      if(generation!==documentGeneration.current)return;
      setVerificationDocs(docs);
      const changes=await hotelApi.getLegalChanges(hotelId).catch(()=>[]);
      if(generation!==documentGeneration.current)return;
      setLegalChanges(changes);
      setDocForm({businessLicenseNumber:docs.businessLicenseNumber||'',taxId:docs.taxId||'',
        operationLicenseNumber:docs.operationLicenseNumber||'',ownerIdentityNumber:docs.ownerIdentityNumber||''});
    }catch{
      if(generation!==documentGeneration.current)return;
      setVerificationDocs(null);setVerificationDocsError('Không thể tải hồ sơ tài liệu. Vui lòng thử lại.');
    }finally{if(generation===documentGeneration.current)setDocumentsLoading(false);}
  };

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setError("Vui lòng đăng nhập để xem chi tiết khách sạn.");
      setLoading(false);
      return;
    }

    let active=true;
    const fetchHotel = async () => {
      if (!hotelId) {
        setError("Thiếu mã khách sạn");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const data = await hotelApi.getHotelPreview(hotelId, token);
        if(!active)return;
        setHotel(data);

        await loadVerificationDocuments();
      } catch (err: unknown) {
        if(active)setError(errorMessage(err) || "Không thể tải thông tin khách sạn");
      } finally {
        if(active)setLoading(false);
      }
    };

    fetchHotel();
    return ()=>{active=false;documentGeneration.current++;};
  }, [hotelId]);

  useEffect(() => {
    if (showEditModal && cities.length === 0) {
      const fetchCities = async () => {
        try {
          const citiesData = await hotelApi.getCities();
          setCities(citiesData);
        } catch (err) {
          console.error('Failed to fetch cities:', err);
        }
      };
      fetchCities();
    }
  }, [showEditModal, cities.length]);

  useEffect(() => {
    const handleScroll = () => {
      const viewportMiddle = window.innerHeight / 2;
      
      let newActiveSection = 'overview';
      
      // Check each section from bottom to top
      for (let i = sectionList.length - 1; i >= 0; i--) {
        const section = sectionList[i];
        const el = document.getElementById(section.id);
        
        if (!el) continue;
        
        // Find the heading text to locate the section better
        let heading = null;
        const headings = el.querySelectorAll('h2, h3');
        
        if (headings.length > 0) {
          heading = headings[0];
        }
        
        if (heading) {
          const rect = heading.getBoundingClientRect();
          // If heading is at or above middle of viewport, activate this section
          if (rect.top <= viewportMiddle) {
            newActiveSection = section.id;
            break;
          }
        } else {
          // Fallback: use section top
          const rect = el.getBoundingClientRect();
          if (rect.top <= viewportMiddle) {
            newActiveSection = section.id;
            break;
          }
        }
      }
      
      setActiveSection(newActiveSection);
    };
    
    // Initial check
    handleScroll();
    
    // Listen to scroll
    window.addEventListener('scroll', handleScroll, { passive: true });
    
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [sectionList]);

  useEffect(() => {
    if (!showPolicyModal) return;
    let cancelled = false;
    setLoadingPolicyCategories(true); setPolicyCategoryError(null); setPolicyCategories([]);
    void hotelApi.getPolicyCategories().then(categories => { if (!cancelled) setPolicyCategories(categories); })
      .catch(() => { if (!cancelled) setPolicyCategoryError('Không thể tải danh mục chính sách. Nội dung đang sửa được giữ nguyên.'); })
      .finally(() => { if (!cancelled) setLoadingPolicyCategories(false); });
    return () => { cancelled = true; };
  }, [showPolicyModal, policyCategoryRetry]);

  useEffect(() => {
    if (!showAmenityModal) return;
    let cancelled = false;
    setLoadingAmenityCategories(true); setAmenityCategoryError(null); setAvailableAmenityCategories([]);
    void hotelApi.getAmenityCategories().then(categories => { if (!cancelled) setAvailableAmenityCategories(categories.map(category => category.type)); })
      .catch(() => { if (!cancelled) setAmenityCategoryError('Không thể tải danh mục gợi ý. Bạn vẫn có thể nhập tên tiện ích.'); })
      .finally(() => { if (!cancelled) setLoadingAmenityCategories(false); });
    return () => { cancelled = true; };
  }, [showAmenityModal, amenityCategoryRetry]);

  useEffect(() => {
    if (!showAmenityModal) setOpenAmenityPicker(null);
  }, [showAmenityModal]);

  const heroImages: MediaAsset[] = useMemo(() => orderMedia(hotel?.mediaAssets||[]),[hotel]);

  const amenityCategories = useMemo(() => {
    return hotel?.amenityCategories || hotel?.amenities || [];
  }, [hotel]);

  const flatAmenityList = useMemo(() => {
    const allItems: string[] = [];
    amenityCategories.forEach(category => {
      if (category.items && Array.isArray(category.items)) {
        category.items.forEach(item => {
          allItems.push(item.title);
        });
      }
    });
    return allItems;
  }, [amenityCategories]);

  const primaryImage = heroImages[0]?.url || "/placeholder-hotel.jpg";
  const secondaryImages = heroImages.slice(1, 5);
  const visibleSecondaryImages = useMemo(
    () => (showAllImages ? heroImages.slice(1) : secondaryImages),
    [heroImages, secondaryImages, showAllImages]
  );

  const handleToggleActive = async () => {
    if (!hotel || contentWritePending.current) return;

    const action = hotel.isActive ? "tắt hoạt động" : "kích hoạt";
    const confirmMessage = hotel.isActive
      ? "Bạn có chắc chắn muốn tắt hoạt động khách sạn này? Khách sạn sẽ không hiển thị trên hệ thống."
      : "Bạn có chắc chắn muốn kích hoạt lại khách sạn này?";

    if (!confirm(confirmMessage)) return;

    setToggling(true);
    setError(null);
    setSuccessMessage(null);

    try {
      if (hotel.isActive) {
        await hotelApi.deactivateHotel(hotelId);
      } else {
        await hotelApi.activateHotel(hotelId);
      }

      // Update local state
      setHotel(previous=>previous?.id===hotel.id?{...previous,isActive:!hotel.isActive}:previous);
      setSuccessMessage(`Đã ${action} khách sạn thành công!`);

      // Clear success message after 3 seconds
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: unknown) {
      setError(errorMessage(err) || `Không thể ${action} khách sạn`);
    } finally {
      setToggling(false);
    }
  };

  const beginMediaWrite = () => {
    if (!hotel || contentWritePending.current || mediaReloadRequired || editLoading || docSaving || toggling || lifecycleSaving) return false;
    contentWritePending.current=true;setMediaBusy(true);setMediaError(null);setSuccessMessage(null);
    return true;
  };
  const finishMediaWrite = () => {contentWritePending.current=false;setMediaBusy(false);};
  const failMediaWrite = (error:unknown,prefix='') => {
    setMediaError(prefix+mediaErrorMessage(error));
    if(mediaNeedsReload(error))setMediaReloadRequired(true);
  };
  const refreshMedia = async () => {
    if(contentWritePending.current || !hotel)return;
    contentWritePending.current=true;setMediaBusy(true);
    try{
      const assets=await hotelApi.getMediaPreview(hotelId,'HOTEL');
      setHotel(previous=>previous?.id===hotel.id?{...previous,mediaAssets:assets}:previous);
      setMediaReloadRequired(false);setMediaError(null);
    }catch(error){setMediaError(mediaErrorMessage(error));setMediaReloadRequired(true);}
    finally{finishMediaWrite();}
  };
  const handleUploadImage = async (event:React.ChangeEvent<HTMLInputElement>) => {
    const input=event.target,file=input.files?.[0];
    if(!file || !hotel)return;
    if(!file.type.startsWith('image/')){setMediaError('Vui lòng chọn tập tin hình ảnh');return;}
    if(file.size>5*1024*1024){setMediaError('Kích thước file không được vượt quá 5MB');return;}
    if(!beginMediaWrite())return;
    setUploading(true);
    try{
      const current=hotel.mediaAssets||[];
      const ack=await hotelApi.uploadMedia(hotelId,'HOTEL',file,current.length===0,nextMediaOrder(current));
      setHotel(previous=>previous?.id===hotel.id?{...previous,mediaAssets:appendMedia(previous.mediaAssets||[],ack)}:previous);
      setSuccessMessage('Đã tải lên hình ảnh thành công!');
    }catch(error){failMediaWrite(error);}
    finally{input.value='';setUploading(false);finishMediaWrite();}
  };

  const handleDeleteImage = async (mediaId:string) => {
    if(!hotel || contentWritePending.current || mediaReloadRequired)return;
    if(!confirm('Bạn có chắc chắn muốn xóa hình ảnh này?') || !beginMediaWrite())return;
    setDeletingImageId(mediaId);
    try{
      const current=hotel.mediaAssets||[],deleted=current.find(asset=>asset.id===mediaId);
      await hotelApi.deleteMedia(mediaId);
      const remaining=removeMedia(current,mediaId);
      setHotel(previous=>previous?.id===hotel.id?{...previous,mediaAssets:removeMedia(previous.mediaAssets||[],mediaId)}:previous);
      if(deleted?.isThumbnail && remaining.length>0){
        try{
          const ack=await hotelApi.setThumbnail(remaining[0].id,{targetId:hotelId,targetType:'HOTEL'});
          setHotel(previous=>previous?.id===hotel.id?{...previous,mediaAssets:selectMedia(previous.mediaAssets||[],ack)}:previous);
        }catch(error){failMediaWrite(error,'Ảnh đã được xóa; chưa thể xác nhận ảnh đại diện mới. ');return;}
      }
      setSuccessMessage('Đã xóa hình ảnh thành công!');
    }catch(error){failMediaWrite(error);}
    finally{setDeletingImageId(null);finishMediaWrite();}
  };

  const handleSetThumbnail = async (mediaId:string) => {
    if(!hotel || contentWritePending.current || mediaReloadRequired)return;
    if(!confirm('Bạn có muốn đặt hình ảnh này làm ảnh đại diện?') || !beginMediaWrite())return;
    try{
      const ack=await hotelApi.setThumbnail(mediaId,{targetId:hotelId,targetType:'HOTEL'});
      setHotel(previous=>previous?.id===hotel.id?{...previous,mediaAssets:selectMedia(previous.mediaAssets||[],ack)}:previous);
      setSuccessMessage('Đã đặt ảnh đại diện mới!');
    }catch(error){failMediaWrite(error);}
    finally{finishMediaWrite();}
  };

  const handleEdit = () => {
    if (!hotel || contentWritePending.current) return;
    
    // Find city name from cityId
    const selectedCity = cities.find(c => c.id === hotel.cityId);
    const cityName = selectedCity?.name || hotel.city?.name || hotel.address?.city || '';
    const amenities = (hotel.amenityCategories || hotel.amenities || []).map((cat) => ({
      title: cat.title || '',
      items: (cat.items || []).map((i) => i.title || '')
    }));
    
    setFormData({
      name: hotel.name || '',
      description: hotel.description || '',
      starRating: hotel.starRating || 0,
      cityId: hotel.cityId || '',
      contactEmail: hotel.contactEmail || '',
      contactPhone: hotel.contactPhone || '',
      address: {
        street: hotel.address?.street || '',
        city: cityName,
        country: hotel.address?.country || '',
      }
    });
    setCityInput(cityName);
    setCitySelected(true);
    setShowEditModal(true);
  };

  const setAmenityCategoryTitle = (index: number, title: string) => {
    setAmenityForm(prev => prev.map((c, idx) => idx === index ? { ...c, title } : c));
  };

  const handleEditAmenities = () => {
    if (!hotel || contentWritePending.current) return;
    const amenities = (hotel.amenityCategories || hotel.amenities || []).map((cat) => ({
      title: cat.title || '',
      items: (cat.items || []).map((i) => i.title || '')
    }));
    setAmenityForm(amenities.length ? amenities : [{ title: '', items: [''] }]);
    setAmenityError(null);
    setShowAmenityModal(true);
  };

  const handleEditPolicies = () => {
    if (!hotel || contentWritePending.current) return;
    const policies = (hotel.policies || []).map((p) => ({
      category: p.category || p.title || '',
      content: p.content || '',
    }));
    setPolicyForm(policies.length ? policies : [{ category: '', content: '' }]);
    setPolicyError(null);
    setShowPolicyModal(true);
  };

  const handleEditQuestions = () => {
    if (!hotel || contentWritePending.current) return;
    const faqs = (hotel.faqs || []).map((q) => ({
      question: q.question || '',
      answer: q.answer || '',
    }));
    setQuestionForm(faqs.length ? faqs : [{ question: '', answer: '' }]);
    setQuestionError(null);
    setShowQuestionModal(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if(contentWritePending.current)return;
    
    // Validation
    if (!formData.name.trim()) {
      alert('Tên khách sạn không được để trống');
      return;
    }
    if (formData.name.length < 3 || formData.name.length > 200) {
      alert('Tên khách sạn phải từ 3-200 ký tự');
      return;
    }
    if (!formData.description.trim()) {
      alert('Mô tả không được để trống');
      return;
    }
    if (formData.description.length < 10) {
      alert('Mô tả phải ít nhất 10 ký tự');
      return;
    }
    if (formData.starRating < 1 || formData.starRating > 5) {
      alert('Xếp hạng sao phải từ 1-5');
      return;
    }
    if (!formData.cityId) {
      alert('Vui lòng chọn thành phố');
      return;
    }
    if (!formData.address.street?.trim()) {
      alert('Địa chỉ đường không được để trống');
      return;
    }
    if (!formData.address.city?.trim()) {
      alert('Thành phố không được để trống');
      return;
    }
    if (!formData.address.country?.trim()) {
      alert('Quốc gia không được để trống');
      return;
    }
    if (formData.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.contactEmail)) {
      alert('Email không hợp lệ');
      return;
    }
    if (formData.contactPhone && !/^\+?[0-9]{7,15}$/.test(formData.contactPhone.replace(/[\s-]/g, ''))) {
      alert('Số điện thoại phải có 7-15 chữ số');
      return;
    }

    setEditLoading(true);
    setError(null);

    try {
      const updated = await hotelApi.updateHotel(hotelId, {
        name: formData.name,
        description: formData.description,
        starRating: formData.starRating,
        cityId: formData.cityId,
        address: formData.address,
        contactEmail: formData.contactEmail,
        contactPhone: formData.contactPhone,
      });

      setHotel(updated);
      setShowEditModal(false);
      setSuccessMessage('Đã cập nhật thông tin khách sạn thành công!');
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: unknown) {
      setError(errorMessage(err) || 'Không thể cập nhật thông tin');
    } finally {
      setEditLoading(false);
    }
  };

  const handleSaveAmenities = async () => {
    if (!hotel || contentWritePending.current) return;
    contentWritePending.current=true;


    setAmenitySaving(true);
    setAmenityError(null);

    try {
    const amenities = amenityForm.map(category => ({title: category.title,
      amenities: category.items.map(title => ({title}))}));

      const updated = await hotelApi.updateAmenities(hotelId, amenities);

      setHotel(updated);
      setShowAmenityModal(false);
      setSuccessMessage('Đã cập nhật tiện ích thành công!');
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: unknown) {
      setAmenityError(errorMessage(err) || 'Không thể cập nhật tiện ích');
    } finally {
      contentWritePending.current=false;
      setAmenitySaving(false);
    }
  };

  const handleSavePolicies = async () => {
    if (!hotel || contentWritePending.current) return;
    contentWritePending.current=true;

    setPolicySaving(true);
    setPolicyError(null);

    try {
      const updated = await hotelApi.updatePolicies(hotelId, policyForm);

      setHotel(updated);
      setShowPolicyModal(false);
      setSuccessMessage('Đã cập nhật chính sách thành công!');
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: unknown) {
      setPolicyError(errorMessage(err) || 'Không thể cập nhật chính sách');
    } finally {
      contentWritePending.current=false;
      setPolicySaving(false);
    }
  };

  const handleSaveQuestions = async () => {
    if (!hotel || contentWritePending.current) return;
    contentWritePending.current=true;

    setQuestionSaving(true);
    setQuestionError(null);

    try {
      const updated = await hotelApi.updateQuestions(hotelId, questionForm);

      setHotel(updated);
      setShowQuestionModal(false);
      setSuccessMessage('Đã cập nhật FAQ thành công!');
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: unknown) {
      setQuestionError(errorMessage(err) || 'Không thể cập nhật FAQ');
    } finally {
      contentWritePending.current=false;
      setQuestionSaving(false);
    }
  };

  const recoverFromStatusChange = async (message: string) => {
    const token = getAccessToken();
    if (token && hotel) await hotelApi.getHotelPreview(hotel.id, token).then(setHotel, () => undefined);
    await loadVerificationDocuments();
    setDocError(message);
  };

  const handleSaveDocuments = async (e: React.FormEvent) => {
    e.preventDefault();
    if(contentWritePending.current)return;
    if (!hotel) return;
    setDocSaving(true);
    setDocError(null);

    let numbersSaved = false;
    try {
      const token = getAccessToken();
      if (!token) throw new Error('Vui lòng đăng nhập để xem khách sạn.');
      if (hotel.approvedStatus === 'APPROVED') {
        // An approved hotel stays public on its verified values until an admin reviews the request.
        const form = {
          businessLicenseNumber: docForm.businessLicenseNumber.trim(), taxId: docForm.taxId.trim(),
          operationLicenseNumber: docForm.operationLicenseNumber.trim(), ownerIdentityNumber: docForm.ownerIdentityNumber.trim(),
        };
        const files = { businessLicense: newBusinessLicenseFile, operationLicense: newOperationLicenseFile,
          ownerIdentityFront: newOwnerIdentityFrontFile, ownerIdentityBack: newOwnerIdentityBackFile };
        const hasFile = Object.values(files).some(Boolean);
        const unchanged = (Object.keys(form) as (keyof typeof form)[]).every(k => form[k] === (verificationDocs?.[k] || ''));
        const keys = Object.keys(form) as (keyof typeof form)[];
        if (keys.some(k => !form[k] && !!verificationDocs?.[k])) {
          setDocError('Không thể xóa trống thông tin đã được duyệt. Hãy liên hệ quản trị viên để gỡ bỏ giá trị.');
          return;
        }
        if (!hasFile && unchanged) {
          setDocError('Bạn chưa thay đổi thông tin hoặc giấy tờ nào để gửi yêu cầu.');
          return;
        }
        const request = new FormData();
        Object.entries(form).forEach(([k, v]) => request.append(k, v));
        Object.entries(files).forEach(([k, f]) => { if (f) request.append(k, f); });
        try {
          await hotelApi.proposeLegalChange(hotel.id, request);
        } catch (err: unknown) {
          if (err instanceof ApiRequestError && err.status === 409) {
            await recoverFromStatusChange('Trạng thái khách sạn đã thay đổi nên yêu cầu chưa được gửi. Vui lòng kiểm tra lại và gửi lại.');
          } else {
            setDocError(errorMessage(err) || 'Không thể gửi yêu cầu thay đổi giấy tờ.');
          }
          return;
        }
        setNewBusinessLicenseFile(null);
        setNewOperationLicenseFile(null);
        setNewOwnerIdentityFrontFile(null);
        setNewOwnerIdentityBackFile(null);
        setShowDocModal(false);
        setSuccessMessage('Đã gửi yêu cầu thay đổi giấy tờ. Thông tin hiện tại vẫn được áp dụng cho đến khi quản trị viên duyệt.');
        setTimeout(() => setSuccessMessage(null), 5000);
        await loadVerificationDocuments();
        return;
      }
      // 1. Update legal numbers
      await hotelApi.updateHotel(hotel.id, {
        name: hotel.name,
        description: hotel.description || '',
        starRating: hotel.starRating || 0,
        cityId: hotel.cityId,
        address: hotel.address,
        contactEmail: hotel.contactEmail,
        contactPhone: hotel.contactPhone,
        businessLicenseNumber: docForm.businessLicenseNumber.trim(),
        taxId: docForm.taxId.trim(),
        operationLicenseNumber: docForm.operationLicenseNumber.trim(),
        ownerIdentityNumber: docForm.ownerIdentityNumber.trim(),
      });

      numbersSaved = true;
      // 2. Upload files if any selected
      if (newBusinessLicenseFile || newOperationLicenseFile || newOwnerIdentityFrontFile || newOwnerIdentityBackFile) {
        const formData = new FormData();
        if (newBusinessLicenseFile) formData.append('businessLicense', newBusinessLicenseFile);
        if (newOperationLicenseFile) formData.append('operationLicense', newOperationLicenseFile);
        if (newOwnerIdentityFrontFile) formData.append('ownerIdentityFront', newOwnerIdentityFrontFile);
        if (newOwnerIdentityBackFile) formData.append('ownerIdentityBack', newOwnerIdentityBackFile);

        await hotelApi.uploadHotelDocuments(hotel.id, formData);
      }

      setNewBusinessLicenseFile(null);
      setNewOperationLicenseFile(null);
      setNewOwnerIdentityFrontFile(null);
      setNewOwnerIdentityBackFile(null);
      setShowDocModal(false);

      setVerificationDocs(null);
      setVerificationDocsError('Hồ sơ đã cập nhật nhưng chưa tải lại được. Vui lòng thử lại.');

      setSuccessMessage('Đã cập nhật hồ sơ. Kiểm tra trạng thái hiện tại trước khi gửi duyệt.');
      setTimeout(() => setSuccessMessage(null), 5000);

      // A successful write remains successful if the separate preview refresh is unavailable.
      const updatedHotel=await hotelApi.getHotelPreview(hotel.id,token);
      setHotel(updatedHotel);
      await loadVerificationDocuments();
    } catch (err: unknown) {
      const reviewRequired = (err instanceof ApiRequestError && err.code === 'LEGAL_CHANGE_REVIEW_REQUIRED')
        || (numbersSaved && err instanceof DocumentApiError && err.status === 409);
      if (reviewRequired) {
        await recoverFromStatusChange(numbersSaved
          ? 'Trạng thái khách sạn đã thay đổi: số liệu đã lưu nhưng tệp chưa được lưu. Vui lòng gửi lại tệp.'
          : 'Trạng thái khách sạn đã thay đổi nên chưa có gì được lưu. Vui lòng kiểm tra lại và gửi lại.');
        return;
      }
      setVerificationDocs(null);
      setVerificationDocsError('Không thể xác nhận hồ sơ sau cập nhật. Vui lòng tải lại.');
      setDocError(errorMessage(err) || 'Có lỗi xảy ra khi cập nhật tài liệu.');
    } finally {
      setDocSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F9F9F9]">
        <HostMenu />
        <div className="ml-[280px] flex items-center justify-center min-h-screen text-[#2B3037]">
          Đang tải...
        </div>
      </div>
    );
  }

  if (error || !hotel) {
    return (
      <div className="min-h-screen bg-[#F9F9F9]">
        <HostMenu />
        <div className="ml-[280px] flex items-center justify-center min-h-screen">
          <div className="text-center">
            <p className="text-red-600 text-lg">{error || "Không tìm thấy khách sạn"}</p>
            <button
              onClick={() => router.push("/host/hotels")}
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#0057FF] hover:gap-3 transition"
            >
              ← Quay lại danh sách
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F9F9F9]">
      <HostMenu />

      <main className="ml-[280px]">
        {/* Content */}
        <div className="bg-[#F8FAFC]">
          <nav className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-[#E5E7EB]">
            <div className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 flex items-center gap-2 overflow-x-auto py-3">
              {sectionList.map((section) => (
                <button
                  key={section.id}
                  onClick={() => handleScrollTo(section.id)}
                  className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activeSection === section.id
                      ? "bg-[#0F172A] text-white shadow"
                      : "text-[#4B5563] hover:text-[#0F172A] hover:bg-[#E5E7EB]"
                  }`}
                >
                  {section.label}
                </button>
              ))}
            </div>
          </nav>

          {/* Overview */}
          <section id="overview" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pt-8 pb-10">
            <div className="space-y-6">
              {/* Success Message */}
              {successMessage && (
                <div className="rounded-xl bg-[#D1F2E9] border border-[#0B6E4F] px-4 py-3 flex items-center gap-3">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="#0B6E4F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <p className="text-sm font-semibold text-[#0B6E4F]">{successMessage}</p>
                </div>
              )}

              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <h1 className="text-3xl font-bold text-[#0F172A]">{hotel.name}</h1>
                  <HotelAccommodationEditor hotel={hotel} onUpdated={async()=>{setHotel(await hotelApi.getHotelPreview(hotelId, getAccessToken()||""));}}/>
                  <p className="text-[#4B5563]">{formatAddress(hotel.address)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadgeClass(hotel.approvedStatus)}`}>
                    {formatStatus(hotel.approvedStatus)}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      hotel.isActive ? "bg-[#E8FFF3] text-[#0F5132]" : "bg-[#FFE8E6] text-[#9C1F23]"
                    }`}
                  >
                    {hotel.isActive ? "Đang hoạt động" : "Tạm dừng"}
                  </span>
                </div>
              </div>

              {/* Draft Alert Banner */}
              {hotel.approvedStatus === "DRAFT" && (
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
                        Khách sạn chưa được gửi để quản trị viên duyệt. Vui lòng đảm bảo bạn đã tải lên đầy đủ giấy tờ pháp lý và ảnh đại diện trước khi gửi duyệt.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                    <button
                      type="button"
                      onClick={handleDeleteDraftClick}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 hover:border-red-300"
                    >
                      Xóa nháp
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitApprovalClick}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0057FF] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0046CC]"
                    >
                      Gửi duyệt ngay
                    </button>
                  </div>
                </div>
              )}

              {/* Rejection Alert Banner */}
              {hotel.approvedStatus === "REJECTED" && (
                <div className="rounded-2xl bg-[#FFE8E6] border border-[#9C1F23]/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                  <div className="flex items-start gap-3.5">
                    <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#9C1F23]/10 flex items-center justify-center text-[#9C1F23] mt-0.5">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-[#9C1F23]">Hồ sơ khách sạn đã bị từ chối</h4>
                      <p className="mt-1 text-xs text-[#9C1F23]/90 leading-relaxed">
                        <span className="font-semibold">Lý do: </span>
                        {verificationDocs?.rejectionReason || "Vui lòng kiểm tra lại tính chính xác và tải lại ảnh/scan rõ nét."}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDocModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#9C1F23] bg-white px-3 py-2 text-xs font-semibold text-[#9C1F23] transition hover:bg-[#9C1F23] hover:text-white"
                    >
                      Tải lại giấy tờ
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitApprovalClick}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0057FF] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0046CC]"
                    >
                      Gửi duyệt lại
                    </button>
                  </div>
                </div>
              )}

              {/* Pending Notice Banner */}
              {hotel.approvedStatus === "PENDING" && (
                <div className="rounded-xl bg-[#FFF3D5] border border-[#A65628]/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-9 h-9 rounded-full bg-[#A65628]/10 flex items-center justify-center text-[#A65628] mt-0.5">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-[#A65628]">Hồ sơ đang trong quá trình xét duyệt</h4>
                      <p className="mt-0.5 text-xs text-[#A65628]/90 leading-relaxed">
                        CheckInn đang thẩm định hồ sơ của bạn. Bạn vẫn có thể cập nhật hoặc bổ sung tài liệu trước khi phê duyệt.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDocModal(true)}
                    className="flex-shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-[#A65628] bg-white px-3 py-1.5 text-xs font-semibold text-[#A65628] transition hover:bg-[#A65628] hover:text-white"
                  >
                    Bổ sung giấy tờ
                  </button>
                </div>
              )}

              {/* Stats */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 shadow-[0_12px_28px_rgba(0,0,0,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Đánh giá</p>
                  <div className="mt-2 flex items-center gap-2">
                    <p className="text-2xl font-semibold text-[#1F2226]">{hotel.starRating || 0}</p>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="text-[#FFA500]" xmlns="http://www.w3.org/2000/svg">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                  </div>
                </div>
                <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 shadow-[0_12px_28px_rgba(0,0,0,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Giá thấp nhất</p>
                  <p className="mt-2 text-2xl font-semibold text-[#1F2226]">{formatPrice(hotel.lowestPrice)}</p>
                </div>
                <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 shadow-[0_12px_28px_rgba(0,0,0,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Số lượng phòng</p>
                  <p className="mt-2 text-2xl font-semibold text-[#1F2226]">
                    {hotel.roomTypes?.reduce((sum, rt) => sum + (rt.totalRooms || 0), 0) || 0}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E8E9F1] bg-white p-5 shadow-[0_12px_28px_rgba(0,0,0,0.08)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8B94A4]">Loại phòng</p>
                  <p className="mt-2 text-2xl font-semibold text-[#1F2226]">{hotel.roomTypes?.length || 0}</p>
                </div>
              </div>

              {/* Description */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <h3 className="text-lg font-semibold text-[#0F172A] mb-3">Mô tả khách sạn</h3>
                <p className="text-[#4B5563] leading-relaxed">{hotel.description || "Chưa có mô tả"}</p>
              </div>

              {/* Contact Information */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-6">
                <h3 className="text-lg font-semibold text-[#0F172A] mb-3">Thông tin liên lạc</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#EEF2FF] flex items-center justify-center">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M3 8L10.89 13.26C11.2187 13.4793 11.6049 13.5963 12 13.5963C12.3951 13.5963 12.7813 13.4793 13.11 13.26L21 8M5 19H19C19.5304 19 20.0391 18.7893 20.4142 18.4142C20.7893 18.0391 21 17.5304 21 17V7C21 6.46957 20.7893 5.96086 20.4142 5.58579C20.0391 5.21071 19.5304 5 19 5H5C4.46957 5 3.96086 5.21071 3.58579 5.58579C3.21071 5.96086 3 6.46957 3 7V17C3 17.5304 3.21071 18.0391 3.58579 18.4142C3.96086 18.7893 4.46957 19 5 19Z" stroke="#4F46E5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs text-[#6B7280] mb-1">Email</p>
                      <p className="text-sm font-semibold text-[#0F172A]">{hotel.contactEmail || "Chưa cập nhật"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#ECFDF5] flex items-center justify-center">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M3 5C3 3.89543 3.89543 3 5 3H8.27924C8.70967 3 9.09181 3.27543 9.22792 3.68377L10.7257 8.17721C10.8831 8.64932 10.6694 9.16531 10.2243 9.38787L7.96701 10.5165C9.06925 12.9612 11.0388 14.9308 13.4835 16.033L14.6121 13.7757C14.8347 13.3306 15.3507 13.1169 15.8228 13.2743L20.3162 14.7721C20.7246 14.9082 21 15.2903 21 15.7208V19C21 20.1046 20.1046 21 19 21H18C9.71573 21 3 14.2843 3 6V5Z" stroke="#10B981" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs text-[#6B7280] mb-1">Số điện thoại</p>
                      <p className="text-sm font-semibold text-[#0F172A]">{hotel.contactPhone || "Chưa cập nhật"}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-3">
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={handleEdit}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#0057FF] px-4 py-2 text-sm font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M11 4H4C3.44772 4 3 4.44772 3 5V20C3 20.5523 3.44772 21 4 21H19C19.5523 21 20 20.5523 20 20V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M17.378 2.61799C17.7231 2.27287 18.2769 2.27287 18.622 2.61799L21.382 5.378C21.7271 5.72312 21.7271 6.27688 21.382 6.622L11 17H8V14L17.378 2.61799Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Chỉnh sửa thông tin
                  </button>
                  <button
                    onClick={handleToggleActive}
                    disabled={toggling}
                    className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed ${
                      hotel.isActive
                        ? "border-[#DC2626] text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                        : "border-[#10B981] text-[#10B981] hover:bg-[#10B981] hover:text-white"
                    }`}
                  >
                    {toggling ? (
                      <>
                        <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Đang xử lý...
                      </>
                    ) : hotel.isActive ? (
                      <>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M18.364 18.364C21.8787 14.8492 21.8787 9.15076 18.364 5.63604C14.8492 2.12132 9.15076 2.12132 5.63604 5.63604M18.364 18.364C14.8492 21.8787 9.15076 21.8787 5.63604 18.364C2.12132 14.8492 2.12132 9.15076 5.63604 5.63604M18.364 18.364L5.63604 5.63604" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Tắt hoạt động
                      </>
                    ) : (
                      <>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        Kích hoạt
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => router.push("/host/hotels")}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#E8E9F1] px-4 py-2 text-sm font-semibold text-[#383E48] transition hover:bg-[#E8E9F1]"
                  >
                    ← Quay lại
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Documents Section */}
          <section id="documents" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pb-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-[#0F172A]">Giấy tờ pháp lý</h2>
              <button
                type="button"
                disabled={documentsLoading || !!verificationDocsError}
                onClick={() => setShowDocModal(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M11 4H4C3.44772 4 3 4.44772 3 5V20C3 20.5523 3.44772 21 4 21H19C19.5523 21 20 20.5523 20 20V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M17.378 2.61799C17.7231 2.27287 18.2769 2.27287 18.622 2.61799L21.382 5.378C21.7271 5.72312 21.7271 6.27688 21.382 6.622L11 17H8V14L17.378 2.61799Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Chỉnh sửa
              </button>
            </div>

            {(() => {
              const open = legalChanges.find(c => c.status === 'PENDING');
              const lastRejected = !open ? legalChanges.filter(c => c.status === 'REJECTED').sort((a, b) => (b.decidedAt || b.createdAt).localeCompare(a.decidedAt || a.createdAt))[0] : undefined;
              if (open) return <div role="status" className="mb-4 rounded-xl border border-[#A65628]/20 bg-[#FFF3D5] p-4 text-sm text-[#A65628]">
                Yêu cầu thay đổi giấy tờ đang chờ quản trị viên duyệt (gửi lúc {new Date(open.createdAt).toLocaleString('vi-VN')}). Thông tin bên dưới vẫn là thông tin đã được duyệt.
              </div>;
              if (lastRejected) return <div role="alert" className="mb-4 rounded-xl border border-[#9C1F23]/20 bg-[#FFE8E6] p-4 text-sm text-[#9C1F23]">
                Yêu cầu thay đổi giấy tờ gần nhất đã bị từ chối{lastRejected.reason ? `: ${lastRejected.reason}` : '.'}
              </div>;
              return null;
            })()}
            <VerificationDocumentBoundary loading={documentsLoading} error={verificationDocsError} onRetry={()=>void loadVerificationDocuments()}>
            <div className="space-y-4">
              {/* Thông tin đăng ký */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                <h3 className="text-base font-semibold text-[#0F172A] mb-4">Thông tin đăng ký</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <p className="text-xs text-[#6B7280] mb-1">Số đăng ký kinh doanh</p>
                    <p className="text-sm font-semibold text-[#0F172A]">{verificationDocs?.businessLicenseNumber || 'Chưa cập nhật'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] mb-1">Mã số thuế</p>
                    <p className="text-sm font-semibold text-[#0F172A]">{verificationDocs?.taxId || 'Chưa cập nhật'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] mb-1">Giấy phép con (PCCC/ANTT)</p>
                    <p className="text-sm font-semibold text-[#0F172A]">{verificationDocs?.operationLicenseNumber || 'Không có'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] mb-1">CCCD/Hộ chiếu chủ khách sạn</p>
                    <p className="text-sm font-semibold text-[#0F172A]">{verificationDocs?.ownerIdentityNumber || 'Chưa cập nhật'}</p>
                  </div>
                </div>
              </div>

              {/* Tài liệu xác thực */}
              <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                <h3 className="text-base font-semibold text-[#0F172A] mb-4">Hình ảnh tài liệu đính kèm</h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {/* Card 1: GPKD */}
                  <div className="rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shadow-xs hover:border-[#CBD5E1] transition">
                    <div className="p-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">Giấy phép kinh doanh</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${verificationDocs?.businessLicenseUrl ? "bg-[#D1F2E9] text-[#0B6E4F]" : "bg-[#FFE8E6] text-[#9C1F23]"}`}>
                        {verificationDocs?.businessLicenseUrl ? "Đã tải lên" : "Chưa có"}
                      </span>
                    </div>
                    <div className="aspect-[4/3] bg-[#F8FAFC] relative flex items-center justify-center overflow-hidden">
                      {verificationDocs?.businessLicenseUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ title: "Giấy phép kinh doanh", url: verificationDocs.businessLicenseUrl! })}
                          className="w-full h-full cursor-pointer group relative block"
                        >
                          <img
                            src={verificationDocs.businessLicenseUrl}
                            alt="Giấy phép kinh doanh"
                            className="w-full h-full object-cover transition group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-semibold gap-1">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                              <line x1="11" y1="8" x2="11" y2="14" />
                              <line x1="8" y1="11" x2="14" y2="11" />
                            </svg>
                            Phóng to
                          </div>
                        </button>
                      ) : (
                        <div className="text-center p-4">
                          <svg className="mx-auto w-8 h-8 text-[#9CA3AF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                          </svg>
                          <p className="mt-1 text-xs text-[#9CA3AF]">Chưa tải ảnh</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 2: GP PCCC */}
                  <div className="rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shadow-xs hover:border-[#CBD5E1] transition">
                    <div className="p-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">GP PCCC / ANTT</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${verificationDocs?.operationLicenseUrl ? "bg-[#D1F2E9] text-[#0B6E4F]" : "bg-[#E8E9F1] text-[#6B7280]"}`}>
                        {verificationDocs?.operationLicenseUrl ? "Đã tải lên" : "Tùy chọn"}
                      </span>
                    </div>
                    <div className="aspect-[4/3] bg-[#F8FAFC] relative flex items-center justify-center overflow-hidden">
                      {verificationDocs?.operationLicenseUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ title: "Giấy phép hoạt động / PCCC", url: verificationDocs.operationLicenseUrl! })}
                          className="w-full h-full cursor-pointer group relative block"
                        >
                          <img
                            src={verificationDocs.operationLicenseUrl}
                            alt="Giấy phép con"
                            className="w-full h-full object-cover transition group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-semibold gap-1">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                              <line x1="11" y1="8" x2="11" y2="14" />
                              <line x1="8" y1="11" x2="14" y2="11" />
                            </svg>
                            Phóng to
                          </div>
                        </button>
                      ) : (
                        <div className="text-center p-4">
                          <svg className="mx-auto w-8 h-8 text-[#9CA3AF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                          </svg>
                          <p className="mt-1 text-xs text-[#9CA3AF]">Chưa tải ảnh</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 3: CCCD Mặt trước */}
                  <div className="rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shadow-xs hover:border-[#CBD5E1] transition">
                    <div className="p-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">CCCD mặt trước</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${verificationDocs?.ownerIdentityFrontUrl ? "bg-[#D1F2E9] text-[#0B6E4F]" : "bg-[#FFE8E6] text-[#9C1F23]"}`}>
                        {verificationDocs?.ownerIdentityFrontUrl ? "Đã tải lên" : "Chưa có"}
                      </span>
                    </div>
                    <div className="aspect-[4/3] bg-[#F8FAFC] relative flex items-center justify-center overflow-hidden">
                      {verificationDocs?.ownerIdentityFrontUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ title: "CCCD Mặt trước", url: verificationDocs.ownerIdentityFrontUrl! })}
                          className="w-full h-full cursor-pointer group relative block"
                        >
                          <img
                            src={verificationDocs.ownerIdentityFrontUrl}
                            alt="CCCD Mặt trước"
                            className="w-full h-full object-cover transition group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-semibold gap-1">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                              <line x1="11" y1="8" x2="11" y2="14" />
                              <line x1="8" y1="11" x2="14" y2="11" />
                            </svg>
                            Phóng to
                          </div>
                        </button>
                      ) : (
                        <div className="text-center p-4">
                          <svg className="mx-auto w-8 h-8 text-[#9CA3AF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                          </svg>
                          <p className="mt-1 text-xs text-[#9CA3AF]">Chưa tải ảnh</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 4: CCCD Mặt sau */}
                  <div className="rounded-xl border border-[#E5E7EB] bg-white overflow-hidden shadow-xs hover:border-[#CBD5E1] transition">
                    <div className="p-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">CCCD mặt sau</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${verificationDocs?.ownerIdentityBackUrl ? "bg-[#D1F2E9] text-[#0B6E4F]" : "bg-[#FFE8E6] text-[#9C1F23]"}`}>
                        {verificationDocs?.ownerIdentityBackUrl ? "Đã tải lên" : "Chưa có"}
                      </span>
                    </div>
                    <div className="aspect-[4/3] bg-[#F8FAFC] relative flex items-center justify-center overflow-hidden">
                      {verificationDocs?.ownerIdentityBackUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ title: "CCCD Mặt sau", url: verificationDocs.ownerIdentityBackUrl! })}
                          className="w-full h-full cursor-pointer group relative block"
                        >
                          <img
                            src={verificationDocs.ownerIdentityBackUrl}
                            alt="CCCD Mặt sau"
                            className="w-full h-full object-cover transition group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-semibold gap-1">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <circle cx="11" cy="11" r="8" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                              <line x1="11" y1="8" x2="11" y2="14" />
                              <line x1="8" y1="11" x2="14" y2="11" />
                            </svg>
                            Phóng to
                          </div>
                        </button>
                      ) : (
                        <div className="text-center p-4">
                          <svg className="mx-auto w-8 h-8 text-[#9CA3AF]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                          </svg>
                          <p className="mt-1 text-xs text-[#9CA3AF]">Chưa tải ảnh</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            </VerificationDocumentBoundary>
          </section>

          {/* Photos */}
          <section id="photos" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pb-10">
            <MediaWriteNotice message={mediaError} needsReload={mediaReloadRequired} loading={mediaBusy} onReload={refreshMedia}/>
            <fieldset disabled={mediaBusy || mediaReloadRequired || editLoading || docSaving || toggling || lifecycleSaving || amenitySaving || policySaving || questionSaving} className="contents">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-[#0F172A]">Hình ảnh</h2>
              <div className="flex items-center gap-3">
                <span className="text-sm text-[#6B7280]">{heroImages.length} hình ảnh</span>
                <label className="inline-flex items-center gap-2 rounded-lg border border-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#10B981] transition hover:bg-[#10B981] hover:text-white cursor-pointer">
                  {uploading ? (
                    <>
                      <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Đang tải...
                    </>
                  ) : (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      Thêm hình ảnh
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadImage}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
            <div className="relative">
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                <div className="md:col-span-2 lg:col-span-2 lg:row-span-2 h-full relative group">
                  <img
                    src={primaryImage}
                    alt={hotel.name}
                    className="h-[420px] w-full object-cover rounded-2xl shadow-sm"
                  />
                  {heroImages[0] && (
                    <>
                      {heroImages[0].isThumbnail && (
                        <span className="absolute top-3 left-3 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-lg">
                          Ảnh đại diện
                        </span>
                      )}
                      {heroImages[0].id && (
                        <div className="absolute top-3 right-3 flex gap-2 opacity-0 group-hover:opacity-100 transition">
                          {!heroImages[0].isThumbnail && (
                            <button
                              onClick={() => handleSetThumbnail(heroImages[0].id)}
                              className="rounded-full bg-blue-600 p-2 text-white shadow-lg hover:bg-blue-700"
                              title="Đặt làm ảnh đại diện"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteImage(heroImages[0].id)}
                            disabled={deletingImageId === heroImages[0].id}
                            className="rounded-full bg-red-600 p-2 text-white shadow-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Xóa hình ảnh"
                          >
                            {deletingImageId === heroImages[0].id ? (
                              <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                              </svg>
                            ) : (
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {visibleSecondaryImages.map((img) => (
                  <div key={img.id || img.url} className="relative group">
                    <img
                      src={img.url}
                      alt={hotel.name}
                      className="h-48 w-full object-cover rounded-2xl shadow-sm"
                    />
                    {img.isThumbnail && (
                      <span className="absolute top-3 left-3 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white shadow-lg">
                        Ảnh đại diện
                      </span>
                    )}
                    {img.id && (
                      <div className="absolute top-3 right-3 flex gap-2 opacity-0 group-hover:opacity-100 transition">
                        {!img.isThumbnail && (
                          <button
                            onClick={() => handleSetThumbnail(img.id)}
                            className="rounded-full bg-blue-600 p-1.5 text-white shadow-lg hover:bg-blue-700"
                            title="Đặt làm ảnh đại diện"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteImage(img.id)}
                          disabled={deletingImageId === img.id}
                          className="rounded-full bg-red-600 p-1.5 text-white shadow-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
                          title="Xóa hình ảnh"
                        >
                          {deletingImageId === img.id ? (
                            <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                          ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ))}

                {visibleSecondaryImages.length === 0 && heroImages.length <= 1 && (
                  <div className="h-48 w-full rounded-2xl bg-[#E5E7EB] flex items-center justify-center text-[#6B7280]">
                    Chưa có hình ảnh khác
                  </div>
                )}
              </div>

              {heroImages.length > 5 && !showAllImages && (
                <button
                  className="absolute bottom-4 right-4 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-[#0F172A] shadow hover:bg-white"
                  onClick={() => setShowAllImages(true)}
                >
                  Xem tất cả {heroImages.length} hình ảnh
                </button>
              )}

              {showAllImages && heroImages.length > 5 && (
                <div className="mt-4 flex justify-end">
                  <button
                    className="rounded-full bg-[#0F172A] px-4 py-2 text-sm font-semibold text-white shadow hover:bg-[#111827]"
                    onClick={() => setShowAllImages(false)}
                  >
                    Thu gọn
                  </button>
                </div>
              )}
            </div>
            </fieldset>
          </section>

          {/* Rooms */}
          <section id="rooms" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pb-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-[#0F172A]">Danh sách phòng</h2>
              <div className="flex items-center gap-3">
                <span className="text-sm text-[#6B7280]">{hotel.roomTypes?.length || 0} loại phòng</span>
                <button
                    onClick={() => router.push(`/host/hotels/${hotelId}/rooms/new`)}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#10B981] transition hover:bg-[#10B981] hover:text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Thêm phòng
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {!hotel.roomTypes || hotel.roomTypes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-white p-6 text-[#6B7280]">
                  Chưa có phòng nào
                </div>
              ) : (
                hotel.roomTypes.map((room) => {
                  const roomPrice = room.basePrice ?? room.pricePerNight ?? 0;
                  const roomImage = room.mediaAssets?.[0]?.url || "/placeholder-room.jpg";
                  const capacityText = room.capacity
                    ? `${room.capacity.adults} người lớn${room.capacity.children ? `, ${room.capacity.children} trẻ em` : ""}`
                    : "Tối đa 2 khách";
                  const roomAreaValue = room.roomSize ?? room.capacity?.roomSize;
                  const roomArea = roomAreaValue ? `${roomAreaValue} m²` : null;
                  const totalRooms = room.roomAmount ?? room.totalRooms;
                  const roomAmenities = (room.amenities && room.amenities.length > 0 ? room.amenities : flatAmenityList).slice(0, 4);

                  return (
                    <div
                      key={room.id}
                      className="grid gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm md:grid-cols-[280px_1.2fr_0.9fr_120px]"
                    >
                      <div className="relative h-48 md:h-52 w-full overflow-hidden rounded-xl">
                        <img src={roomImage} alt={room.name} className="h-full w-full object-cover" />
                        {totalRooms !== undefined && (
                          <span className="absolute top-3 right-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#DC2626] shadow">
                            {totalRooms} phòng
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-semibold text-[#0F172A]">{room.name}</h3>
                          {roomArea && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] px-2 py-1 text-xs text-[#374151]">
                              {roomArea}
                            </span>
                          )}
                          {room.isActive === false && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFE8E6] px-2 py-1 text-xs text-[#9C1F23] font-semibold">
                              Vô hiệu hóa
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-[#4B5563] flex items-center gap-2">
                          <span className="font-semibold">Sức chứa:</span>
                          <span>{capacityText}</span>
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs text-[#374151]">
                          <span className="font-semibold">Tiện ích:</span>
                          {roomAmenities.map((a) => (
                            <span key={a} className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] px-3 py-1">
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 text-sm text-[#4B5563]">
                        <p className="text-xs text-[#9CA3AF]">Giá/phòng/đêm</p>
                        <p className="text-2xl font-bold text-[#DC2626]">{formatPrice(Number(roomPrice))}</p>
                        <p className="text-[11px] text-[#9CA3AF]">Chưa bao gồm thuế & phí</p>
                      </div>

                      <div className="flex flex-col items-center justify-center">
                        <button
                          onClick={() => router.push(`/host/hotels/${hotelId}/rooms/${room.id}`)}
                          className="rounded-lg px-3 py-2 text-white font-semibold shadow transition bg-[#2563EB] hover:bg-[#1D4ED8] text-sm"
                        >
                          Chỉnh sửa
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Amenities */}
          <section id="amenities" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pb-10">
            <HotelAmenityMappings hotelId={hotelId} sourceKey={JSON.stringify(amenityCategories)}/>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-[#0F172A]">Tiện ích của khách sạn</h2>
              <button
                onClick={handleEditAmenities}
                className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M11 4H4C3.44772 4 3 4.44772 3 5V20C3 20.5523 3.44772 21 4 21H19C19.5523 21 20 20.5523 20 20V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M17.378 2.61799C17.7231 2.27287 18.2769 2.27287 18.622 2.61799L21.382 5.378C21.7271 5.72312 21.7271 6.27688 21.382 6.622L11 17H8V14L17.378 2.61799Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Chỉnh sửa
              </button>
            </div>
            <div className="space-y-4">
              {amenityCategories.length === 0 ? (
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                  <p className="text-[#6B7280]">Chưa có tiện ích nào</p>
                </div>
              ) : (
                amenityCategories.map((category, categoryIndex) => (
                  <div key={category.id || `category-${categoryIndex}`} className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                    <h3 className="text-base font-semibold text-[#0F172A] mb-3">{category.title}</h3>
                    {category.items && category.items.length > 0 ? (
                      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                        {category.items.map((item, itemIndex) => (
                          <div key={item.id || `item-${categoryIndex}-${itemIndex}`} className="flex items-center gap-2 text-sm text-[#374151]">
                            <span className="h-2 w-2 rounded-full bg-[#2563EB]"></span>
                            {item.title}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-[#6B7280]">Chưa có tiện ích trong danh mục này</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Policies */}
          <section id="policies" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pb-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-[#0F172A]">Chính sách</h2>
              <button
                onClick={handleEditPolicies}
                className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M11 4H4C3.44772 4 3 4.44772 3 5V20C3 20.5523 3.44772 21 4 21H19C19.5523 21 20 20.5523 20 20V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M17.378 2.61799C17.7231 2.27287 18.2769 2.27287 18.622 2.61799L21.382 5.378C21.7271 5.72312 21.7271 6.27688 21.382 6.622L11 17H8V14L17.378 2.61799Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Chỉnh sửa
              </button>
            </div>
            <div className="space-y-4">
              {hotel.policies && hotel.policies.length > 0 ? (
                hotel.policies.map((policy, index) => {
                  const policyLabel = policy.category || policy.title || 'Chính sách';
                  return (
                    <div key={index} className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm flex gap-3">
                      <PolicyIcon category={policyLabel} />
                      <div className="flex-1">
                        <h3 className="text-base font-semibold text-[#0F172A] mb-2">{policyLabel}</h3>
                        <p className="text-sm text-[#4B5563] leading-relaxed">{policy.content}</p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                  <p className="text-[#6B7280]">Chưa có chính sách nào</p>
                </div>
              )}
            </div>
          </section>

          {/* FAQs */}
          <section id="faqs" className="mx-auto max-w-5xl px-4 md:px-8 lg:px-12 pb-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-[#0F172A]">Câu hỏi thường gặp</h2>
              <button
                onClick={handleEditQuestions}
                className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M11 4H4C3.44772 4 3 4.44772 3 5V20C3 20.5523 3.44772 21 4 21H19C19.5523 21 20 20.5523 20 20V13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M17.378 2.61799C17.7231 2.27287 18.2769 2.27287 18.622 2.61799L21.382 5.378C21.7271 5.72312 21.7271 6.27688 21.382 6.622L11 17H8V14L17.378 2.61799Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Chỉnh sửa
              </button>
            </div>
            <div className="space-y-4">
              {hotel.faqs && hotel.faqs.length > 0 ? (
                hotel.faqs.map((faq, index) => (
                  <div key={index} className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                    <h3 className="text-base font-semibold text-[#0F172A] mb-2">{faq.question}</h3>
                    <p className="text-sm text-[#4B5563] leading-relaxed">{faq.answer}</p>
                  </div>
                ))
              ) : (
                <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
                  <p className="text-[#6B7280]">Chưa có câu hỏi nào</p>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Edit Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleSaveEdit}>
              {/* Modal Header */}
              <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-6 py-4 flex items-center justify-between">
                <h2 className="text-xl font-bold text-[#0F172A]">Chỉnh sửa thông tin khách sạn</h2>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="rounded-full p-2 hover:bg-[#F3F4F6] transition"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {/* Modal Body */}
              <div className="px-6 py-6 space-y-6">
                {/* Thông tin cơ bản */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">Thông tin cơ bản</h3>
                  
                  <div>
                    <label className="block text-sm font-semibold text-[#374151] mb-2">
                      Tên khách sạn <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({...formData, name: e.target.value})}
                      className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                      placeholder="Nhập tên khách sạn"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-[#374151] mb-2">
                      Mô tả <span className="text-red-600">*</span>
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(e) => setFormData({...formData, description: e.target.value})}
                      className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF] min-h-[100px]"
                      placeholder="Nhập mô tả về khách sạn"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#374151] mb-2">
                        Xếp hạng sao <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={formData.starRating}
                        onChange={(e) => setFormData({...formData, starRating: Number(e.target.value)})}
                        className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                        required
                      >
                        <option value="0">Chọn xếp hạng</option>
                        <option value="1">1 sao</option>
                        <option value="2">2 sao</option>
                        <option value="3">3 sao</option>
                        <option value="4">4 sao</option>
                        <option value="5">5 sao</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-[#374151] mb-2">
                        Thành phố <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={cityInput}
                          onChange={(e) => {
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
                                setFormData(prev => ({ ...prev, cityId: matched.id, address: {...prev.address, city: matched.name} }));
                                setCityInput(matched.name);
                              } else if (cityInput.trim()) {
                                setFormData(prev => ({ ...prev, cityId: '', address: {...prev.address, city: cityInput.trim()} }));
                              } else {
                                setCityInput('');
                                setFormData(prev => ({ ...prev, cityId: '', address: {...prev.address, city: ''} }));
                              }
                            }
                            setCitySelected(false);
                            setTimeout(() => setShowCitySuggestions(false), 200);
                          }}
                          className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                          placeholder="Nhập tên thành phố..."
                          required
                        />
                        {showCitySuggestions && filteredCities.length > 0 && (
                          <div className="absolute z-50 w-full mt-1 bg-white border border-[#E5E7EB] rounded-lg shadow-lg max-h-60 overflow-y-auto">
                            {filteredCities.map((city) => (
                              <button
                                type="button"
                                key={city.id}
                                onMouseDown={() => {
                                  setCityInput(city.name);
                                  setFormData((prev) => ({ ...prev, cityId: city.id, address: {...prev.address, city: city.name} }));
                                  setCitySelected(true);
                                  setShowCitySuggestions(false);
                                }}
                                className="flex w-full items-center justify-between px-4 py-2 text-left hover:bg-[#F7F8FA] transition"
                              >
                                <span className="font-semibold text-[#0F172A]">{city.name}</span>
                                {city.parentName && (
                                  <span className="text-sm text-[#6B7280]">{city.parentName}</span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Địa chỉ */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">Địa chỉ</h3>
                  
                  <div>
                    <label className="block text-sm font-semibold text-[#374151] mb-2">
                      Đường/Số nhà <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.address.street}
                      onChange={(e) => setFormData({...formData, address: {...formData.address, street: e.target.value}})}
                      className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                      placeholder="Nhập địa chỉ đường/số nhà"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#374151] mb-2">
                        Thành phố <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.address.city}
                        onChange={(e) => setFormData({...formData, address: {...formData.address, city: e.target.value}})}
                        className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                        placeholder="Nhập tên thành phố"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-[#374151] mb-2">
                        Quốc gia <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.address.country}
                        onChange={(e) => setFormData({...formData, address: {...formData.address, country: e.target.value}})}
                        className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                        placeholder="Nhập quốc gia"
                        required
                      />
                    </div>
                  </div>

                  {/* Thông tin liên lạc */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold text-[#0F172A]">Thông tin liên lạc</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-[#374151] mb-2">
                          Email
                        </label>
                        <input
                          type="email"
                          value={formData.contactEmail}
                          onChange={(e) => setFormData({...formData, contactEmail: e.target.value})}
                          className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                          placeholder="Nhập email liên hệ (không bắt buộc)"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-semibold text-[#374151] mb-2">
                          Số điện thoại
                        </label>
                        <input
                          type="tel"
                          value={formData.contactPhone}
                          onChange={(e) => setFormData({...formData, contactPhone: e.target.value})}
                          className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                          placeholder="Nhập số điện thoại (không bắt buộc)"
                        />
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Modal Footer */}
              <div className="sticky bottom-0 bg-white border-t border-[#E5E7EB] px-6 py-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  disabled={editLoading}
                  className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-[#374151] font-semibold hover:bg-[#F3F4F6] transition disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={editLoading}
                  className="px-4 py-2 rounded-lg bg-[#0057FF] text-white font-semibold hover:bg-[#0046CC] transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {editLoading ? (
                    <>
                      <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Đang lưu...
                    </>
                  ) : (
                    'Lưu thay đổi'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Amenities Edit Modal */}
      {showAmenityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#0F172A]">Chỉnh sửa tiện ích</h2>
              <button
                type="button"
                disabled={amenitySaving}
                aria-label="Đóng cửa sổ"
                onClick={() => setShowAmenityModal(false)}
                className="rounded-full p-2 hover:bg-[#F3F4F6] transition"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            <fieldset disabled={amenitySaving} className="contents">
            <div className="px-6 py-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-[#0F172A]">Danh mục tiện ích</h3>
                <button
                  type="button"
                  onClick={() => setAmenityForm(prev => [...prev, { title: '', items: [''] }])}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Thêm danh mục
                </button>
              </div>

              {amenityCategoryError && <p role="alert" className="mb-4 text-sm text-red-600">{amenityCategoryError}
                <button type="button" className="ml-3 underline" onClick={() => setAmenityCategoryRetry(value => value + 1)}>Thử tải lại danh mục tiện ích</button></p>}

              {loadingAmenityCategories && (
                <p className="text-sm text-[#6B7280]">Đang tải danh mục tiện ích sẵn có...</p>
              )}

              {amenityForm.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-white p-4 text-sm text-[#6B7280]">
                  Chưa có tiện ích. Nhấn &quot;Thêm danh mục&quot; để bắt đầu.
                </div>
              )}

              <div className="space-y-5">
                {amenityForm.map((cat, catIndex) => (
                  <div key={catIndex} className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
                    <div className="flex items-start gap-3">
                      <div className="flex-1 space-y-4">
                        {/* Category Title Section */}
                        <div className="space-y-2">
                          <label className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide">
                            Tên danh mục
                          </label>
                          <div className="flex items-center gap-3 relative">
                            <div className="flex-1 relative">
                              <input
                                type="text"
                                value={cat.title}
                                onFocus={() => availableAmenityCategories.length > 0 && setOpenAmenityPicker(catIndex)}
                                onBlur={() => {
                                  // Delay to allow onMouseDown to fire first
                                  setTimeout(() => setOpenAmenityPicker(null), 150);
                                }}
                                onChange={(e) => {
                                  const value = e.target.value;
                                  setAmenityForm(prev => prev.map((c, idx) => idx === catIndex ? { ...c, title: value } : c));
                                  // Show suggestions if user is typing and there are matches
                                  if (value && availableAmenityCategories.some(name => 
                                    name.toLowerCase().includes(value.toLowerCase())
                                  )) {
                                    setOpenAmenityPicker(catIndex);
                                  }
                                }}
                                className="w-full px-4 py-2 border-2 border-[#0057FF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF] font-medium text-[#0F172A] bg-[#F8FAFC]"
                                placeholder="Nhấn để chọn hoặc nhập danh mục"
                              />
                              {openAmenityPicker === catIndex && availableAmenityCategories.length > 0 && (() => {
                                const searchTerm = cat.title.toLowerCase();
                                const filtered = searchTerm 
                                  ? availableAmenityCategories.filter(name => 
                                      name.toLowerCase().includes(searchTerm)
                                    )
                                  : availableAmenityCategories;
                                
                                return filtered.length > 0 && (
                                  <div className="absolute z-10 w-full mt-1 max-h-48 overflow-y-auto rounded-lg border border-[#E5E7EB] bg-white shadow-lg">
                                    {filtered.map((name) => (
                                      <button
                                        key={`${catIndex}-${name}`}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          setAmenityCategoryTitle(catIndex, name);
                                          setOpenAmenityPicker(null);
                                        }}
                                        className="w-full text-left px-4 py-2 hover:bg-[#F3F4F6] transition text-sm font-medium"
                                      >
                                        {name}
                                      </button>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                            <button
                              type="button"
                              onClick={() => setAmenityForm(prev => prev.filter((_, idx) => idx !== catIndex))}
                              className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[#9CA3AF] hover:text-[#EF4444] hover:border-[#EF4444] transition"
                              title="Xóa danh mục"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                          </div>
                        </div>

                        {/* Amenities Items Section */}
                        <div className="space-y-2 pl-4 border-l-2 border-[#E5E7EB]">
                          <label className="text-xs font-semibold text-[#6B7280] uppercase tracking-wide">
                            Các tiện ích trong danh mục
                          </label>
                          <div className="space-y-2">
                            {cat.items.map((item, itemIndex) => (
                              <div key={itemIndex} className="flex items-center gap-3">
                                <span className="text-[#9CA3AF] text-sm">•</span>
                                <input
                                  type="text"
                                  value={item}
                                  onChange={(e) => {
                                    const value = e.target.value;
                                    setAmenityForm(prev => prev.map((c, idx) => {
                                      if (idx !== catIndex) return c;
                                      const newItems = [...c.items];
                                      newItems[itemIndex] = value;
                                      return { ...c, items: newItems };
                                    }));
                                  }}
                                  className="flex-1 px-3 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#10B981] text-sm bg-white"
                                  placeholder="Nhập tiện ích (vd: Lễ tân 24h)"
                                />
                                <button
                                  type="button"
                                  onClick={() => setAmenityForm(prev => prev.map((c, idx) => {
                                    if (idx !== catIndex) return c;
                                    const newItems = c.items.filter((_, i) => i !== itemIndex);
                                    return { ...c, items: newItems.length ? newItems : [''] };
                                  }))}
                                  className="rounded-lg border border-[#E5E7EB] px-2 py-2 text-[#9CA3AF] hover:text-[#EF4444] hover:border-[#EF4444] transition"
                                  title="Xóa tiện ích"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                  </svg>
                                </button>
                              </div>
                            ))}

                            <button
                              type="button"
                              onClick={() => setAmenityForm(prev => prev.map((c, idx) => idx === catIndex ? { ...c, items: [...c.items, ''] } : c))}
                              className="inline-flex items-center gap-2 rounded-lg border border-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#10B981] transition hover:bg-[#10B981] hover:text-white ml-5"
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                              Thêm tiện ích
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            </fieldset>

            {amenityError && <p role="alert" className="mx-6 mb-4 text-sm text-red-600">{amenityError}</p>}

            <div className="sticky bottom-0 bg-white border-t border-[#E5E7EB] px-6 py-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowAmenityModal(false)}
                disabled={amenitySaving}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-[#374151] font-semibold hover:bg-[#F3F4F6] transition disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveAmenities}
                disabled={amenitySaving}
                className="px-4 py-2 rounded-lg bg-[#0057FF] text-white font-semibold hover:bg-[#0046CC] transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {amenitySaving ? (
                  <>
                    <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Đang lưu...
                  </>
                ) : (
                  'Lưu tiện ích'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Policies Edit Modal */}
      {showPolicyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#0F172A]">Chỉnh sửa chính sách</h2>
              <button
                type="button"
                disabled={policySaving}
                aria-label="Đóng cửa sổ"
                onClick={() => setShowPolicyModal(false)}
                className="rounded-full p-2 hover:bg-[#F3F4F6] transition"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            <fieldset disabled={policySaving} className="contents">
            <div className="px-6 py-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-[#0F172A]">Danh sách chính sách</h3>
                <button
                  type="button"
                  onClick={() => setPolicyForm(prev => [...prev, { category: '', content: '' }])}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Thêm chính sách
                </button>
              </div>

              {policyForm.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-white p-4 text-sm text-[#6B7280]">
                  Chưa có chính sách. Nhấn &quot;Thêm chính sách&quot; để bắt đầu.
                </div>
              )}

              {policyCategoryError && <p role="alert" className="mb-4 text-sm text-red-600">{policyCategoryError}
                <button type="button" className="ml-3 underline" onClick={() => setPolicyCategoryRetry(value => value + 1)}>Thử tải lại danh mục chính sách</button></p>}

              <div className="space-y-5">
                {policyForm.map((policy, index) => (
                  <div key={index} className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm space-y-3">
                    <div className="flex items-center gap-3">
                      <PolicyIcon category={policy.category} />
                      <select
                        value={policy.category}
                        onChange={(e) => {
                          const value = e.target.value;
                          setPolicyForm(prev => prev.map((p, idx) => idx === index ? { ...p, category: value } : p));
                        }}
                        className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                        disabled={loadingPolicyCategories}
                      >
                        <option value="">-- Chọn loại chính sách --</option>
                        {policy.category && !policyCategories.some(category => category.type === policy.category) && <option value={policy.category}>{policy.category}</option>}
                        {policyCategories.map((cat) => (
                          <option key={cat.type} value={cat.type}>
                            {cat.type}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setPolicyForm(prev => prev.filter((_, idx) => idx !== index))}
                        className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[#9CA3AF] hover:text-[#EF4444] hover:border-[#EF4444] transition"
                        title="Xóa chính sách"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    </div>

                    <textarea
                      value={policy.content}
                      onChange={(e) => {
                        const value = e.target.value;
                        setPolicyForm(prev => prev.map((p, idx) => idx === index ? { ...p, content: value } : p));
                      }}
                      className="w-full px-4 py-3 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF] min-h-[120px]"
                      placeholder="Nội dung chính sách"
                    />
                  </div>
                ))}
              </div>
            </div>

            </fieldset>

            {policyError && <p role="alert" className="mx-6 mb-4 text-sm text-red-600">{policyError}</p>}

            <div className="sticky bottom-0 bg-white border-t border-[#E5E7EB] px-6 py-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                disabled={policySaving}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-[#374151] font-semibold hover:bg-[#F3F4F6] transition disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSavePolicies}
                disabled={policySaving}
                className="px-4 py-2 rounded-lg bg-[#0057FF] text-white font-semibold hover:bg-[#0046CC] transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {policySaving ? (
                  <>
                    <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Đang lưu...
                  </>
                ) : (
                  'Lưu chính sách'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FAQs Edit Modal */}
      {showQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-6 py-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#0F172A]">Chỉnh sửa FAQ</h2>
              <button
                type="button"
                disabled={questionSaving}
                aria-label="Đóng cửa sổ"
                onClick={() => setShowQuestionModal(false)}
                className="rounded-full p-2 hover:bg-[#F3F4F6] transition"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            <fieldset disabled={questionSaving} className="contents">
            <div className="px-6 py-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-[#0F172A]">Danh sách câu hỏi</h3>
                <button
                  type="button"
                  onClick={() => setQuestionForm(prev => [...prev, { question: '', answer: '' }])}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#0057FF] px-3 py-1.5 text-xs font-semibold text-[#0057FF] transition hover:bg-[#0057FF] hover:text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Thêm câu hỏi
                </button>
              </div>

              {questionForm.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-white p-4 text-sm text-[#6B7280]">
                  Chưa có câu hỏi. Nhấn &quot;Thêm câu hỏi&quot; để bắt đầu.
                </div>
              )}

              <div className="space-y-5">
                {questionForm.map((faq, index) => (
                  <div key={index} className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="flex-1 space-y-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="text"
                            value={faq.question}
                            onChange={(e) => {
                              const value = e.target.value;
                              setQuestionForm(prev => prev.map((q, idx) => idx === index ? { ...q, question: value } : q));
                            }}
                            className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                            placeholder="Câu hỏi (vd: Giờ nhận phòng?)"
                          />
                          <button
                            type="button"
                            onClick={() => setQuestionForm(prev => prev.filter((_, idx) => idx !== index))}
                            className="rounded-lg border border-[#E5E7EB] px-3 py-2 text-[#9CA3AF] hover:text-[#EF4444] hover:border-[#EF4444] transition"
                            title="Xóa câu hỏi"
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                        </div>

                        <textarea
                          value={faq.answer}
                          onChange={(e) => {
                            const value = e.target.value;
                            setQuestionForm(prev => prev.map((q, idx) => idx === index ? { ...q, answer: value } : q));
                          }}
                          className="w-full px-4 py-3 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF] min-h-[120px]"
                          placeholder="Câu trả lời"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            </fieldset>

            {questionError && <p role="alert" className="mx-6 mb-4 text-sm text-red-600">{questionError}</p>}

            <div className="sticky bottom-0 bg-white border-t border-[#E5E7EB] px-6 py-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowQuestionModal(false)}
                disabled={questionSaving}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-[#374151] font-semibold hover:bg-[#F3F4F6] transition disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveQuestions}
                disabled={questionSaving}
                className="px-4 py-2 rounded-lg bg-[#0057FF] text-white font-semibold hover:bg-[#0046CC] transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {questionSaving ? (
                  <>
                    <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Đang lưu...
                  </>
                ) : (
                  'Lưu FAQ'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Verification Documents Modal */}
      {showDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleSaveDocuments}>
              {/* Modal Header */}
              <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-6 py-4 flex items-center justify-between z-10">
                <h2 className="text-xl font-bold text-[#0F172A]">Chỉnh sửa giấy tờ pháp lý</h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowDocModal(false);
                    setDocError(null);
                  }}
                  className="rounded-full p-2 hover:bg-[#F3F4F6] transition"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {/* Modal Body */}
              <div className="px-6 py-6 space-y-6">
                {docError && (
                  <div className="rounded-xl bg-[#FFE8E6] border border-[#9C1F23]/20 p-4 text-sm text-[#9C1F23] flex items-start gap-2">
                    <svg className="w-5 h-5 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                    </svg>
                    <span>{docError}</span>
                  </div>
                )}

                <div className="rounded-xl bg-[#FFF3D5] border border-[#A65628]/20 p-4 text-xs text-[#A65628] leading-relaxed">
                  {hotel?.approvedStatus === 'APPROVED'
                    ? <>Lưu ý: Khách sạn đang được duyệt sẽ tiếp tục hiển thị với thông tin hiện tại. Thay đổi của bạn được gửi thành <strong>yêu cầu thay đổi giấy tờ</strong> và chỉ có hiệu lực sau khi Quản trị viên duyệt.</>
                    : <>Lưu ý: Sau khi bạn cập nhật thông tin hoặc tải lên giấy tờ mới, hồ sơ khách sạn sẽ được chuyển sang trạng thái <strong>Chờ duyệt (PENDING)</strong> để Quản trị viên tiến hành thẩm định và kích hoạt lại.</>}
                </div>

                {/* 1. Thông tin đăng ký */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">Thông tin đăng ký kinh doanh & Thuế</h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#374151] mb-2">
                        Số đăng ký kinh doanh <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={docForm.businessLicenseNumber}
                        onChange={(e) => setDocForm(prev => ({ ...prev, businessLicenseNumber: e.target.value }))}
                        required
                        placeholder="VD: 0101234567"
                        className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#374151] mb-2">
                        Mã số thuế <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={docForm.taxId}
                        onChange={(e) => setDocForm(prev => ({ ...prev, taxId: e.target.value }))}
                        required
                        placeholder="VD: 0101234567-001"
                        className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-dashed border-[#CCD0DC] p-3.5 bg-[#F8FAFC]">
                    <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                      Ảnh/Scan Giấy phép kinh doanh {verificationDocs?.businessLicenseUrl ? '(Đã có, chọn để thay)' : <span className="text-red-600">*</span>}
                    </label>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => setNewBusinessLicenseFile(e.target.files?.[0] || null)}
                      className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                    />
                    {newBusinessLicenseFile ? (
                      <p className="text-xs text-[#0B6E4F] font-semibold mt-1.5">✓ Đã chọn file mới: {newBusinessLicenseFile.name}</p>
                    ) : verificationDocs?.businessLicenseUrl ? (
                      <p className="text-xs text-[#6B7280] mt-1.5">Đã có file tải lên trước đó. Chọn file mới nếu muốn thay thế.</p>
                    ) : null}
                  </div>
                </div>

                {/* 2. Giấy phép con */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">Giấy phép hoạt động / PCCC / ANTT</h3>
                  
                  <div>
                    <label className="block text-sm font-semibold text-[#374151] mb-2">
                      Số Giấy phép con (Tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={docForm.operationLicenseNumber}
                      onChange={(e) => setDocForm(prev => ({ ...prev, operationLicenseNumber: e.target.value }))}
                      placeholder="VD: PCCC-HN-12345"
                      className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                    />
                  </div>

                  <div className="rounded-xl border border-dashed border-[#CCD0DC] p-3.5 bg-[#F8FAFC]">
                    <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                      Ảnh/Scan Giấy phép hoạt động / PCCC
                    </label>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => setNewOperationLicenseFile(e.target.files?.[0] || null)}
                      className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                    />
                    {newOperationLicenseFile ? (
                      <p className="text-xs text-[#0B6E4F] font-semibold mt-1.5">✓ Đã chọn file mới: {newOperationLicenseFile.name}</p>
                    ) : verificationDocs?.operationLicenseUrl ? (
                      <p className="text-xs text-[#6B7280] mt-1.5">Đã có file tải lên trước đó. Chọn file mới nếu muốn thay thế.</p>
                    ) : null}
                  </div>
                </div>

                {/* 3. CCCD chủ khách sạn */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-[#0F172A]">Định danh chủ khách sạn (CCCD / Hộ chiếu)</h3>
                  
                  <div>
                    <label className="block text-sm font-semibold text-[#374151] mb-2">
                      Số CCCD / Hộ chiếu <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={docForm.ownerIdentityNumber}
                      onChange={(e) => setDocForm(prev => ({ ...prev, ownerIdentityNumber: e.target.value }))}
                      required
                      placeholder="VD: 001201012345"
                      className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0057FF]"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-dashed border-[#CCD0DC] p-3.5 bg-[#F8FAFC]">
                      <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                        CCCD mặt trước {verificationDocs?.ownerIdentityFrontUrl ? '(Đã có, chọn để thay)' : <span className="text-red-600">*</span>}
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setNewOwnerIdentityFrontFile(e.target.files?.[0] || null)}
                        className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                      />
                      {newOwnerIdentityFrontFile && (
                        <p className="text-xs text-[#0B6E4F] font-semibold mt-1.5">✓ Đã chọn file mới: {newOwnerIdentityFrontFile.name}</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-dashed border-[#CCD0DC] p-3.5 bg-[#F8FAFC]">
                      <label className="block text-sm font-semibold text-[#1F2226] mb-1">
                        CCCD mặt sau {verificationDocs?.ownerIdentityBackUrl ? '(Đã có, chọn để thay)' : <span className="text-red-600">*</span>}
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setNewOwnerIdentityBackFile(e.target.files?.[0] || null)}
                        className="text-sm text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0057FF] file:text-white hover:file:bg-[#0046CC] cursor-pointer"
                      />
                      {newOwnerIdentityBackFile && (
                        <p className="text-xs text-[#0B6E4F] font-semibold mt-1.5">✓ Đã chọn file mới: {newOwnerIdentityBackFile.name}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="sticky bottom-0 bg-white border-t border-[#E5E7EB] px-6 py-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowDocModal(false)}
                  disabled={docSaving}
                  className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-[#374151] font-semibold hover:bg-[#F3F4F6] transition disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={docSaving}
                  className="px-4 py-2 rounded-lg bg-[#0057FF] text-white font-semibold hover:bg-[#0046CC] transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {docSaving ? (
                    <>
                      <svg className="animate-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Đang lưu...
                    </>
                  ) : (
                    'Lưu giấy tờ'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Document Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl flex flex-col w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB] bg-white">
              <h3 className="text-lg font-semibold text-[#0F172A]">{previewDoc.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-full p-2 hover:bg-[#F3F4F6] text-[#6B7280] transition"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M6 18L18 6M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="p-4 flex items-center justify-center overflow-auto max-h-[calc(90vh-70px)] bg-[#F8FAFC]">
              <img
                src={previewDoc.url}
                alt={previewDoc.title}
                className="max-h-[75vh] w-auto object-contain rounded-lg shadow-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* Unified Notification & Confirmation Popup Modal */}
      <NotificationModal {...modalState} onClose={closeModal} />
    </div>
  );
}
