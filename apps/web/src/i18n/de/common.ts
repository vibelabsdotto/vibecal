/** Shared UI strings (German, du-form). Source of truth for the key structure. */
export const common = {
  appName: "VibeCal",
  skipToContent: "Zum Inhalt springen",
  comingSoon: "Kommt bald.",
  loading: "Wird geladen…",
  ui: {
    close: "Schließen",
    notifications: "Benachrichtigungen",
    dismissNotification: "Benachrichtigung schließen",
    toggleSidebar: "Seitenleiste umschalten",
    navigation: "Navigation",
    mobileNavigation: "Mobile Seitennavigation.",
    copy: "Kopieren",
    copied: "Kopiert!",
    copyFailed: "Kopieren fehlgeschlagen",
    copyFailedHint: "Bitte markiere den Text und kopiere ihn manuell.",
  },
  theme: {
    toLight: "Zu hellem Modus wechseln",
    toDark: "Zu dunklem Modus wechseln",
  },
  auth: {
    signIn: "Anmelden",
    signingIn: "Anmelden…",
    signInDescription: "Melde dich mit deinem VibeCal-Konto an.",
    signUp: "Registrieren",
    signingUp: "Registrieren…",
    signUpDescription: "Erstelle dein VibeCal-Konto mit E-Mail und Passwort.",
    name: "Name",
    email: "E-Mail",
    password: "Passwort",
    passwordHint: "Mindestens 8 Zeichen.",
    noAccount: "Noch kein Konto?",
    haveAccount: "Schon ein Konto?",
    invalidCredentials: "E-Mail oder Passwort ist falsch.",
    signInFailed: "Anmeldung fehlgeschlagen. Ist die API erreichbar?",
    signUpFailed: "Registrierung fehlgeschlagen. Ist die API erreichbar?",
    signUpDisabled: "Registrierung ist auf dieser Instanz deaktiviert.",
    loadingForm: "Formular wird geladen",
  },
  footer: {
    poweredBy: "Powered by VibeCal",
    imprint: "Impressum",
    privacy: "Datenschutz",
  },
  notFound: {
    title: "Seite nicht gefunden",
    description: "Diese Seite gibt es nicht oder nicht mehr.",
    home: "Zur Startseite",
  },
};

export type CommonDictionary = typeof common;
