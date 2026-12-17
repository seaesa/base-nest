import { z } from 'zod';

/** Types a browser can show safely; html and svg could carry script, so they are refused. */
export const ALLOWED_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
]);

export const fileReadSchema = z
  .object({ id: z.uuid(), name: z.string(), contentType: z.string(), size: z.int(), createdAt: z.date() })
  .meta({ id: 'FileRead' });

export const fileDownloadSchema = z
  .object({ url: z.url().describe('Signed, short-lived; fetch it directly') })
  .meta({ id: 'FileDownload' });

export const fileIdParamsSchema = z.object({ fileId: z.uuid() });
