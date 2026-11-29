import { HttpException, HttpStatus } from '@nestjs/common';

/** Error codes of contract §7 plus the generic server-side ones. */
export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'slot_unavailable'
  | 'calendar_not_connected'
  | 'calendar_unavailable'
  | 'rate_limited'
  | 'booking_limit'
  | 'captcha_failed'
  | 'payload_too_large'
  | 'internal_error';

export interface ApiErrorBody {
  error: ApiErrorCode;
  message: string;
  details?: unknown;
}

/**
 * Throw this from services and controllers; the JSON exception filter renders
 * it as `{ error, message, details? }` with the given HTTP status.
 */
export class ApiError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(
      { error: code, message, ...(details === undefined ? {} : { details }) },
      status,
    );
  }

  get body(): ApiErrorBody {
    return this.getResponse() as ApiErrorBody;
  }
}

export const badRequest = (message: string, details?: unknown): ApiError =>
  new ApiError(HttpStatus.BAD_REQUEST, 'bad_request', message, details);

export const unauthorized = (message = 'Authentication required'): ApiError =>
  new ApiError(HttpStatus.UNAUTHORIZED, 'unauthorized', message);

export const forbidden = (
  message = 'This action requires an admin account',
): ApiError => new ApiError(HttpStatus.FORBIDDEN, 'forbidden', message);

export const notFound = (message = 'Not found'): ApiError =>
  new ApiError(HttpStatus.NOT_FOUND, 'not_found', message);

export const conflict = (message: string, details?: unknown): ApiError =>
  new ApiError(HttpStatus.CONFLICT, 'conflict', message, details);

export const slotUnavailable = (
  message = 'This time slot is no longer available',
): ApiError => new ApiError(HttpStatus.CONFLICT, 'slot_unavailable', message);

export const calendarNotConnected = (
  message = 'Google Calendar is not connected',
): ApiError =>
  new ApiError(HttpStatus.CONFLICT, 'calendar_not_connected', message);

export const calendarUnavailable = (
  message = 'Google Calendar is unavailable, please try again',
): ApiError =>
  new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'calendar_unavailable', message);

export const bookingLimit = (message: string): ApiError =>
  new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'booking_limit', message);

export const captchaFailed = (
  message = 'The captcha could not be verified, please try again',
): ApiError => new ApiError(HttpStatus.BAD_REQUEST, 'captcha_failed', message);
