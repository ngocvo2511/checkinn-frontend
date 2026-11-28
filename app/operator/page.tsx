'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

export default function OperatorHome() {
  const router = useRouter();
  const { user } = useAuth();
  useEffect(() => {
    if (user?.role === 'TOUR_OPERATOR') router.replace('/operator/tours');
    else if (user) router.replace('/operator/transport');
  }, [user, router]);
  return null;
}
