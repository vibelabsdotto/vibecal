// The root redirects. Auth, account and public booking routes are all sensitive.
export const publicPages: readonly string[] = [];

export function createPageTracker(clientId: string, pages: readonly string[]) {
  let previous: string | undefined;
  let navigation = 0;

  return async function visit(pathname: string) {
    if (!clientId || previous === pathname) return;
    previous = pathname;
    const current = ++navigation;
    const page = pages.find((candidate) => candidate === pathname);
    if (!page) return;

    function permitted() {
      const browser: Navigator & { globalPrivacyControl?: boolean } = navigator;
      return (
        current === navigation &&
        window.top === window &&
        location.pathname === page &&
        !location.search &&
        !location.hash &&
        !browser.globalPrivacyControl &&
        browser.doNotTrack !== "1"
      );
    }

    if (!permitted()) return;
    // The full web client automatically attaches document.referrer and location.href.
    const { OpenPanelBase } = await import("@openpanel/web");
    if (!permitted()) return;
    const client = new OpenPanelBase({
      clientId,
      apiUrl: "https://openpanel.vibelabs.to/api",
      sdk: "web",
    });
    await client.track("screen_view", { __path: page });
  };
}
