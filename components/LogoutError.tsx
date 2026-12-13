'use client';
import { useEffect, useState } from 'react';
import { LOGOUT_FAILED, useAuth } from '@/hooks/useAuth';

export default function LogoutError() {
  const { logout, user } = useAuth();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const show = () => setFailed(true);
    window.addEventListener(LOGOUT_FAILED, show);
    return () => window.removeEventListener(LOGOUT_FAILED, show);
  }, []);
  if (!failed || !user) return null;
  const retry = async () => { if (await logout()) setFailed(false); };
  return (
    <div role="alert" className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-lg bg-red-600 px-4 py-3 text-sm text-white shadow-lg">
      <span>Không thể đăng xuất, thử lại</span>
      <button type="button" onClick={retry} className="font-semibold underline">Thử lại</button>
    </div>
  );
}
