import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '@/lib/api/request-error';

const FALLBACK_SECONDS = 60;

export function otpRateLimit(error: unknown): { seconds: number; message: string } | null {
  if (!(error instanceof ApiRequestError) || !['OTP_RATE_LIMITED', 'RATE_LIMITED'].includes(error.code)) return null;
  const seconds = error.retryAfterSeconds && error.retryAfterSeconds > 0 ? error.retryAfterSeconds : FALLBACK_SECONDS;
  return { seconds, message: `Bạn thao tác quá nhanh. Vui lòng thử lại sau ${seconds} giây.` };
}

export function useOtpCooldown() {
  const [blocked, setBlocked] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const block = useCallback((seconds: number) => {
    if (timer.current) clearTimeout(timer.current);
    setBlocked(true);
    timer.current = setTimeout(() => setBlocked(false), seconds * 1000);
  }, []);
  return { blocked, block };
}
