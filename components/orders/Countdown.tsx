'use client';

import { useEffect, useState } from 'react';
import { formatCountdown, remainingMs } from '@/lib/trips/flow';

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export default function Countdown({ expiresAt, now }: { expiresAt: string | null; now: number }) {
  const left = remainingMs(expiresAt, now);
  if (left === null) return null;
  return (
    <p className={`text-sm font-semibold ${left < 120_000 ? 'text-[#B42318]' : 'text-[#9A5B00]'}`} role="timer" aria-label="Thời gian giữ chỗ còn lại">
      {left === 0 ? 'Đã hết thời gian giữ chỗ' : `Giữ chỗ còn ${formatCountdown(left)}`}
    </p>
  );
}
