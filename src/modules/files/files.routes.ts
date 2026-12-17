import { HttpStatus } from '@nestjs/common';

import { defineRoute } from '@/common/http/route';

import { fileDownloadSchema, fileIdParamsSchema, fileReadSchema } from './files.schemas';

const tag = 'files';

export const filesRoutes = {
  upload: defineRoute({
    method: 'POST',
    path: 'files',
    operationId: 'upload_file',
    tag,
    auth: 'verified',
    status: HttpStatus.CREATED,
    summary: 'Upload one file (multipart field `file`)',
    multipart: { file: 'file' },
    errors: [HttpStatus.PAYLOAD_TOO_LARGE, HttpStatus.UNSUPPORTED_MEDIA_TYPE],
    response: fileReadSchema,
  }),
  download: defineRoute({
    method: 'GET',
    path: 'files/:fileId/download',
    operationId: 'download_file',
    tag,
    auth: 'verified',
    summary: 'A signed link to your file',
    params: fileIdParamsSchema,
    response: fileDownloadSchema,
  }),
};
