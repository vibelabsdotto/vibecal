"use client";

import { KeyRound, Link2, Unlink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { useI18n } from "@/i18n/client";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import type { SignInMethods } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { LoadError } from "../load-error";
import { toastError, toastFailure, toastSuccess } from "../notify";

export type LinkResult = "linked" | "error" | null;

/** Sign-in methods: password yes/no, Google sign-in link and unlink (calendar connection is separate). */
export function SignInCard({ initial, result }: { initial: SignInMethods | null; result: LinkResult }) {
  const { t } = useI18n();
  const copy = t.dashboard.settings.signIn;
  const router = useRouter();
  const [methods, setMethods] = useState(initial);
  const [linking, setLinking] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => {
      if (result === "linked") toastSuccess(copy.linked);
      else toastFailure(copy.linkError, copy.linkErrorHint);
      router.replace("/settings#sign-in", { scroll: false });
    }, 0);
    return () => clearTimeout(timer);
  }, [result, copy, router]);

  async function link() {
    setLinking(true);
    try {
      const { error } = await authClient.linkSocial({
        provider: "google",
        callbackURL: "/settings?signin=linked",
        errorCallbackURL: "/settings?signin=error",
      });
      if (error) {
        toastFailure(copy.linkError, error.message);
        setLinking(false);
      }
    } catch (error) {
      toastError(error, t, copy.linkError);
      setLinking(false);
    }
  }

  async function unlink(): Promise<boolean> {
    try {
      setMethods(await api<SignInMethods>("/v1/me/sign-in-methods/google", { method: "DELETE" }));
      toastSuccess(copy.unlinked);
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  return (
    <Card id="sign-in" className="scroll-mt-6">
      <CardHeader>
        <CardTitle><h2>{copy.title}</h2></CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {methods === null ? (
          <LoadError />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <KeyRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">{copy.password}</span>
                  <span className="text-sm text-muted-foreground">{methods.password ? copy.passwordSet : copy.passwordNone}</span>
                </div>
              </div>
              {methods.password && <Badge variant="secondary">{copy.passwordSet}</Badge>}
            </div>
            <Separator />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <Link2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium">{copy.google}</span>
                  <span className="text-sm break-words text-muted-foreground">
                    {methods.google.linked
                      ? methods.google.email
                        ? copy.googleLinked(methods.google.email)
                        : copy.googleLinkedNoEmail
                      : methods.google.available
                        ? copy.googleNotLinked
                        : copy.googleUnavailable}
                  </span>
                  {methods.google.linked && !methods.password && <span className="mt-1 text-xs text-muted-foreground">{copy.unlinkNeedsPassword}</span>}
                </div>
              </div>
              {methods.google.linked ? (
                methods.password && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setUnlinking(true)}>
                    <Unlink data-icon="inline-start" />
                    {copy.unlink}
                  </Button>
                )
              ) : (
                methods.google.available && (
                  <Button type="button" variant="outline" size="sm" onClick={link} disabled={linking} aria-busy={linking}>
                    {linking ? <Spinner data-icon="inline-start" /> : <Link2 data-icon="inline-start" />}
                    {linking ? copy.linking : copy.link}
                  </Button>
                )
              )}
            </div>
          </>
        )}
      </CardContent>
      <ConfirmDialog
        open={unlinking}
        onOpenChange={setUnlinking}
        title={copy.unlinkTitle}
        description={copy.unlinkDescription}
        confirmLabel={copy.unlink}
        onConfirm={unlink}
      />
    </Card>
  );
}
