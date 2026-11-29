"use client";

import { Check, Copy, KeyRound, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from "@/components/ui/empty";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { ApiToken, User } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { fieldErrors, formatDateTime } from "../format";
import { LoadError } from "../load-error";
import { toastError, toastSuccess } from "../notify";

/** API tokens: list with prefix and usage, create (token shown once), revoke. */
export function TokensCard({ initial, user, origin }: { initial: ApiToken[] | null; user: User; origin: string }) {
  const { t, locale } = useI18n();
  const copy = t.dashboard.settings.tokens;
  const [tokens, setTokens] = useState(initial);
  const [creating, setCreating] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiToken | null>(null);

  async function revoke(): Promise<boolean> {
    if (!revokeTarget) return false;
    try {
      await api(`/v1/tokens/${encodeURIComponent(revokeTarget.id)}`, { method: "DELETE" });
      setTokens((current) => current?.filter((token) => token.id !== revokeTarget.id) ?? null);
      toastSuccess(copy.revoked);
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  const date = (iso: string) => formatDateTime(iso, locale, user.timeFormat, user.timeZone);

  return (
    <Card id="tokens" className="scroll-mt-6">
      <CardHeader>
        <CardTitle><h2>{copy.title}</h2></CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        {tokens !== null && (
          <CardAction>
            <Button type="button" variant="outline" size="sm" onClick={() => setCreating(true)}>
              <Plus data-icon="inline-start" />
              {copy.create}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {tokens === null ? (
          <LoadError />
        ) : tokens.length === 0 ? (
          <Empty className="border py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon"><KeyRound /></EmptyMedia>
              <EmptyDescription>{copy.empty}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{copy.name}</TableHead>
                <TableHead scope="col" className="hidden sm:table-cell">{copy.prefix}</TableHead>
                <TableHead scope="col" className="hidden md:table-cell">{copy.created}</TableHead>
                <TableHead scope="col" className="hidden md:table-cell">{copy.lastUsed}</TableHead>
                <TableHead scope="col" className="text-right"><span className="sr-only">{t.dashboard.shared.actions}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tokens.map((token) => (
                <TableRow key={token.id}>
                  <TableCell className="max-w-48 whitespace-normal">
                    <span className="font-medium break-words">{token.name}</span>
                    <span className="mt-1 block font-mono text-xs text-muted-foreground sm:hidden">{token.prefix}…</span>
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs text-muted-foreground sm:table-cell">{token.prefix}…</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell"><time dateTime={token.createdAt}>{date(token.createdAt)}</time></TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {token.lastUsedAt ? <time dateTime={token.lastUsedAt}>{date(token.lastUsedAt)}</time> : copy.never}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setRevokeTarget(token)} aria-label={copy.revokeLabel(token.name)}>
                      <Trash2 data-icon="inline-start" />
                      {copy.revoke}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {creating && (
        <CreateTokenDialog
          origin={origin}
          onClose={() => setCreating(false)}
          onCreated={(token) => setTokens((current) => [token, ...(current ?? [])])}
        />
      )}
      <ConfirmDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title={copy.revokeTitle}
        description={revokeTarget ? copy.revokeDescription(revokeTarget.name) : ""}
        confirmLabel={copy.revoke}
        onConfirm={revoke}
      />
    </Card>
  );
}

function CreateTokenDialog({ origin, onClose, onCreated }: { origin: string; onClose: () => void; onCreated: (token: ApiToken) => void }) {
  const { t } = useI18n();
  const copy = t.dashboard.settings.tokens.dialog;
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api<{ token: string; item: ApiToken }>("/v1/tokens", { method: "POST", body: { name: name.trim() } });
      setToken(created.token);
      onCreated(created.item);
    } catch (err) {
      const fields = err instanceof ApiError ? fieldErrors(err.details) : {};
      if (fields.name) setError(fields.name);
      else toastError(err, t);
    } finally {
      setBusy(false);
    }
  }

  async function copyToken() {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch (err) {
      toastError(err, t, t.common.ui.copyFailed);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next, details) => {
        if (!next && busy) details.cancel();
        else if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{token ? copy.createdTitle : copy.title}</DialogTitle>
          {!token && <DialogDescription>{copy.description}</DialogDescription>}
        </DialogHeader>
        {token ? (
          <div className="flex min-w-0 flex-col gap-3">
            <Alert>
              <ShieldAlert />
              <AlertDescription className="text-foreground">{copy.warning}</AlertDescription>
            </Alert>
            <div className="flex min-w-0 items-start gap-2">
              <code className="min-w-0 flex-1 rounded-md bg-muted p-2.5 font-mono text-xs break-all select-all">{token}</code>
              <Button type="button" variant="outline" size="icon" onClick={copyToken} aria-label={copied ? t.common.ui.copied : t.common.ui.copy} title={t.common.ui.copy}>
                {copied ? <Check /> : <Copy />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{copy.cliHint}</p>
            <code className="rounded-md bg-muted p-2.5 font-mono text-xs break-all">
              vibecal context add default --url {origin} && echo &lt;token&gt; | vibecal auth login --token-stdin
            </code>
          </div>
        ) : (
          <form id="create-token" onSubmit={submit} noValidate>
            <FieldGroup>
              <Field data-invalid={!!error || undefined}>
                <FieldLabel htmlFor="token-name">{copy.name}</FieldLabel>
                <Input id="token-name" value={name} autoFocus maxLength={100} placeholder={copy.namePlaceholder} aria-invalid={!!error || undefined} onChange={(e) => setName(e.target.value)} />
                {error && <FieldError>{error}</FieldError>}
              </Field>
            </FieldGroup>
          </form>
        )}
        <DialogFooter>
          {token ? (
            <Button type="button" onClick={onClose}>{copy.done}</Button>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t.dashboard.shared.cancel}</Button>
              <Button type="submit" form="create-token" disabled={busy || !name.trim()} aria-busy={busy}>
                {busy && <Spinner data-icon="inline-start" />}
                {busy ? t.dashboard.shared.creating : t.dashboard.settings.tokens.create}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
