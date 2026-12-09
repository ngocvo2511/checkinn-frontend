'use client';

import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { loginHref } from '@/lib/community/login';
import TravelShell, { StateMessage, primaryButton } from '@/components/travel/TravelShell';

/** Client-side gate only; the backend authorizes every trip and order call from the Bearer token. */
export default function RequireLogin({ children, wide = false }: {
  children: (session: { token: string; userId: string; fullName: string; email: string }) => ReactNode;
  wide?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  if (isLoading) return <TravelShell wide={wide}><p className="text-sm text-[#656F81]">Đang kiểm tra đăng nhập…</p></TravelShell>;
  if (!user) {
    const here = typeof window === 'undefined' ? pathname : window.location.pathname + window.location.search;
    return <TravelShell wide={wide}><StateMessage title="Vui lòng đăng nhập" detail="Bạn cần đăng nhập để lập lịch trình và đặt gói chuyến đi."
      action={<button className={primaryButton} onClick={() => router.push(loginHref(here))}>Đăng nhập</button>} /></TravelShell>;
  }
  return <TravelShell wide={wide}>{children({ token: user.token, userId: user.userId, fullName: user.fullName, email: user.email })}</TravelShell>;
}
