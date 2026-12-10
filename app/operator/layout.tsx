'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { useAuth } from '@/hooks/useAuth';
import { loginHref } from '@/lib/community/login';
import TravelShell, { StateMessage, primaryButton } from '@/components/travel/TravelShell';

const OPERATOR_ACCESS = ['TRANSPORT_OPERATOR', 'TOUR_OPERATOR', 'ADMIN'];

/** Client-side gating only shapes the UI; every operator call is authorized again by the backend. */
export default function OperatorLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { isLoading, isAuthenticated, hasAccess } = useProtectedRoute(OPERATOR_ACCESS);

  if (isLoading) return <TravelShell><p className="text-sm text-[#656F81]">Đang kiểm tra quyền truy cập…</p></TravelShell>;
  if (!isAuthenticated) {
    return <TravelShell><StateMessage title="Kênh đối tác" detail="Đăng nhập bằng tài khoản nhà xe hoặc đơn vị lữ hành."
      action={<button className={primaryButton} onClick={() => router.push(loginHref(pathname))}>Đăng nhập</button>} /></TravelShell>;
  }
  if (!hasAccess) return null;

  const tab = (href: string, label: string) => (
    <Link href={href} className={`rounded-full px-4 py-1.5 text-sm font-medium ${pathname.startsWith(href) ? 'bg-[#0057FF] text-white' : 'bg-white text-[#383E48] hover:bg-[#F1F2F3]'}`}>{label}</Link>
  );
  return (
    <TravelShell wide>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Kênh đối tác</h1>
        <nav className="flex gap-2" aria-label="Loại dịch vụ">
          {(user?.role === 'TRANSPORT_OPERATOR' || user?.role === 'ADMIN') && tab('/operator/transport', 'Xe khách')}
          {(user?.role === 'TOUR_OPERATOR' || user?.role === 'ADMIN') && tab('/operator/tours', 'Tour')}
          {user?.role !== 'ADMIN' && tab('/operator/revenue', 'Doanh thu')}
        </nav>
      </div>
      {children}
    </TravelShell>
  );
}
