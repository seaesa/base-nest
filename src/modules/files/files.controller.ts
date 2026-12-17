import { Controller, Param, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import type { AuthUser } from '@/common/auth/auth-user';
import { CurrentUser } from '@/common/auth/current-user.decorator';
import { Endpoint } from '@/common/http/endpoint.decorator';
import type { ParamsOf, ResultOf } from '@/common/http/route';

import { filesRoutes as r } from './files.routes';
import { FilesService } from './files.service';

/** Multer refuses anything bigger than this before it reaches memory; the service checks the real limit. */
const MULTER_CEILING_BYTES = 52_428_800; // 50 MiB

@Controller()
export class FilesController {
  constructor(private readonly files: FilesService) {}

  // shortcut: the upload is buffered in memory; stream it to S3 when files grow past a few MB.
  @Endpoint(r.upload)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MULTER_CEILING_BYTES, files: 1 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<ResultOf<typeof r.upload>> {
    return this.files.upload(user, file);
  }

  @Endpoint(r.download)
  async download(
    @CurrentUser() user: AuthUser,
    @Param() params: ParamsOf<typeof r.download>,
  ): Promise<ResultOf<typeof r.download>> {
    return { url: await this.files.downloadUrl(user, params.fileId) };
  }
}
