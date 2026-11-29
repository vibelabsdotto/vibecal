"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n/client";
import { authClient } from "@/lib/auth-client";
import { socialSignInError } from "@/lib/auth-errors";
import { DEFAULT_REDIRECT, safeRedirect } from "@/lib/safe-redirect";
import type { PublicInstance } from "@/lib/types";

function withRedirect(path: string, redirectTo: string): string {
  return redirectTo === DEFAULT_REDIRECT ? path : `${path}?redirect=${encodeURIComponent(redirectTo)}`;
}

function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-icon="inline-start">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.28a7.2 7.2 0 0 1 0-4.56V6.61H1.28a12 12 0 0 0 0 10.78l4.01-3.11Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.53 11.53 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z" />
    </svg>
  );
}

/** "Continue with Google" (Better Auth social sign-in); failures come back as `/sign-in?error=…`. */
function GoogleSignIn({ redirectTo, disabled }: { redirectTo: string; disabled: boolean }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { error: authError } = await authClient.signIn.social({
        provider: "google",
        callbackURL: redirectTo,
        errorCallbackURL: "/sign-in",
      });
      if (authError) {
        setError(t.common.auth.googleFailed);
        setBusy(false);
      }
    } catch {
      setError(t.common.auth.googleFailed);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Button type="button" variant="outline" className="w-full" onClick={start} disabled={busy || disabled} aria-busy={busy}>
        {busy ? <Spinner data-icon="inline-start" /> : <GoogleMark />}
        {busy ? t.common.auth.redirectingToGoogle : t.common.auth.continueWithGoogle}
      </Button>
      <AuthError message={error} />
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        {t.common.auth.or}
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

export function SignInForm({ instance }: { instance: PublicInstance }) {
  const { t } = useI18n();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const socialError = socialSignInError(params.get("error"));
  const [error, setError] = useState<string | null>(
    socialError === "noAccount" ? t.common.auth.googleNoAccount : socialError === "failed" ? t.common.auth.googleFailed : null,
  );
  const [busy, setBusy] = useState(false);
  const redirectTo = safeRedirect(params.get("redirect"));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: authError } = await authClient.signIn.email({ email, password });
      if (authError) {
        setError(authError.status === 401 ? t.common.auth.invalidCredentials : (authError.message ?? t.common.auth.signInFailed));
        setBusy(false);
        return;
      }
      window.location.assign(redirectTo);
    } catch {
      setError(t.common.auth.signInFailed);
      setBusy(false);
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle><h1>{t.common.auth.signIn}</h1></CardTitle>
        <CardDescription>{t.common.auth.signInDescription}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {instance.googleSignIn && <GoogleSignIn redirectTo={redirectTo} disabled={busy} />}
        <form onSubmit={submit} aria-busy={busy}>
          <FieldGroup>
            <Field data-disabled={busy}>
              <FieldLabel htmlFor="sign-in-email">{t.common.auth.email}</FieldLabel>
              <Input id="sign-in-email" type="email" name="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus disabled={busy} />
            </Field>
            <Field data-disabled={busy}>
              <FieldLabel htmlFor="sign-in-password">{t.common.auth.password}</FieldLabel>
              <Input id="sign-in-password" type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={busy} />
            </Field>
            <AuthError message={error} />
            <Button type="submit" disabled={busy} className="w-full">
              {busy && <Spinner data-icon="inline-start" />}
              {busy ? t.common.auth.signingIn : t.common.auth.signIn}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
      {instance.signupOpen && (
        <CardFooter className="flex-wrap justify-center gap-1">
          <p className="text-sm text-muted-foreground">{t.common.auth.noAccount}</p>
          <Link href={withRedirect("/sign-up", redirectTo)} className={buttonVariants({ variant: "link", size: "sm" })}>{t.common.auth.signUp}</Link>
        </CardFooter>
      )}
    </Card>
  );
}

/** Shown on `/sign-up` while an admin has closed public registration. */
function SignUpClosed({ redirectTo }: { redirectTo: string }) {
  const { t } = useI18n();
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle><h1>{t.common.auth.signUpClosedTitle}</h1></CardTitle>
        <CardDescription>{t.common.auth.signUpClosedDescription}</CardDescription>
      </CardHeader>
      <CardFooter>
        <Button className="w-full" nativeButton={false} render={<Link href={withRedirect("/sign-in", redirectTo)} />}>{t.common.auth.signIn}</Button>
      </CardFooter>
    </Card>
  );
}

export function SignUpForm({ instance }: { instance: PublicInstance }) {
  const params = useSearchParams();
  const redirectTo = safeRedirect(params.get("redirect"));
  if (!instance.signupOpen) return <SignUpClosed redirectTo={redirectTo} />;
  return <OpenSignUpForm instance={instance} redirectTo={redirectTo} />;
}

function OpenSignUpForm({ instance, redirectTo }: { instance: PublicInstance; redirectTo: string }) {
  const { t, locale } = useI18n();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const { error: authError } = await authClient.signUp.email({
        name: name.trim() || email.split("@")[0],
        email,
        password,
        timeZone,
        locale,
      });
      if (authError) {
        setError(authError.status === 403 ? t.common.auth.signUpDisabled : (authError.message ?? t.common.auth.signUpFailed));
        setBusy(false);
        return;
      }
      window.location.assign(redirectTo);
    } catch {
      setError(t.common.auth.signUpFailed);
      setBusy(false);
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle><h1>{t.common.auth.signUp}</h1></CardTitle>
        <CardDescription>{t.common.auth.signUpDescription}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {instance.googleSignIn && <GoogleSignIn redirectTo={redirectTo} disabled={busy} />}
        <form onSubmit={submit} aria-busy={busy}>
          <FieldGroup>
            <Field data-disabled={busy}>
              <FieldLabel htmlFor="sign-up-name">{t.common.auth.name}</FieldLabel>
              <Input id="sign-up-name" type="text" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus disabled={busy} />
            </Field>
            <Field data-disabled={busy}>
              <FieldLabel htmlFor="sign-up-email">{t.common.auth.email}</FieldLabel>
              <Input id="sign-up-email" type="email" name="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy} />
            </Field>
            <Field data-disabled={busy}>
              <FieldLabel htmlFor="sign-up-password">{t.common.auth.password}</FieldLabel>
              <Input id="sign-up-password" type="password" name="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} disabled={busy} aria-describedby="sign-up-password-description" />
              <FieldDescription id="sign-up-password-description">{t.common.auth.passwordHint}</FieldDescription>
            </Field>
            <AuthError message={error} />
            <Button type="submit" disabled={busy} className="w-full">
              {busy && <Spinner data-icon="inline-start" />}
              {busy ? t.common.auth.signingUp : t.common.auth.signUp}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="flex-wrap justify-center gap-1">
        <p className="text-sm text-muted-foreground">{t.common.auth.haveAccount}</p>
        <Link href={withRedirect("/sign-in", redirectTo)} className={buttonVariants({ variant: "link", size: "sm" })}>{t.common.auth.signIn}</Link>
      </CardFooter>
    </Card>
  );
}
