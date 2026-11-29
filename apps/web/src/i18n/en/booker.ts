import type { BookerDictionary } from "../de/booker";

export const booker: BookerDictionary = {
  profile: {
    title: (name: string) => `Book a meeting with ${name}`,
  },
  eventType: {
    title: "Book a meeting",
  },
  booking: {
    title: "Your booking",
  },
};
