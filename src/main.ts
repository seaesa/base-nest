import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppConfig } from '@/config/app-config';

import { AppModule } from './app.module';
import { setupHttp } from './http-setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  setupHttp(app);
  await app.listen(app.get(AppConfig).get('PORT'));
}

void bootstrap();
