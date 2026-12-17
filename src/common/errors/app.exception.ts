import { HttpStatus } from '@nestjs/common';

import type { ErrorCode, FieldError } from './error-code';

interface AppExceptionOptions {
  /** Binds the error to one input field (camelCase), so a client can show it there. */
  field?: string;
  errors?: FieldError[];
  headers?: Record<string, string>;
  cause?: unknown;
}

/** The only exception services throw; `ProblemFilter` turns it into a problem response. */
export class AppException extends Error {
  readonly errors: FieldError[] | undefined;
  readonly headers: Record<string, string> | undefined;

  constructor(
    readonly status: HttpStatus,
    readonly code: ErrorCode,
    message: string,
    options: AppExceptionOptions = {},
  ) {
    super(message, { cause: options.cause });
    this.headers = options.headers;
    this.errors = options.errors ?? (options.field ? [{ field: options.field, code, message }] : undefined);
  }

  static notFound(what: string): AppException {
    return new AppException(HttpStatus.NOT_FOUND, 'not_found', `${what} not found`);
  }

  static unauthorized(code: ErrorCode, message: string): AppException {
    return new AppException(HttpStatus.UNAUTHORIZED, code, message);
  }

  static forbidden(message = 'Not allowed', code: ErrorCode = 'forbidden'): AppException {
    return new AppException(HttpStatus.FORBIDDEN, code, message);
  }
}
