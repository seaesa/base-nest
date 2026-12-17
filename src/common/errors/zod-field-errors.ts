import type { ZodError } from 'zod';

import type { FieldError } from './error-code';

/** Zod issues as field errors: `missing` and `null_not_allowed` read better than `invalid_type`. */
export function fieldErrorsOf(error: ZodError): FieldError[] {
  return error.issues.map((issue) => {
    const field = issue.path.map(String).join('.');
    if (issue.code === 'invalid_type' && issue.input === undefined) {
      return { field, code: 'missing', message: 'Required' };
    }
    if (issue.code === 'invalid_type' && issue.input === null) {
      return { field, code: 'null_not_allowed', message: 'May not be null' };
    }
    return { field, code: issue.code, message: issue.message };
  });
}
