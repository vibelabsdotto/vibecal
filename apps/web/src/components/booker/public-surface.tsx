import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * The single surface of a public page: full-bleed on phones, a bordered card
 * on the muted page background from `sm` up.
 */
export function PublicSurface({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "w-full bg-background text-card-foreground sm:rounded-2xl sm:bg-card sm:shadow-sm sm:ring-1 sm:ring-foreground/10",
        className,
      )}
      {...props}
    />
  );
}
