import { Body, Controller, Ip, Param, Query, Headers } from '@nestjs/common';

import type { AuthUser } from '@/common/auth/auth-user';
import { CurrentUser } from '@/common/auth/current-user.decorator';
import { AppException } from '@/common/errors/app.exception';
import { Endpoint } from '@/common/http/endpoint.decorator';
import { localeOf } from '@/common/http/locale';
import type { BodyOf, ParamsOf, QueryOf, ResultOf } from '@/common/http/route';
import { toUserRead, UsersService } from '@/modules/users/users.service';

import { authRoutes as r } from './auth.routes';
import { AuthService } from './auth.service';

@Controller()
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  @Endpoint(r.register)
  register(
    @Body() body: BodyOf<typeof r.register>,
    @Ip() ip: string,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<ResultOf<typeof r.register>> {
    return this.auth.register({ ...body, locale: localeOf(acceptLanguage) }, ip);
  }

  @Endpoint(r.login)
  login(@Body() body: BodyOf<typeof r.login>, @Ip() ip: string): Promise<ResultOf<typeof r.login>> {
    return this.auth.login(body.email, body.password, ip);
  }

  @Endpoint(r.refresh)
  refresh(@Body() body: BodyOf<typeof r.refresh>): Promise<ResultOf<typeof r.refresh>> {
    return this.auth.refresh(body.refreshToken);
  }

  @Endpoint(r.logout)
  logout(
    @Body() body: BodyOf<typeof r.logout>,
    @Query() query: QueryOf<typeof r.logout>,
  ): Promise<ResultOf<typeof r.logout>> {
    return this.auth.logout(body.refreshToken, query.allDevices);
  }

  @Endpoint(r.verifyEmail)
  verifyEmail(@Body() body: BodyOf<typeof r.verifyEmail>): Promise<ResultOf<typeof r.verifyEmail>> {
    return this.auth.verifyEmail(body.token);
  }

  @Endpoint(r.resendVerification)
  resendVerification(
    @Body() body: BodyOf<typeof r.resendVerification>,
  ): Promise<ResultOf<typeof r.resendVerification>> {
    return this.auth.resendVerification(body.email);
  }

  @Endpoint(r.forgotPassword)
  forgotPassword(@Body() body: BodyOf<typeof r.forgotPassword>): Promise<ResultOf<typeof r.forgotPassword>> {
    return this.auth.forgotPassword(body.email);
  }

  @Endpoint(r.resetPassword)
  resetPassword(@Body() body: BodyOf<typeof r.resetPassword>): Promise<ResultOf<typeof r.resetPassword>> {
    return this.auth.resetPassword(body.token, body.password);
  }

  @Endpoint(r.changePassword)
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body() body: BodyOf<typeof r.changePassword>,
  ): Promise<ResultOf<typeof r.changePassword>> {
    return this.auth.changePassword(user, body.currentPassword, body.newPassword);
  }

  @Endpoint(r.invite)
  async invite(@Body() body: BodyOf<typeof r.invite>): Promise<ResultOf<typeof r.invite>> {
    const user = await this.users.invite(body);
    await this.auth.sendPasswordLink(user);
    return toUserRead(user);
  }

  @Endpoint(r.passwordEmail)
  async passwordEmail(@Param() params: ParamsOf<typeof r.passwordEmail>): Promise<ResultOf<typeof r.passwordEmail>> {
    const user = await this.users.get(params.userId);
    if (!user) throw AppException.notFound('User');
    await this.auth.sendPasswordLink(user);
  }
}
