import { COMMUNITY_ENABLED } from '@/lib/community/flag';

export interface AdminMenuItem {
  label: string;
  href: string;
  iconPath: string;
  badge?: string;
}

const communityItems: AdminMenuItem[] = COMMUNITY_ENABLED
  ? [{label:'Báo cáo cộng đồng',href:'/admin/community-reports',iconPath:'M4 4H20V16H8L4 20V4ZM7 8V10H17V8H7ZM7 12V14H14V12H7Z'}]
  : [];

export const adminMenuItems: AdminMenuItem[] = [
  ...communityItems,
  {label:'Duyệt xe khách & tour',href:'/admin/travel-approvals',iconPath:'M4 6H20V16H18A2 2 0 0 1 14 16H10A2 2 0 0 1 6 16H4V6ZM6 8V11H18V8H6Z'},
  {label:'Hoàn tiền đơn chuyến đi',href:'/admin/order-refunds',iconPath:'M12 4V1L8 5L12 9V6A6 6 0 1 1 6 12H4A8 8 0 1 0 12 4Z'},
  {label:'Đơn cần xử lý',href:'/admin/order-attention',iconPath:'M12 2L1 21H23L12 2ZM11 10H13V15H11V10ZM11 17H13V19H11V17Z'},
  {label:'Xác minh số phòng',href:'/admin/inventory-reviews',iconPath:'M4 4H20V20H4V4ZM8 8H16V10H8V8Z'},
  {label:'Catalog tiện nghi',href:'/admin/amenities',iconPath:'M4 4H20V20H4V4ZM8 8H16V10H8V8Z'},
  {
    label: 'Dashboard',
    href: '/admin/dashboard',
    iconPath: 'M4 10L12 4L20 10V20H14V13H10V20H4V10Z',
  },
  {
    label: 'Yêu cầu chờ duyệt',
    href: '/admin/pending',
    iconPath: 'M5 3H19V21H5V3ZM7 5V19H17V5H7ZM9 9H15V11H9V9ZM9 13H15V15H9V13Z',
  },
  {
    label: 'Cấu hình quy định',
    href: '/admin/settings',
    iconPath: 'M6 6H18V8H6V6ZM6 10H18V12H6V10ZM6 14H18V16H6V14ZM6 18H18V20H6V18Z',
  },
  {
    label: 'Quản lý người dùng',
    href: '/admin/users',
    iconPath: 'M12 12C14.7614 12 17 9.76142 17 7C17 4.23858 14.7614 2 12 2C9.23858 2 7 4.23858 7 7C7 9.76142 9.23858 12 12 12ZM4 20C4 16.6863 6.68629 14 10 14H14C17.3137 14 20 16.6863 20 20V21H4V20Z',
  },
  {
    label: 'Báo cáo & nhật ký',
    href: '/admin/reports',
    iconPath: 'M6 4H18V6H6V4ZM6 8H18V20H6V8ZM8 10V12H12V10H8ZM8 14V16H16V14H8Z',
  }
];
