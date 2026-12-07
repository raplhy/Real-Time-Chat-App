import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().trim().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('24h'),
  CLIENT_ORIGIN: z.string().trim().default('http://localhost:5173'),
  ENABLE_DEMO_LOGIN: z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return true;
      if (val === 'true') return true;
      if (val === 'false') return false;
      throw new Error('ENABLE_DEMO_LOGIN must be "true" or "false"');
    }),
});

export interface AppEnv {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  MONGODB_URI: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  CLIENT_ORIGINS: string[];
  ENABLE_DEMO_LOGIN: boolean;
}

export function parseEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.parse(source);
  const clientOrigins = parsed.CLIENT_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (clientOrigins.length === 0) {
    throw new Error('CLIENT_ORIGIN must contain at least one origin');
  }

  if (parsed.NODE_ENV === 'production' && clientOrigins.includes('*')) {
    throw new Error('CLIENT_ORIGIN cannot contain wildcard "*" in production');
  }

  return {
    NODE_ENV: parsed.NODE_ENV,
    PORT: parsed.PORT,
    MONGODB_URI: parsed.MONGODB_URI,
    JWT_SECRET: parsed.JWT_SECRET,
    JWT_EXPIRES_IN: parsed.JWT_EXPIRES_IN,
    CLIENT_ORIGINS: clientOrigins,
    ENABLE_DEMO_LOGIN: parsed.ENABLE_DEMO_LOGIN,
  };
}

export const env: AppEnv = parseEnv(process.env);
