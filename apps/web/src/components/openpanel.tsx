"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { createPageTracker, publicPages } from "@/lib/analytics";

const visit = createPageTracker(process.env.NEXT_PUBLIC_OPENPANEL_CLIENT_ID?.trim() ?? "", publicPages);

export function OpenPanelViews() {
  const pathname = usePathname();
  useEffect(() => {
    void visit(pathname).catch(() => undefined);
  }, [pathname]);
  return null;
}
