/** Dashboard strings (German, du-form). Owned by the web-dashboard lane. */
export const dashboard = {
  nav: {
    main: "Hauptnavigation",
    bookings: "Buchungen",
    eventTypes: "Terminarten",
    availability: "Verfügbarkeit",
    settings: "Einstellungen",
    more: "Mehr",
    openNavigation: "Navigation öffnen",
    collapseSidebar: "Seitenleiste einklappen",
    expandSidebar: "Seitenleiste aufklappen",
  },
  user: {
    account: (name: string) => `Konto von ${name}`,
    signOut: "Abmelden",
    signingOut: "Wird abgemeldet…",
    signOutFailed: "Abmelden ist gerade nicht möglich. Bitte versuche es erneut.",
  },
  bookings: {
    title: "Buchungen",
    description: "Deine anstehenden und vergangenen Termine.",
  },
  eventTypes: {
    title: "Terminarten",
    description: "Lege fest, welche Termine man bei dir buchen kann.",
  },
  availability: {
    title: "Verfügbarkeit",
    description: "Wann du buchbar bist.",
  },
  settings: {
    title: "Einstellungen",
    description: "Profil, Google Kalender und API-Tokens.",
  },
};

export type DashboardDictionary = typeof dashboard;
