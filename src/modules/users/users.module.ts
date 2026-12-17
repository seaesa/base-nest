import { Module } from '@nestjs/common';

import { UsersService } from './users.service';

/** Accounts as data. Its HTTP routes sit in `AuthModule`, which can also send account emails. */
@Module({ providers: [UsersService], exports: [UsersService] })
export class UsersModule {}
