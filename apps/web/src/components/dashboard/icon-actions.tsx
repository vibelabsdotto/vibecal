"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n/client";
import { toastError, toastSuccess } from "./notify";

/** Icon button with tooltip that copies `text` to the clipboard. */
export function CopyIconButton({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const name = label ?? t.dashboard.shared.copyLink;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toastSuccess(t.dashboard.shared.linkCopied);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toastError(error, t, t.common.ui.copyFailed);
    }
  }

  return (
    <Tooltip>
      <TooltipTrigger render={<Button type="button" variant="ghost" size="icon-sm" onClick={copy} aria-label={name} />}>
        {copied ? <Check /> : <Copy />}
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}

/** Icon link with tooltip that opens `href` in a new tab. */
export function OpenIconLink({ href, label }: { href: string; label?: string }) {
  const { t } = useI18n();
  const name = label ?? t.dashboard.shared.openInNewTab;
  return (
    <Tooltip>
      <TooltipTrigger render={<a href={href} target="_blank" rel="noreferrer" aria-label={name} className={buttonVariants({ variant: "ghost", size: "icon-sm" })} />}>
        <ExternalLink />
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}

/** Origin without protocol for URL prefixes: "cal.example.com". */
export function displayHost(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}
