import { Transform } from 'class-transformer';
import {
  ValidateBy,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';
import { isValidDate, isValidTimeZone } from './time';

/**
 * Optional in the payload (`undefined` skips validation) but never `null`:
 * the remaining validators run on `null` and reject it. Use for PATCH fields
 * whose column is NOT NULL.
 */
export const OptionalNotNull = (): PropertyDecorator =>
  ValidateIf((_object, value) => value !== undefined);

/** IANA time zone known to the runtime, e.g. "Europe/Berlin". */
export const IsIanaTimeZone = (
  options?: ValidationOptions,
): PropertyDecorator =>
  ValidateBy(
    {
      name: 'isIanaTimeZone',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isValidTimeZone(value),
        defaultMessage: () => '$property must be a valid IANA time zone',
      },
    },
    options,
  );

/** Real calendar date in `YYYY-MM-DD` form. */
export const IsCalendarDate = (
  options?: ValidationOptions,
): PropertyDecorator =>
  ValidateBy(
    {
      name: 'isCalendarDate',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isValidDate(value),
        defaultMessage: () => '$property must be a date in YYYY-MM-DD form',
      },
    },
    options,
  );

/** `HH:MM` from 00:00 to 23:59. */
export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
/** `HH:MM` from 00:00 to 24:00 (end of day). */
export const END_TIME_OF_DAY_PATTERN = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/** Trims string input before validation; other types pass through unchanged. */
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
