import { randomBytes } from 'node:crypto';

export interface AppConfig {
  port: number;
  publicBaseUrl: string;
  databaseUrl: string;
  redisUrl: string;
  sessionSecret: string;
  tokenEncryptionKey: Buffer;
  roblox: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string[];
  };
  corsOrigins: string[];
  maxPlaceFileBytes: number;
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

export function loadConfig(): AppConfig {
  const keyHex = process.env.TOKEN_ENCRYPTION_KEY;
  let key: Buffer;
  if (keyHex) {
    key = Buffer.from(keyHex, 'hex');
    if (key.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes hex (64 hex chars)');
  } else if (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development') {
    // Development-only deterministic key; never used in production.
    key = Buffer.from('dev-only-turk-studio-key-32bytes!!', 'utf8').subarray(0, 32);
  } else {
    throw new Error('Missing required environment variable: TOKEN_ENCRYPTION_KEY');
  }

  const scopes = (
    process.env.ROBLOX_SCOPES ??
    [
      'openid',
      'profile',
      'asset:read',
      'asset:write',
      'universe:read',
      'universe:write',
      'universe:publish',
      'universe-places:write',
      'universe.place:read',
      'universe.place:write',
      'universe-datastores.objects:read',
      'universe-datastores.objects:write',
      'universe-datastores.objects:list',
      'universe-datastores.control:list',
      'universe.analytics:read',
    ].join(' ')
  )
    .split(/\s+/)
    .filter(Boolean);

  return {
    port: Number(process.env.PORT ?? 8080),
    publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? `http://localhost:${process.env.PORT ?? 8080}`).replace(/\/$/, ''),
    databaseUrl: process.env.DATABASE_URL ?? 'postgres://turkstudio:turkstudio@localhost:5432/turkstudio',
    redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
    sessionSecret: process.env.SESSION_SECRET ?? (process.env.NODE_ENV === 'production' ? required('SESSION_SECRET') : randomBytes(32).toString('hex')),
    tokenEncryptionKey: key,
    roblox: {
      clientId: required('ROBLOX_CLIENT_ID'),
      clientSecret: required('ROBLOX_CLIENT_SECRET'),
      redirectUri: required('ROBLOX_REDIRECT_URI'),
      scopes,
    },
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:8080,http://localhost:3000,turkstudio://oauth').split(','),
    maxPlaceFileBytes: Number(process.env.MAX_PLACE_FILE_BYTES ?? 20 * 1024 * 1024), // Official Assets API limit: 20 MB
  };
}
