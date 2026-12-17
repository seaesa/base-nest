import { Module } from '@nestjs/common';

import { InfraModule } from '@/infra/infra.module';
import { TasksModule } from '@/modules/tasks/tasks.module';

import { EmailProcessor } from './email.processor';
import { TasksProcessor } from './tasks.processor';

/** The background process: queue consumers only, no HTTP. */
@Module({ imports: [InfraModule, TasksModule], providers: [EmailProcessor, TasksProcessor] })
export class WorkerModule {}
