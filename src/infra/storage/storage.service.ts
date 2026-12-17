import { createHash } from 'node:crypto';

import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';

import { AppConfig } from '@/config/app-config';

export interface StoredObject {
  key: string;
  sha256: string;
  size: number;
}

/** Immutable, content-addressed objects on any S3-compatible store. */
@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private bucketReady: Promise<void> | undefined;

  constructor(private readonly config: AppConfig) {
    this.bucket = config.get('STORAGE_BUCKET');
    const endpoint = config.get('STORAGE_ENDPOINT_URL');
    this.client = new S3Client({
      region: config.get('STORAGE_REGION'),
      ...(endpoint ? { endpoint } : {}),
      // Self-hosted S3 serves buckets as a path, not as a subdomain.
      forcePathStyle: Boolean(endpoint),
      credentials: {
        accessKeyId: config.get('STORAGE_ACCESS_KEY'),
        secretAccessKey: config.get('STORAGE_SECRET_KEY'),
      },
    });
  }

  async put(data: Buffer, contentType: string): Promise<StoredObject> {
    await this.ensureBucket();
    const sha256 = createHash('sha256').update(data).digest('hex');
    const key = `sha256/${sha256.slice(0, 2)}/${sha256}`;
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType }),
    );
    return { key, sha256, size: data.length };
  }

  /** A short-lived link the client downloads from directly, with the original file name. */
  downloadUrl(key: string, fileName: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    });
    return getSignedUrl(this.client, command, { expiresIn: this.config.get('DOWNLOAD_URL_TTL_SECONDS') });
  }

  private ensureBucket(): Promise<void> {
    this.bucketReady ??= this.createBucket().catch((error: unknown) => {
      this.bucketReady = undefined;
      throw error;
    });
    return this.bucketReady;
  }

  private async createBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }
  }
}
