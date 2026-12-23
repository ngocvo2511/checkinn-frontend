"use client";

import { useState, type ReactNode } from "react";

/** Catalog photos live on third-party hosts and can disappear, so a failed load shows the fallback. */
export default function PlaceImage({ src, alt, className, fallback = null }: { src: string; alt: string; className?: string; fallback?: ReactNode }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- catalog images come from external providers
    <img src={src} alt={alt} className={className} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} />
  );
}
