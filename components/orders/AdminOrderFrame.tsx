import type { ReactNode } from 'react';
import Link from 'next/link';
import AdminMenu from '@/components/admin/menu/AdminMenu';

/** The admin sidebar is a fixed 280px column, so below md it is replaced by two plain links to keep the content reachable. */
export default function AdminOrderFrame({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F9F9F9]">
      <div className="hidden md:block"><AdminMenu /></div>
      <nav className="flex gap-4 border-b border-[#E8E9F1] bg-white px-4 py-3 text-sm font-semibold text-[#0057FF] md:hidden" aria-label="Quản trị đơn">
        <Link href="/admin/dashboard">Dashboard</Link>
        <Link href="/admin/order-refunds">Hoàn tiền</Link>
        <Link href="/admin/order-attention">Đơn cần xử lý</Link>
      </nav>
      <main className="px-4 py-6 md:ml-[280px] md:px-8">{children}</main>
    </div>
  );
}
