import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';

import { ProblemFilter } from '@/common/errors/problem.filter';
import { ContractInterceptor } from '@/common/http/contract.interceptor';
import { InfraModule } from '@/infra/infra.module';
import { MetricsController } from '@/infra/metrics/metrics.controller';
import { AuthModule } from '@/modules/auth/auth.module';
import { FilesModule } from '@/modules/files/files.module';
import { HealthModule } from '@/modules/health/health.module';
import { TasksModule } from '@/modules/tasks/tasks.module';

/** The HTTP API. Background jobs live in `WorkerModule`, a separate process. */
@Module({
  imports: [InfraModule, HealthModule, AuthModule, TasksModule, FilesModule],
  controllers: [MetricsController],
  providers: [
    { provide: APP_FILTER, useClass: ProblemFilter },
    { provide: APP_INTERCEPTOR, useClass: ContractInterceptor },
  ],
})
export class AppModule {}
