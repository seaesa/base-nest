import { Body, Controller, Param, Query } from '@nestjs/common';

import type { AuthUser } from '@/common/auth/auth-user';
import { CurrentUser } from '@/common/auth/current-user.decorator';
import { Endpoint } from '@/common/http/endpoint.decorator';
import type { BodyOf, ParamsOf, QueryOf, ResultOf } from '@/common/http/route';

import { tasksRoutes as r } from './tasks.routes';
import { TasksService } from './tasks.service';

@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Endpoint(r.list)
  async list(@CurrentUser() user: AuthUser, @Query() query: QueryOf<typeof r.list>): Promise<ResultOf<typeof r.list>> {
    const { items, total } = await this.tasks.list(user, query);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  @Endpoint(r.create)
  create(@CurrentUser() user: AuthUser, @Body() body: BodyOf<typeof r.create>): Promise<ResultOf<typeof r.create>> {
    return this.tasks.create(user, body);
  }

  @Endpoint(r.get)
  get(@CurrentUser() user: AuthUser, @Param() params: ParamsOf<typeof r.get>): Promise<ResultOf<typeof r.get>> {
    return this.tasks.get(user, params.taskId);
  }

  @Endpoint(r.update)
  update(
    @CurrentUser() user: AuthUser,
    @Param() params: ParamsOf<typeof r.update>,
    @Body() body: BodyOf<typeof r.update>,
  ): Promise<ResultOf<typeof r.update>> {
    return this.tasks.update(user, params.taskId, body);
  }

  @Endpoint(r.remove)
  remove(
    @CurrentUser() user: AuthUser,
    @Param() params: ParamsOf<typeof r.remove>,
  ): Promise<ResultOf<typeof r.remove>> {
    return this.tasks.remove(user, params.taskId);
  }
}
