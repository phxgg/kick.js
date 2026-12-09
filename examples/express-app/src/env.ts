import { existsSync } from 'node:fs';
import z from 'zod';

if (existsSync('.env')) process.loadEnvFile();

const envSchema = z.object({
  MONGODB_URI: z.string().min(1),

  KICK_CLIENT_ID: z.string().min(1),
  KICK_CLIENT_SECRET: z.string().min(1),
  KICK_CALLBACK_URL: z.url(),

  SESSION_SECRET: z.string().min(1),

  PORT: z.coerce.number().int().default(3000),
  // Set to "true" behind a reverse proxy, so secure session cookies work over its HTTPS.
  EXPRESS_ENABLE_TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  NODE_ENV: z.enum(['development', 'production']).default('development'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error(z.prettifyError(parsed.error));
  throw new Error('Invalid environment: copy .env.example to .env and fill it in');
}

export const env = parsed.data;
