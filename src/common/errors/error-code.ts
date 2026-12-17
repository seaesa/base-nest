import { z } from 'zod';

/** Stable codes clients branch on. Adding one is safe; renaming or removing one is breaking. */
const ERROR_CODES = [
  'bad_request',
  'unauthorized',
  'invalid_credentials',
  'wrong_password',
  'invalid_token',
  'account_disabled',
  'email_not_verified',
  'email_already_verified',
  'forbidden',
  'not_found',
  'conflict',
  'email_taken',
  'file_too_large',
  'file_type_not_allowed',
  'own_access_required',
  'validation_error',
  'rate_limited',
  'http_error',
  'internal_error',
] as const;

const errorCodeSchema = z.enum(ERROR_CODES).meta({ id: 'ErrorCode' });
export type ErrorCode = (typeof ERROR_CODES)[number];

const fieldErrorSchema = z
  .object({
    field: z.string().describe('Dot path of the input field, e.g. `items.0.title`'),
    code: z.string(),
    message: z.string(),
    params: z.record(z.string(), z.unknown()).optional(),
  })
  .meta({ id: 'FieldError' });
export type FieldError = z.output<typeof fieldErrorSchema>;

/** RFC 9457 problem details, plus `code` and `errors`. */
export const problemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.int(),
    detail: z.string(),
    instance: z.string(),
    code: errorCodeSchema,
    errors: z.array(fieldErrorSchema).optional(),
    requestId: z.string().optional(),
  })
  .meta({ id: 'ErrorResponse' });
export type Problem = z.output<typeof problemSchema>;
