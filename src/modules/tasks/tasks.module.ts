import { Module } from '@nestjs/common';

import { UsersModule } from '@/modules/users/users.module';

import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

@Module({ imports: [UsersModule], controllers: [TasksController], providers: [TasksService], exports: [TasksService] })
export class TasksModule {}
