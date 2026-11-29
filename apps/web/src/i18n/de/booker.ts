/** Public booking page strings (German, du-form). Owned by the web-booker lane. */
export const booker = {
  profile: {
    title: (name: string) => `Termin mit ${name} buchen`,
  },
  eventType: {
    title: "Termin buchen",
  },
  booking: {
    title: "Deine Buchung",
  },
};

export type BookerDictionary = typeof booker;
