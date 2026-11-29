"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

export const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      language?: string;
      theme?: "auto" | "light" | "dark";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type Props = {
  siteKey: string;
  language: string;
  /** Called with a fresh token, or null when it expired or failed. */
  onToken: (token: string | null) => void;
};

/**
 * Cloudflare Turnstile widget for the booking form. The script loads only
 * when this component renders, i.e. when NEXT_PUBLIC_TURNSTILE_SITE_KEY is
 * set. Tokens are single-use: remount (change `key`) to get a new one.
 */
export function Turnstile({ siteKey, language, onToken }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  const [ready, setReady] = useState(() => typeof window !== "undefined" && Boolean(window.turnstile));

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(() => {
    const api = window.turnstile;
    const element = container.current;
    if (!ready || !api || !element) return;
    const id = api.render(element, {
      sitekey: siteKey,
      language,
      theme: "auto",
      callback: (token) => callback.current(token),
      "expired-callback": () => callback.current(null),
      "error-callback": () => callback.current(null),
    });
    return () => api.remove(id);
  }, [ready, siteKey, language]);

  const markReady = useCallback(() => setReady(true), []);

  return (
    <>
      <Script src={TURNSTILE_SCRIPT_URL} strategy="afterInteractive" onReady={markReady} />
      <div ref={container} className="min-h-[65px]" />
    </>
  );
}
