import { CalendarCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** VibeCal logo: CalendarCheck icon + name. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <CalendarCheck className="size-5" aria-hidden="true" />
      <span>VibeCal</span>
    </span>
  );
}
