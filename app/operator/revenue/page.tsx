'use client';

import { useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { revenueApi, type OperatorGroupBy } from '@/lib/api/revenue';
import OperatorRevenueReport from '@/components/reports/OperatorRevenueReport';

export default function OperatorRevenuePage() {
  const { user } = useAuth();
  const load = useCallback((from: string, to: string, groupBy: OperatorGroupBy) => revenueApi.getOperatorRevenue(from, to, groupBy), []);
  if (user?.role === 'ADMIN') {
    return <p className="text-sm text-[#656F81]">Quản trị viên xem doanh thu đối tác tại trang báo cáo quản trị.</p>;
  }
  return <OperatorRevenueReport load={load} heading={user?.role === 'TOUR_OPERATOR' ? 'Doanh thu tour' : 'Doanh thu xe khách'} />;
}
