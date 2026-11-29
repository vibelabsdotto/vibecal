"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { getDictionary } from "@/i18n";
import { useI18n } from "@/i18n/client";
import { api, ApiError } from "@/lib/api";
import type { Locale, User } from "@/lib/types";
import { fieldErrors } from "../format";
import { displayHost } from "../icon-actions";
import { toastError, toastSuccess } from "../notify";
import { OptionSelect } from "../option-select";
import { TimeZoneSelect } from "../time-zone-select";

type Form = Pick<User, "name" | "username" | "timeZone" | "locale" | "timeFormat" | "weekStart">;
const pick = (user: User): Form => ({
  name: user.name,
  username: user.username,
  timeZone: user.timeZone,
  locale: user.locale,
  timeFormat: user.timeFormat,
  weekStart: user.weekStart,
});

/** Profile settings (`PATCH /v1/me`); refreshes the shell so locale and formats apply at once. */
export function ProfileCard({ user, origin }: { user: User; origin: string }) {
  const { t } = useI18n();
  const copy = t.dashboard.settings.profile;
  const router = useRouter();
  const [saved, setSaved] = useState(() => pick(user));
  const [form, setForm] = useState(() => pick(user));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(form), [saved, form]);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      const updated = await api<User>("/v1/me", { method: "PATCH", body: { ...form, name: form.name.trim() } });
      setSaved(pick(updated));
      setForm(pick(updated));
      toastSuccess(getDictionary(updated.locale).dashboard.settings.profile.saved);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "conflict") setErrors({ username: copy.usernameTaken });
      else if (error instanceof ApiError && error.code === "bad_request") {
        const fields = fieldErrors(error.details);
        if (Object.keys(fields).length === 0) fields.username = error.message;
        setErrors(fields);
      } else toastError(error, t);
    } finally {
      setBusy(false);
    }
  }

  const host = displayHost(origin);
  const publicUrl = `${origin}/${form.username}`;

  return (
    <Card id="profile">
      <CardHeader>
        <CardTitle><h2>{copy.title}</h2></CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form id="profile-form" onSubmit={save} noValidate>
          <FieldGroup>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field data-invalid={!!errors.name || undefined}>
                <FieldLabel htmlFor="profile-name">{copy.name}</FieldLabel>
                <Input id="profile-name" value={form.name} autoComplete="name" maxLength={120} aria-invalid={!!errors.name || undefined} onChange={(e) => set("name", e.target.value)} />
                {errors.name && <FieldError>{errors.name}</FieldError>}
              </Field>
              <Field data-invalid={!!errors.username || undefined}>
                <FieldLabel htmlFor="profile-username">{copy.username}</FieldLabel>
                <InputGroup>
                  <InputGroupAddon className="max-w-[55%] pr-0">
                    <InputGroupText className="min-w-0"><span className="truncate">{host}/</span></InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    id="profile-username"
                    value={form.username}
                    maxLength={40}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="pl-0.5"
                    aria-invalid={!!errors.username || undefined}
                    aria-describedby="profile-username-preview"
                    onChange={(e) => set("username", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                  />
                </InputGroup>
                <FieldDescription id="profile-username-preview" className="break-all">
                  {copy.usernameHint}{" "}
                  <a href={publicUrl} target="_blank" rel="noreferrer" className="font-mono text-foreground">{host}/{form.username}</a>
                </FieldDescription>
                {errors.username && <FieldError>{errors.username}</FieldError>}
              </Field>
            </div>
            <Field data-invalid={!!errors.timeZone || undefined}>
              <FieldLabel htmlFor="profile-tz">{copy.timeZone}</FieldLabel>
              <TimeZoneSelect id="profile-tz" value={form.timeZone} invalid={!!errors.timeZone} onChange={(zone) => set("timeZone", zone)} />
              {errors.timeZone && <FieldError>{errors.timeZone}</FieldError>}
            </Field>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="profile-locale">{copy.language}</FieldLabel>
                <OptionSelect
                  id="profile-locale"
                  value={form.locale}
                  onChange={(value) => set("locale", value as Locale)}
                  options={(["de", "en"] as const).map((value) => ({ value, label: copy.languages[value] }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="profile-time-format">{copy.timeFormat}</FieldLabel>
                <OptionSelect
                  id="profile-time-format"
                  value={String(form.timeFormat)}
                  onChange={(value) => set("timeFormat", value === "12" ? 12 : 24)}
                  options={(["24", "12"] as const).map((value) => ({ value, label: copy.timeFormats[value] }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="profile-week-start">{copy.weekStart}</FieldLabel>
                <OptionSelect
                  id="profile-week-start"
                  value={String(form.weekStart)}
                  onChange={(value) => set("weekStart", value === "0" ? 0 : 1)}
                  options={(["1", "0"] as const).map((value) => ({ value, label: copy.weekStarts[value] }))}
                />
              </Field>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="justify-end border-t">
        <Button type="submit" form="profile-form" disabled={busy || !dirty} aria-busy={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {busy ? t.dashboard.shared.saving : t.dashboard.shared.save}
        </Button>
      </CardFooter>
    </Card>
  );
}
