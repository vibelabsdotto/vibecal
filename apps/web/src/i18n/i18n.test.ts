import { describe, expect, it } from "vitest";
import { getDictionary, localeFromAcceptLanguage, resolveLocale } from "./index";

describe("locale resolution", () => {
  it("parses Accept-Language with q-values and subtags", () => {
    expect(localeFromAcceptLanguage("en-GB,en;q=0.9,de;q=0.8")).toBe("en");
    expect(localeFromAcceptLanguage("fr-FR,fr;q=0.9,de;q=0.5,en;q=0.4")).toBe("de");
    expect(localeFromAcceptLanguage("de;q=0.2, en;q=0.7")).toBe("en");
    expect(localeFromAcceptLanguage("fr")).toBeNull();
    expect(localeFromAcceptLanguage(null)).toBeNull();
  });

  it("prefers ?lang over Accept-Language over the host fallback", () => {
    expect(resolveLocale({ lang: "en", acceptLanguage: "de", fallback: "de" })).toBe("en");
    expect(resolveLocale({ lang: "xx", acceptLanguage: "en-US", fallback: "de" })).toBe("en");
    expect(resolveLocale({ lang: ["de", "en"], acceptLanguage: "en" })).toBe("de");
    expect(resolveLocale({ acceptLanguage: "fr", fallback: "en" })).toBe("en");
    expect(resolveLocale({})).toBe("de");
  });

  it("serves both dictionaries", () => {
    expect(getDictionary("de").dashboard.nav.bookings).toBe("Buchungen");
    expect(getDictionary("en").dashboard.nav.bookings).toBe("Bookings");
    expect(getDictionary("en").dashboard.user.account("Ada")).toBe("Account of Ada");
  });
});
