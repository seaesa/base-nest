import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';

import { AppConfig } from '@/config/app-config';
import { AppConfigModule } from '@/config/app-config.module';

import { loggerParams } from './logger';
import { MailService } from './mail/mail.service';
import { PrismaService } from './prisma/prisma.service';
import { JOB_DEFAULTS, QUEUE } from './queue/queues';
import { RedisService } from './redis/redis.service';
import { StorageService } from './storage/storage.service';

/** Cross-cutting services shared by the API and the worker. */
@Global()
@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRootAsync({ inject: [AppConfig], useFactory: loggerParams }),
    BullModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        connection: { url: config.get('REDIS_URL') },
        defaultJobOptions: JOB_DEFAULTS,
      }),
    }),
    BullModule.registerQueue({ name: QUEUE.email }, { name: QUEUE.tasks }),
  ],
  providers: [PrismaService, RedisService, MailService, StorageService],
  exports: [PrismaService, RedisService, MailService, StorageService, BullModule],
})
export class InfraModule {}
