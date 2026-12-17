import { SetMetadata } from '@nestjs/common';

export const PUBLIC_KEY = 'app:public';

/** For infrastructure routes outside the contract (`/metrics`). Contract routes use `auth: false`. */
export const Public = (): MethodDecorator => SetMetadata(PUBLIC_KEY, true);
