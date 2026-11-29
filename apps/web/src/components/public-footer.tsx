import type { Dictionary } from "@/i18n";
import { GITHUB_URL, imprintUrl, privacyUrl } from "@/lib/env";

/** Footer of every public booking page (contract §8). */
export function PublicFooter({ t }: { t: Dictionary }) {
  const linkClass = "rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 py-6 text-xs text-muted-foreground">
      <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {t.common.footer.poweredBy}
      </a>
      {imprintUrl && <a href={imprintUrl} className={linkClass}>{t.common.footer.imprint}</a>}
      {privacyUrl && <a href={privacyUrl} className={linkClass}>{t.common.footer.privacy}</a>}
    </footer>
  );
}
