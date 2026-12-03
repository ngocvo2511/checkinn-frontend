'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { loginHref } from '@/lib/community/login';
import type { ListingStatus } from '@/types/travel';

export { primaryButton, secondaryButton, StateMessage } from '@/components/community/CommunityShell';

export const inputClass =
  'w-full rounded-xl border border-[#DDDFE3] bg-white px-3 py-2 text-sm outline-none focus:border-[#0057FF] disabled:bg-[#F1F2F3]';
export const card = 'rounded-2xl border border-[#DDDFE3] bg-white p-5';

export default function TravelShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const router = useRouter();
  const here = typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FA] text-[#1F2226]">
      <Header onLogin={() => router.push(loginHref(here))} onSignup={() => router.push('/')} />
      <main className={`mx-auto w-full flex-1 px-4 py-6 md:py-10 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</main>
      <Footer />
    </div>
  );
}

const STATUS_LABELS: Record<ListingStatus, [string, string]> = {
  DRAFT: ['Bản nháp', 'bg-[#F1F2F3] text-[#383E48]'],
  PENDING_APPROVAL: ['Chờ duyệt', 'bg-[#FFF4E5] text-[#9A5B00]'],
  APPROVED: ['Đã duyệt', 'bg-[#E7F6EC] text-[#1E7B3A]'],
  REJECTED: ['Bị từ chối', 'bg-[#FDECEC] text-[#B42318]'],
};

export function StatusBadge({ status }: { status: ListingStatus }) {
  const [label, tone] = STATUS_LABELS[status];
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>;
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return <p role="alert" className="rounded-xl bg-[#FDECEC] px-3 py-2 text-sm text-[#B42318]">{message}</p>;
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(iso));
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Không thể xử lý yêu cầu lúc này.';
}
