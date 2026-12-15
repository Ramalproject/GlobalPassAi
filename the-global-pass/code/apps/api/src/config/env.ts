import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  API_KEY_PEPPER: z.string().min(32, 'API_KEY_PEPPER must be at least 32 characters'),
  DATA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'DATA_ENCRYPTION_KEY must be 32 bytes, base64 encoded'),
  JWT_ISSUER: z.string().default('firmli-visa'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  API_URL: z.string().url().default('http://localhost:4000'),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  STORAGE_DIR: z.string().default('./storage'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(15),
  SWAGGER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** "mock" marks a payment as paid without charging anyone. It is refused in production. */
  PAYMENT_PROVIDER: z.enum(['mock', 'stripe', 'razorpay']).default('mock'),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  /**
   * Reads uploaded documents to fill application forms. "off": forms are typed by hand. "anthropic": each file is sent to the Claude API.
   * "mock" returns made-up sample values so the flow can be seen without a key. It is refused in production.
   */
  /** "required": an application can be submitted to the lawyer only when every uploaded required document is verified. "optional": verification is recorded but does not block. */
  DOCUMENT_VERIFICATION: z.enum(['required', 'optional']).default('required'),
  /** "log" prints each email to the API console instead of sending it. It is refused in production. "smtp" sends through SMTP_HOST. */
  MAIL_PROVIDER: z.enum(['log', 'smtp']).default('log'),
  MAIL_FROM: z.string().default('The Global Pass <no-reply@example.com>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  DOCUMENT_READER: z.enum(['off', 'mock', 'anthropic']).default('off'),
  ANTHROPIC_API_KEY: z.string().optional(),
  DOCUMENT_READER_MODEL: z.string().regex(/^[a-z0-9.-]{3,64}$/).default('claude-haiku-5-5'),
}).superRefine((v, ctx) => {
  if (v.MAIL_PROVIDER === 'smtp') for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] as const) if (!v[key]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'Required when MAIL_PROVIDER=smtp' });
  if (v.MAIL_PROVIDER === 'log' && v.NODE_ENV === 'production') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['MAIL_PROVIDER'], message: 'The log provider sends no email and cannot run in production' });
  if (v.DOCUMENT_READER === 'anthropic' && !v.ANTHROPIC_API_KEY) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ANTHROPIC_API_KEY'], message: 'Required when DOCUMENT_READER=anthropic' });
  if (v.DOCUMENT_READER === 'mock' && v.NODE_ENV === 'production') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['DOCUMENT_READER'], message: 'The mock reader invents values and cannot run in production' });
  const need = (keys: (keyof typeof v)[]): void => {
    for (const key of keys) if (!v[key]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `Required when PAYMENT_PROVIDER=${v.PAYMENT_PROVIDER}` });
  };
  if (v.PAYMENT_PROVIDER === 'stripe') need(['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']);
  if (v.PAYMENT_PROVIDER === 'razorpay') need(['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']);
  if (v.PAYMENT_PROVIDER === 'mock' && v.NODE_ENV === 'production') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['PAYMENT_PROVIDER'], message: 'The mock provider takes no money and cannot run in production' });
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated environment. The process refuses to start with a missing or weak secret. */
export function env(): Env {
  if (cached) return cached;
  // Local development: read the repo's .env. Variables already set (containers, CI) always win.
  for (const file of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(file)) { process.loadEnvFile(file); break; }
  }
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${lines}`);
  }
  if (parsed.data.NODE_ENV === 'production' && /change-me/.test(parsed.data.JWT_SECRET + parsed.data.API_KEY_PEPPER)) {
    throw new Error('Refusing to start in production with placeholder secrets.');
  }
  cached = parsed.data;
  return cached;
}
