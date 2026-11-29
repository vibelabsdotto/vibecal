"use client";

import { Plus, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from "@/components/ui/empty";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { AdminUser, InstanceSettings, Role, User } from "@/lib/types";
import { ConfirmDialog } from "../confirm-dialog";
import { fieldErrors } from "../format";
import { LoadError } from "../load-error";
import { toastError, toastFailure, toastSuccess } from "../notify";
import { OptionSelect } from "../option-select";

type Props = {
  user: User;
  initialUsers: AdminUser[] | null;
  initialSettings: InstanceSettings | null;
  googleSignIn: boolean;
};

/** `/admin`: public registration switch and account management. */
export function AdminView({ user, initialUsers, initialSettings, googleSignIn }: Props) {
  return (
    <>
      <RegistrationCard initial={initialSettings} />
      <UsersCard user={user} initial={initialUsers} googleSignIn={googleSignIn} />
    </>
  );
}

function RegistrationCard({ initial }: { initial: InstanceSettings | null }) {
  const { t } = useI18n();
  const copy = t.dashboard.admin.registration;
  const [settings, setSettings] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function toggle(signupOpen: boolean) {
    setSaving(true);
    try {
      const next = await api<InstanceSettings>("/v1/admin/settings", { method: "PATCH", body: { signupOpen } });
      setSettings(next);
      toastSuccess(next.signupOpen ? copy.opened : copy.closed);
    } catch (error) {
      toastError(error, t);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card id="registration" className="scroll-mt-6">
      <CardContent>
        {settings === null ? (
          <LoadError />
        ) : (
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="signup-open">{copy.title}</FieldLabel>
              <FieldDescription>{copy.description}</FieldDescription>
            </FieldContent>
            <Switch id="signup-open" checked={settings.signupOpen} disabled={saving} onCheckedChange={(checked) => toggle(checked)} />
          </Field>
        )}
      </CardContent>
    </Card>
  );
}

function UsersCard({ user, initial, googleSignIn }: { user: User; initial: AdminUser[] | null; googleSignIn: boolean }) {
  const { t, locale } = useI18n();
  const copy = t.dashboard.admin.users;
  const router = useRouter();
  const [users, setUsers] = useState(initial);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [savingRole, setSavingRole] = useState<string | null>(null);

  const roleOptions = (["user", "admin"] as const).map((role) => ({ value: role, label: copy.roles[role] }));
  const created = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: user.timeZone }).format(new Date(iso));

  async function changeRole(target: AdminUser, role: Role) {
    if (role === target.role) return;
    setSavingRole(target.id);
    try {
      const updated = await api<AdminUser>(`/v1/admin/users/${encodeURIComponent(target.id)}`, { method: "PATCH", body: { role } });
      if (updated.id === user.id && updated.role !== "admin") {
        router.replace("/bookings");
        router.refresh();
        return;
      }
      setUsers((current) => current?.map((row) => (row.id === updated.id ? updated : row)) ?? null);
      toastSuccess(copy.roleChanged);
    } catch (error) {
      if (error instanceof ApiError && error.code === "conflict") toastFailure(t.dashboard.shared.requestFailed, copy.lastAdmin);
      else toastError(error, t);
    } finally {
      setSavingRole(null);
    }
  }

  async function remove(): Promise<boolean> {
    if (!deleteTarget) return false;
    try {
      await api(`/v1/admin/users/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      setUsers((current) => current?.filter((row) => row.id !== deleteTarget.id) ?? null);
      toastSuccess(copy.deleted);
      return true;
    } catch (error) {
      toastError(error, t);
      return false;
    }
  }

  const roleSelect = (row: AdminUser, className?: string) => (
    <OptionSelect
      className={className}
      value={row.role}
      options={roleOptions}
      disabled={savingRole === row.id}
      aria-label={copy.roleLabel(row.name)}
      onChange={(value) => changeRole(row, value === "admin" ? "admin" : "user")}
    />
  );

  const signInBadges = (row: AdminUser) => (
    <div className="flex flex-wrap gap-1">
      {row.hasPassword && <Badge variant="secondary">{copy.password}</Badge>}
      {row.googleSignInLinked && <Badge variant="secondary">{copy.google}</Badge>}
      {!row.hasPassword && !row.googleSignInLinked && <span className="text-sm text-muted-foreground">{copy.noSignIn}</span>}
    </div>
  );

  const calendarBadge = (row: AdminUser) =>
    row.calendarConnected ? <Badge variant="outline">{copy.calendarConnected}</Badge> : <span className="text-sm text-muted-foreground">{copy.calendarMissing}</span>;

  const deleteButton = (row: AdminUser) =>
    row.id === user.id ? null : (
      <Button type="button" variant="ghost" size="icon-sm" onClick={() => setDeleteTarget(row)} aria-label={copy.deleteLabel(row.name)} title={copy.deleteLabel(row.name)}>
        <Trash2 />
      </Button>
    );

  const identity = (row: AdminUser) => (
    <div className="flex min-w-0 flex-col">
      <span className="flex flex-wrap items-center gap-2 font-medium break-words">
        {row.name}
        {row.id === user.id && <Badge variant="outline">{copy.you}</Badge>}
      </span>
      <span className="text-sm break-all text-muted-foreground">{row.email}</span>
      <span className="font-mono text-xs text-muted-foreground">/{row.username}</span>
    </div>
  );

  return (
    <Card id="users" className="scroll-mt-6">
      <CardHeader>
        <CardTitle><h2>{copy.title}</h2></CardTitle>
        <CardDescription>{copy.description}</CardDescription>
        {users !== null && (
          <CardAction>
            <Button type="button" size="sm" onClick={() => setCreating(true)}>
              <Plus data-icon="inline-start" />
              {copy.create}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {users === null ? (
          <LoadError />
        ) : users.length === 0 ? (
          <Empty className="border py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Users /></EmptyMedia>
              <EmptyDescription>{copy.description}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{copy.name}</TableHead>
                    <TableHead scope="col">{copy.role}</TableHead>
                    <TableHead scope="col">{copy.signIn}</TableHead>
                    <TableHead scope="col">{copy.calendar}</TableHead>
                    <TableHead scope="col" className="text-right">{copy.upcoming}</TableHead>
                    <TableHead scope="col" className="hidden lg:table-cell">{copy.created}</TableHead>
                    <TableHead scope="col" className="text-right"><span className="sr-only">{t.dashboard.shared.actions}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="max-w-64 whitespace-normal">{identity(row)}</TableCell>
                      <TableCell>{roleSelect(row, "w-32")}</TableCell>
                      <TableCell>{signInBadges(row)}</TableCell>
                      <TableCell>{calendarBadge(row)}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.upcomingBookings}</TableCell>
                      <TableCell className="hidden text-muted-foreground lg:table-cell"><time dateTime={row.createdAt}>{created(row.createdAt)}</time></TableCell>
                      <TableCell className="text-right">{deleteButton(row)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="flex flex-col gap-3 md:hidden">
              {users.map((row) => (
                <li key={row.id} className="flex flex-col gap-3 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    {identity(row)}
                    {deleteButton(row)}
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
                    <dt className="text-muted-foreground">{copy.role}</dt>
                    <dd>{roleSelect(row)}</dd>
                    <dt className="text-muted-foreground">{copy.signIn}</dt>
                    <dd>{signInBadges(row)}</dd>
                    <dt className="text-muted-foreground">{copy.calendar}</dt>
                    <dd>{calendarBadge(row)}</dd>
                    <dt className="text-muted-foreground">{copy.upcoming}</dt>
                    <dd>{copy.upcomingCount(row.upcomingBookings)}</dd>
                    <dt className="text-muted-foreground">{copy.created}</dt>
                    <dd><time dateTime={row.createdAt}>{created(row.createdAt)}</time></dd>
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
      {creating && (
        <CreateUserDialog
          googleSignIn={googleSignIn}
          onClose={() => setCreating(false)}
          onCreated={(row) => setUsers((current) => [...(current ?? []), row])}
        />
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={copy.deleteTitle}
        description={deleteTarget ? copy.deleteDescription(deleteTarget.name, deleteTarget.email) : ""}
        confirmLabel={t.dashboard.shared.delete}
        onConfirm={remove}
      />
    </Card>
  );
}

type CreateForm = { name: string; email: string; role: Role; password: string };

function CreateUserDialog({ googleSignIn, onClose, onCreated }: { googleSignIn: boolean; onClose: () => void; onCreated: (row: AdminUser) => void }) {
  const { t } = useI18n();
  const copy = t.dashboard.admin.dialog;
  const roles = t.dashboard.admin.users.roles;
  const [form, setForm] = useState<CreateForm>({ name: "", email: "", role: "user", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof CreateForm>(key: K, value: CreateForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !form.name.trim() || !form.email.trim()) return;
    setBusy(true);
    setErrors({});
    try {
      const created = await api<AdminUser>("/v1/admin/users", {
        method: "POST",
        body: { name: form.name.trim(), email: form.email.trim(), role: form.role, ...(form.password ? { password: form.password } : {}) },
      });
      onCreated(created);
      toastSuccess(copy.created);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.code === "conflict") setErrors({ email: copy.emailTaken });
      else if (error instanceof ApiError && error.code === "bad_request") setErrors(fieldErrors(error.details));
      else toastError(error, t);
    } finally {
      setBusy(false);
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
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <form id="create-user" onSubmit={submit} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.name || undefined}>
              <FieldLabel htmlFor="new-user-name">{copy.name}</FieldLabel>
              <Input id="new-user-name" value={form.name} autoFocus maxLength={120} autoComplete="off" aria-invalid={!!errors.name || undefined} onChange={(e) => set("name", e.target.value)} />
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </Field>
            <Field data-invalid={!!errors.email || undefined}>
              <FieldLabel htmlFor="new-user-email">{copy.email}</FieldLabel>
              <Input id="new-user-email" type="email" value={form.email} autoComplete="off" placeholder="name@example.com" aria-invalid={!!errors.email || undefined} onChange={(e) => set("email", e.target.value)} />
              {errors.email && <FieldError>{errors.email}</FieldError>}
            </Field>
            <Field>
              <FieldLabel htmlFor="new-user-role">{copy.role}</FieldLabel>
              <OptionSelect
                id="new-user-role"
                value={form.role}
                options={(["user", "admin"] as const).map((role) => ({ value: role, label: roles[role] }))}
                onChange={(value) => set("role", value === "admin" ? "admin" : "user")}
              />
            </Field>
            <Field data-invalid={!!errors.password || undefined}>
              <FieldLabel htmlFor="new-user-password">{copy.password}</FieldLabel>
              <Input
                id="new-user-password"
                type="password"
                value={form.password}
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                aria-invalid={!!errors.password || undefined}
                aria-describedby="new-user-password-hint"
                onChange={(e) => set("password", e.target.value)}
              />
              <FieldDescription id="new-user-password-hint">
                {t.common.auth.passwordHint} {googleSignIn ? copy.passwordHint : copy.passwordHintNoGoogle}
              </FieldDescription>
              {errors.password && <FieldError>{errors.password}</FieldError>}
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t.dashboard.shared.cancel}</Button>
          <Button type="submit" form="create-user" disabled={busy || !form.name.trim() || !form.email.trim()} aria-busy={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            {busy ? t.dashboard.shared.creating : t.dashboard.admin.users.create}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
