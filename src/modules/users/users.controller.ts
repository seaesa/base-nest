import { Body, Controller, Param, Query } from '@nestjs/common';

import type { AuthUser } from '@/common/auth/auth-user';
import { CurrentUser } from '@/common/auth/current-user.decorator';
import { AppException } from '@/common/errors/app.exception';
import { Endpoint } from '@/common/http/endpoint.decorator';
import type { BodyOf, ParamsOf, QueryOf, ResultOf } from '@/common/http/route';
import { AuthService } from '@/modules/auth/auth.service';

import { usersRoutes as r } from './users.routes';
import { toUserRead, UsersService } from './users.service';

@Controller()
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  @Endpoint(r.list)
  async list(@Query() query: QueryOf<typeof r.list>): Promise<ResultOf<typeof r.list>> {
    const { items, total } = await this.users.list(query);
    return { items: items.map(toUserRead), total, page: query.page, pageSize: query.pageSize };
  }

  @Endpoint(r.invite)
  async invite(@Body() body: BodyOf<typeof r.invite>): Promise<ResultOf<typeof r.invite>> {
    const user = await this.users.invite(body);
    await this.auth.sendPasswordLink(user);
    return toUserRead(user);
  }

  @Endpoint(r.me)
  me(@CurrentUser() user: AuthUser): ResultOf<typeof r.me> {
    return toUserRead(user);
  }

  @Endpoint(r.updateMe)
  async updateMe(
    @CurrentUser() user: AuthUser,
    @Body() body: BodyOf<typeof r.updateMe>,
  ): Promise<ResultOf<typeof r.updateMe>> {
    return toUserRead(await this.users.updateProfile(user, body));
  }

  @Endpoint(r.administer)
  async administer(
    @CurrentUser() admin: AuthUser,
    @Param() params: ParamsOf<typeof r.administer>,
    @Body() body: BodyOf<typeof r.administer>,
  ): Promise<ResultOf<typeof r.administer>> {
    return toUserRead(await this.users.administer(params.userId, body, admin));
  }

  @Endpoint(r.passwordEmail)
  async passwordEmail(@Param() params: ParamsOf<typeof r.passwordEmail>): Promise<ResultOf<typeof r.passwordEmail>> {
    const user = await this.users.get(params.userId);
    if (!user) throw AppException.notFound('User');
    await this.auth.sendPasswordLink(user);
  }
}
