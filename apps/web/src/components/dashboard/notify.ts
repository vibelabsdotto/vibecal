"use client";

import { toast } from "@/components/ui/toast";
import type { Dictionary } from "@/i18n";
import { ApiError } from "@/lib/api";

/** Error toast for a failed request with the API message when there is one. */
export function toastError(error: unknown, t: Dictionary, title = t.dashboard.shared.requestFailed) {
  const description = error instanceof ApiError && error.code !== "network_error" ? error.message : t.dashboard.shared.loadFailedHint;
  toast.add({ type: "error", title, description });
}

export function toastSuccess(title: string, description?: string) {
  toast.add({ type: "success", title, description });
}

export function toastFailure(title: string, description?: string) {
  toast.add({ type: "error", title, description });
}
