"use client";

import Script from "next/script";
import { UMAMI_BEFORE_SEND, umamiBeforeSend } from "@/lib/analytics";

declare global {
  interface Window {
    vibecalUmamiBeforeSend?: typeof umamiBeforeSend;
  }
}

if (typeof window !== "undefined") window.vibecalUmamiBeforeSend = umamiBeforeSend;

/** Umami with booking uids redacted from every payload (`lib/analytics.ts`). */
export function Umami({ src, websiteId }: { src: string; websiteId: string }) {
  return <Script src={src} data-website-id={websiteId} data-before-send={UMAMI_BEFORE_SEND} strategy="afterInteractive" />;
}
