'use client';

import { SessionProvider } from 'next-auth/react';
import { ReactNode } from 'react';
import AgentChat from '@/components/AgentChat';

export default function Providers({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}<AgentChat/></SessionProvider>;
}
