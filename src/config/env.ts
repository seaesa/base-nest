import { z } from 'zod';

const MINUTE = 60;
const DAY = 86_400;

/** Every setting the service reads. Real environment variables win over `.env` files. */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  /** Reverse proxies in front (load balancer, ingress); their `X-Forwarded-For` is trusted. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) => value.split(',').filter(Boolean)),

  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),

  JWT_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * MINUTE),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(7 * DAY),
  EMAIL_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(DAY),
  RESET_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(30 * MINUTE),
  SELF_REGISTRATION_ENABLED: z.stringbool().default(true),
  REQUIRE_EMAIL_VERIFICATION: z.stringbool().default(true),

  // Links the service puts in emails, per deploy: a web page or an app deep link.
  VERIFY_EMAIL_URL: z.string().includes('{token}'),
  RESET_PASSWORD_URL: z.string().includes('{token}'),
  TASK_URL: z.string().includes('{id}'),

  EMAIL_TRANSPORT: z.enum(['console', 'smtp', 'outbox']).default('console'),
  EMAIL_FROM: z.email().default('no-reply@example.com'),
  SMTP_URL: z.url().optional(),

  STORAGE_ENDPOINT_URL: z.url().optional(),
  STORAGE_REGION: z.string().default('us-east-1'),
  STORAGE_ACCESS_KEY: z.string().min(1),
  STORAGE_SECRET_KEY: z.string().min(1),
  STORAGE_BUCKET: z.string().min(3),
  MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
  DOWNLOAD_URL_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * MINUTE),

  RATE_LIMIT_WINDOW_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * MINUTE),
  RATE_LIMIT_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_LOGIN_IP_ATTEMPTS: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_REGISTER_ATTEMPTS: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_EMAIL_ATTEMPTS: z.coerce.number().int().positive().default(5),

  METRICS_ENABLED: z.stringbool().default(true),
});

export type Env = z.output<typeof envSchema>;

/** Parse once at boot; a bad value stops the process with every problem listed. */
export function loadEnv(source: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
