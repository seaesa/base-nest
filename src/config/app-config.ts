import { Injectable } from '@nestjs/common';

import { type Env, loadEnv } from './env';

/** Typed settings. Inject this; never read `process.env` anywhere else. */
@Injectable()
export class AppConfig {
  // oxlint-disable-next-line node/no-process-env -- the one place the environment is read
  private readonly env: Env = loadEnv(process.env);

  get<K extends keyof Env>(key: K): Env[K] {
    return this.env[key];
  }
}
