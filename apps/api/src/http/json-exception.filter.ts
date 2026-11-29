import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  ValidationError,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  ApiError,
  type ApiErrorBody,
  type ApiErrorCode,
} from '../common/api-error';

const SERVICE_UNAVAILABLE: number = HttpStatus.SERVICE_UNAVAILABLE;

const CODE_BY_STATUS: Partial<Record<number, ApiErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: 'bad_request',
  [HttpStatus.UNAUTHORIZED]: 'unauthorized',
  [HttpStatus.FORBIDDEN]: 'forbidden',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'not_found',
  [HttpStatus.CONFLICT]: 'conflict',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'payload_too_large',
  [HttpStatus.TOO_MANY_REQUESTS]: 'rate_limited',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'calendar_unavailable',
};

const DEFAULT_MESSAGE: Record<ApiErrorCode, string> = {
  bad_request: 'Invalid request',
  unauthorized: 'Authentication required',
  forbidden: 'This action requires an admin account',
  not_found: 'Not found',
  conflict: 'Conflict',
  slot_unavailable: 'This time slot is no longer available',
  calendar_not_connected: 'Google Calendar is not connected',
  calendar_unavailable: 'Google Calendar is unavailable, please try again',
  rate_limited: 'Too many requests, please slow down',
  booking_limit: 'Too many bookings, please try again later',
  captcha_failed: 'The captcha could not be verified, please try again',
  payload_too_large: 'Request body too large',
  internal_error: 'Internal server error',
};

/** Field errors as `{ "rules.0.start": ["must be HH:MM"] }`. */
export type ValidationDetails = Record<string, string[]>;

export function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): ValidationDetails {
  const details: ValidationDetails = {};
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) details[path] = Object.values(error.constraints);
    if (error.children?.length) {
      Object.assign(details, flattenValidationErrors(error.children, path));
    }
  }
  return details;
}

/** ValidationPipe `exceptionFactory`: 400 bad_request with field details. */
export function validationException(errors: ValidationError[]): ApiError {
  return new ApiError(
    HttpStatus.BAD_REQUEST,
    'bad_request',
    'Validation failed',
    flattenValidationErrors(errors),
  );
}

/**
 * Renders every error in the contract §7 shape `{ error, message, details? }`.
 * 5xx (except calendar_unavailable) are logged and reported as internal_error.
 */
@Catch()
export class JsonExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(JsonExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest<Request>();
    const { status, body } = this.toBody(exception);
    if (status >= 500 && body.error === 'internal_error') {
      this.logger.error(
        `${request.method} ${request.originalUrl} failed`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    response.status(status).json(body);
  }

  private toBody(exception: unknown): { status: number; body: ApiErrorBody } {
    if (exception instanceof ApiError) {
      return { status: exception.getStatus(), body: exception.body };
    }
    if (exception instanceof ThrottlerException) {
      return {
        status: HttpStatus.TOO_MANY_REQUESTS,
        body: { error: 'rate_limited', message: DEFAULT_MESSAGE.rate_limited },
      };
    }
    const parserError = bodyParserError(exception);
    if (parserError) return parserError;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500 && status !== SERVICE_UNAVAILABLE) {
        return internalError();
      }
      const code = CODE_BY_STATUS[status] ?? 'bad_request';
      return {
        status,
        body: {
          error: code,
          message: messageOf(exception) ?? DEFAULT_MESSAGE[code],
        },
      };
    }
    return internalError();
  }
}

function internalError(): { status: number; body: ApiErrorBody } {
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: { error: 'internal_error', message: DEFAULT_MESSAGE.internal_error },
  };
}

function messageOf(exception: HttpException): string | undefined {
  const raw = exception.getResponse();
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object' && raw !== null) {
    const message = (raw as { message?: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.map(String).join('; ');
  }
  return undefined;
}

function bodyParserError(
  exception: unknown,
): { status: number; body: ApiErrorBody } | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const type = (exception as { type?: unknown }).type;
  if (type === 'entity.too.large') {
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      body: {
        error: 'payload_too_large',
        message: DEFAULT_MESSAGE.payload_too_large,
      },
    };
  }
  if (type === 'entity.parse.failed') {
    return {
      status: HttpStatus.BAD_REQUEST,
      body: { error: 'bad_request', message: 'Malformed JSON body' },
    };
  }
  return null;
}
