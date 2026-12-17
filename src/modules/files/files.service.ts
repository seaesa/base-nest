import { Injectable, HttpStatus } from '@nestjs/common';

import type { AuthUser } from '@/common/auth/auth-user';
import { AppException } from '@/common/errors/app.exception';
import { AppConfig } from '@/config/app-config';
import type { StoredFile } from '@/generated/prisma/client';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { StorageService } from '@/infra/storage/storage.service';

import { ALLOWED_TYPES } from './files.schemas';

const NAME_MAX = 255;

interface Upload {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: AppConfig,
  ) {}

  async upload(user: AuthUser, file: Upload | undefined): Promise<StoredFile> {
    if (!file)
      throw new AppException(HttpStatus.UNPROCESSABLE_ENTITY, 'validation_error', 'Send the file in the `file` field', {
        field: 'file',
      });
    if (file.buffer.length > this.config.get('MAX_UPLOAD_BYTES')) {
      throw new AppException(HttpStatus.PAYLOAD_TOO_LARGE, 'file_too_large', 'File is too large', { field: 'file' });
    }
    if (!ALLOWED_TYPES.has(file.mimetype)) {
      throw new AppException(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
        'file_type_not_allowed',
        'This file type is not accepted',
        { field: 'file' },
      );
    }
    const stored = await this.storage.put(file.buffer, file.mimetype);
    return this.prisma.storedFile.create({
      data: {
        ownerId: user.id,
        name: file.originalname.slice(0, NAME_MAX),
        contentType: file.mimetype,
        size: stored.size,
        storageKey: stored.key,
      },
    });
  }

  async downloadUrl(user: AuthUser, id: string): Promise<string> {
    const file = await this.prisma.storedFile.findUnique({ where: { id } });
    if (file?.ownerId !== user.id) throw AppException.notFound('File');
    return this.storage.downloadUrl(file.storageKey, file.name);
  }
}
