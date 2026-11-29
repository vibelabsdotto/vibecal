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

const DEFAULT_REDIRECT = "/bookings";

/** Only same-origin relative paths are accepted as post-auth redirect. */
function safeRedirect(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : DEFAULT_REDIRECT;
}

function withRedirect(path: string, redirectTo: string): string {
  return redirectTo === DEFAULT_REDIRECT ? path : `${path}?redirect=${encodeURIComponent(redirectTo)}`;
}

function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>;
}

export function SignInForm() {
  const { t } = useI18n();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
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
      <CardContent>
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
      <CardFooter className="flex-wrap justify-center gap-1">
        <p className="text-sm text-muted-foreground">{t.common.auth.noAccount}</p>
        <Link href={withRedirect("/sign-up", redirectTo)} className={buttonVariants({ variant: "link", size: "sm" })}>{t.common.auth.signUp}</Link>
      </CardFooter>
    </Card>
  );
}

export function SignUpForm() {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const redirectTo = safeRedirect(params.get("redirect"));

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
      <CardContent>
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
