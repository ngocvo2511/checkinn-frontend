'use client';

import { ReactNode } from 'react';
import AgentChat from '@/components/AgentChat';

export default function Providers({ children }: { children: ReactNode }) {
  return <>{children}<AgentChat/></>;
}
