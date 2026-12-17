import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { AuthGuard } from '@/common/auth/auth.guard';
import { AppConfig } from '@/config/app-config';
import { UsersController } from '@/modules/users/users.controller';
import { UsersModule } from '@/modules/users/users.module';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RateLimiterService } from './rate-limiter.service';
import { TokensService } from './tokens.service';

@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  // UsersController is here because invites and password emails need tokens: no module cycle.
  controllers: [AuthController, UsersController],
  providers: [AuthService, TokensService, RateLimiterService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService, TokensService],
})
export class AuthModule {}
