import type { DashboardDictionary } from "../de/dashboard";

export const dashboard: DashboardDictionary = {
  nav: {
    main: "Main navigation",
    bookings: "Bookings",
    eventTypes: "Event types",
    availability: "Availability",
    settings: "Settings",
    more: "More",
    openNavigation: "Open navigation",
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
  },
  user: {
    account: (name: string) => `Account of ${name}`,
    signOut: "Sign out",
    signingOut: "Signing out…",
    signOutFailed: "Signing out is not possible right now. Please try again.",
  },
  bookings: {
    title: "Bookings",
    description: "Your upcoming and past meetings.",
  },
  eventTypes: {
    title: "Event types",
    description: "Choose which meetings people can book with you.",
  },
  availability: {
    title: "Availability",
    description: "When you can be booked.",
  },
  settings: {
    title: "Settings",
    description: "Profile, Google Calendar and API tokens.",
  },
};
