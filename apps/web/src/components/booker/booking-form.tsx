"use client";

import { Info } from "lucide-react";
import type { FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/client";
import { turnstileSiteKey } from "@/lib/env";
import { Turnstile } from "./turnstile";

export type BookingDetails = { name: string; email: string; notes: string; website: string };
export type BookingFieldErrors = Partial<Record<"name" | "email" | "notes", string>>;

type Props = {
  values: BookingDetails;
  onChange: (values: BookingDetails) => void;
  errors: BookingFieldErrors;
  formError: string | null;
  submitting: boolean;
  rescheduling: boolean;
  /** Focus the first editable field (desktop only; on phones it would pop the keyboard over the summary). */
  autoFocus: boolean;
  onBack: () => void;
  onSubmit: () => void;
  /** Current Turnstile token (only used when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set). */
  captchaToken: string | null;
  /** Changing it remounts the widget for a fresh single-use token. */
  captchaNonce: number;
  onCaptchaToken: (token: string | null) => void;
};

/** Booking form step: name, email, notes, the hidden `website` honeypot and the optional Turnstile widget. */
export function BookingForm({
  values,
  onChange,
  errors,
  formError,
  submitting,
  rescheduling,
  autoFocus,
  onBack,
  onSubmit,
  captchaToken,
  captchaNonce,
  onCaptchaToken,
}: Props) {
  const { t, locale } = useI18n();
  const captchaPending = turnstileSiteKey !== null && captchaToken === null;
  const set = (field: keyof BookingDetails) => (event: { target: { value: string } }) => onChange({ ...values, [field]: event.target.value });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!submitting && !captchaPending) onSubmit();
  }

  return (
    <form onSubmit={submit} aria-busy={submitting} className="relative flex flex-col gap-6">
      <FieldGroup>
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor="booking-name">
            {t.booker.form.name} <span className="text-muted-foreground" aria-hidden="true">*</span>
          </FieldLabel>
          <Input
            id="booking-name"
            name="name"
            autoComplete="name"
            required
            maxLength={120}
            value={values.name}
            onChange={set("name")}
            readOnly={rescheduling}
            aria-invalid={Boolean(errors.name)}
            className="read-only:bg-muted/50 read-only:text-muted-foreground"
            autoFocus={autoFocus && !rescheduling}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor="booking-email">
            {t.booker.form.email} <span className="text-muted-foreground" aria-hidden="true">*</span>
          </FieldLabel>
          <Input
            id="booking-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={values.email}
            onChange={set("email")}
            readOnly={rescheduling}
            aria-invalid={Boolean(errors.email)}
            className="read-only:bg-muted/50 read-only:text-muted-foreground"
          />
          {errors.email && <FieldError>{errors.email}</FieldError>}
          {rescheduling && <FieldDescription>{t.booker.form.rescheduleLocked}</FieldDescription>}
        </Field>
        <Field data-invalid={Boolean(errors.notes)}>
          <FieldLabel htmlFor="booking-notes">{t.booker.form.notes}</FieldLabel>
          <Textarea
            id="booking-notes"
            name="notes"
            rows={4}
            maxLength={2000}
            placeholder={t.booker.form.notesPlaceholder}
            value={values.notes}
            onChange={set("notes")}
            aria-invalid={Boolean(errors.notes)}
            className="min-h-24"
            autoFocus={autoFocus && rescheduling}
          />
          {errors.notes && <FieldError>{errors.notes}</FieldError>}
        </Field>
        <div aria-hidden="true" className="absolute -left-[10000px] top-auto size-px overflow-hidden">
          <label htmlFor="booking-website">{t.booker.form.honeypot}</label>
          <input id="booking-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={values.website} onChange={set("website")} />
        </div>
      </FieldGroup>

      {turnstileSiteKey && <Turnstile key={captchaNonce} siteKey={turnstileSiteKey} language={locale} onToken={onCaptchaToken} />}

      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {t.booker.form.invitationHint}
      </p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" size="lg" onClick={onBack} disabled={submitting}>
          {t.booker.booker.back}
        </Button>
        <Button type="submit" size="lg" disabled={submitting || captchaPending} className="sm:min-w-40">
          {submitting && <Spinner data-icon="inline-start" />}
          {submitting ? t.booker.form.submitting : rescheduling ? t.booker.form.confirmReschedule : t.booker.form.confirm}
        </Button>
      </div>
    </form>
  );
}
