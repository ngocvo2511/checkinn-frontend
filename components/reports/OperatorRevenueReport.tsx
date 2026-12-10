'use client';

import { useCallback, useEffect, useState } from 'react';
import { reportMonthRange } from '@/lib/reporting/calendar';
import type { OperatorGroupBy, OperatorRevenueResponse } from '@/lib/api/revenue';
import { card, inputClass, primaryButton } from '@/components/travel/TravelShell';

const vnd = (value: number) => `${value.toLocaleString('vi-VN')} ₫`;
const GROUPS: { value: OperatorGroupBy; label: string }[] = [
  { value: 'DAY', label: 'Theo ngày' },
  { value: 'MONTH', label: 'Theo tháng' },
  { value: 'YEAR', label: 'Theo năm' },
];

export function RevenueBars({ points }: { points: { periodStart: string; amount: number }[] }) {
  const max = Math.max(...points.map(p => Math.abs(p.amount)), 1);
  return (
    <div className="overflow-x-auto" role="img" aria-label="Biểu đồ doanh thu theo kỳ">
      <div className="flex h-44 items-end gap-1" style={{ minWidth: `${points.length * 28}px` }}>
        {points.map(p => (
          <div key={p.periodStart} className="flex h-full min-w-[24px] flex-1 flex-col justify-end" title={`${p.periodStart}: ${vnd(p.amount)}`}>
            <div data-testid="revenue-bar" className={`w-full rounded-t ${p.amount < 0 ? 'bg-[#EF4444]' : 'bg-[#0057FF]'}`}
              style={{ height: `${Math.max(2, (Math.abs(p.amount) / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-[#656F81]" style={{ minWidth: `${points.length * 28}px` }}>
        {points.map(p => <span key={p.periodStart} className="min-w-[24px] flex-1 truncate text-center">{p.periodStart.slice(5)}</span>)}
      </div>
    </div>
  );
}

export function OperatorRevenueTotals({ report }: { report: OperatorRevenueResponse }) {
  const rows = [
    ['Doanh thu', vnd(report.totalRevenue)],
    [`Hoa hồng (${(report.commissionRate * 100).toFixed(1)}%)`, vnd(report.totalCommission)],
    ['Thực nhận', vnd(report.totalNetRevenue)],
    ['Đã bán', String(report.soldUnits)],
    ['Khách hủy', String(report.guestCancellations)],
    ['Nhà cung cấp hủy', String(report.providerCancellations)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {rows.map(([label, value]) => (
        <div key={label} className={card}>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#8B94A4]">{label}</dt>
          <dd className="mt-1 text-lg font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function OperatorListingsTable({ report }: { report: OperatorRevenueResponse }) {
  if (report.listings.length === 0) return <p className="text-sm text-[#656F81]">Chưa có dữ liệu theo sản phẩm trong khoảng này.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs uppercase text-[#8B94A4]">
          <tr>
            <th className="py-2 pr-3">Sản phẩm</th><th className="px-3 text-right">Doanh thu</th><th className="px-3 text-right">Hoa hồng</th>
            <th className="px-3 text-right">Thực nhận</th><th className="px-3 text-right">Đã bán</th><th className="px-3 text-right">Khách hủy</th>
            <th className="pl-3 text-right">NCC hủy</th>
          </tr>
        </thead>
        <tbody>
          {report.listings.map(l => (
            <tr key={l.listingId} className="border-t border-[#E8E9F1]">
              <td className="py-2 pr-3 font-medium">{l.title}</td>
              <td className="px-3 text-right">{vnd(l.revenue)}</td>
              <td className="px-3 text-right">{vnd(l.commission)}</td>
              <td className="px-3 text-right">{vnd(l.netRevenue)}</td>
              <td className="px-3 text-right">{l.soldUnits}</td>
              <td className="px-3 text-right">{l.guestCancellations}</td>
              <td className="pl-3 text-right">{l.providerCancellations}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function OperatorRevenueReport({ load, heading }: {
  load: (from: string, to: string, groupBy: OperatorGroupBy) => Promise<OperatorRevenueResponse>;
  heading: string;
}) {
  const [draft, setDraft] = useState(() => reportMonthRange());
  const [applied, setApplied] = useState(() => ({ ...reportMonthRange(), groupBy: 'DAY' as OperatorGroupBy }));
  const [groupBy, setGroupBy] = useState<OperatorGroupBy>('DAY');
  const [report, setReport] = useState<OperatorRevenueResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await load(applied.from, applied.to, applied.groupBy));
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu báo cáo. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }, [load, applied]);

  useEffect(() => { void fetchReport(); }, [fetchReport]);

  const rangeInvalid = !draft.from || !draft.to || draft.from > draft.to;

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">{heading}</h2>
      <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={e => { e.preventDefault(); if (!rangeInvalid) setApplied({ ...draft, groupBy }); }}>
        <div>
          <label htmlFor="rev-from" className="mb-1 block text-sm font-medium">Từ ngày</label>
          <input id="rev-from" type="date" value={draft.from} onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rev-to" className="mb-1 block text-sm font-medium">Đến ngày</label>
          <input id="rev-to" type="date" value={draft.to} onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} className={inputClass} />
        </div>
        <div>
          <label htmlFor="rev-group" className="mb-1 block text-sm font-medium">Nhóm</label>
          <select id="rev-group" value={groupBy} onChange={e => setGroupBy(e.target.value as OperatorGroupBy)} className={inputClass}>
            {GROUPS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </div>
        <button type="submit" disabled={rangeInvalid || loading} className={primaryButton}>Áp dụng</button>
        {rangeInvalid && <p role="alert" className="w-full text-sm text-red-600">Khoảng ngày không hợp lệ.</p>}
      </form>
      {error && <p role="alert" className="rounded-xl bg-[#FDECEC] px-4 py-3 text-sm text-[#B42318]">{error}</p>}
      {loading && !report && !error && <p className="text-sm text-[#656F81]">Đang tải dữ liệu…</p>}
      {report && (
        <>
          <p className="text-sm text-[#656F81]">{`Từ ${report.from} đến ${report.to}`}</p>
          <OperatorRevenueTotals report={report} />
          <section className={card} aria-label="Biểu đồ doanh thu">
            <h3 className="mb-3 font-semibold">Biểu đồ doanh thu</h3>
            <RevenueBars points={report.series} />
          </section>
          <section className={card} aria-label="Doanh thu theo sản phẩm">
            <h3 className="mb-3 font-semibold">Theo sản phẩm</h3>
            <OperatorListingsTable report={report} />
          </section>
        </>
      )}
    </div>
  );
}
