import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { initials } from "./booker-utils";

/** Initials avatar of a host (VibeCal has no profile pictures). */
export function HostAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar className={cn("size-10", className)}>
      <AvatarFallback className="bg-primary font-medium text-primary-foreground" aria-hidden="true">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
