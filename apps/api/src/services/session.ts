import type { AppConfig } from '../config.js';
import { decryptSecret, encryptSecret, randomOpaque, sha256 } from '../crypto.js';
import type { Db } from '../db/postgres.js';
import type { Cache } from '../db/redis.js';
import { AppError } from '../errors.js';
import type { RobloxAuthContext } from '../roblox/client.js';
import { RobloxOAuth, type ResourceInfo, type TokenResponse, type UserInfo } from '../roblox/oauth.js';

export interface Session {
  token: string;
  userId: string;
  robloxUserId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  appSessionId: string;
  oauthSessionId: string;
  scopes: string[];
  resourceInfos: ResourceInfo[];
  auth: RobloxAuthContext;
  hasApiKey: boolean;
}

export interface AuditInput {
  userId?: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  success?: boolean;
  details?: unknown;
  ipAddress?: string;
}

export class SessionService {
  constructor(
    private readonly config: AppConfig,
    private readonly db: Db,
    private readonly cache: Cache,
    private readonly oauth: RobloxOAuth,
  ) {}

  async audit(entry: AuditInput): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO audit_log (user_id, action, resource_type, resource_id, success, details, ip_address)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [entry.userId ?? null, entry.action, entry.resourceType ?? null, entry.resourceId ?? null,
          entry.success ?? true, entry.details ? JSON.stringify(entry.details) : null, entry.ipAddress ?? null],
      );
    } catch (err) {
      console.error('[audit] failed to write audit log:', err);
    }
  }

  async createFromOAuth(tokens: TokenResponse, user: UserInfo, resources: ResourceInfo[], userAgent?: string): Promise<{ token: string; session: Session }> {
    const now = Date.now();
    const accessExpiresAt = new Date(now + Math.max(60, tokens.expires_in - 30) * 1000);
    const refreshExpiresAt = new Date(now + 89 * 24 * 60 * 60 * 1000); // Roblox refresh tokens last 90 days

    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (roblox_user_id, username, display_name, avatar_url, profile_url)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (roblox_user_id) DO UPDATE SET
           username = EXCLUDED.username, display_name = EXCLUDED.display_name,
           avatar_url = EXCLUDED.avatar_url, profile_url = EXCLUDED.profile_url, updated_at = now()
         RETURNING id`,
        [user.sub, user.preferred_username ?? user.name ?? null, user.name ?? null, user.picture ?? null, user.profile ?? null],
      );
      const userId = userRes.rows[0].id;

      const oauthRes = await client.query<{ id: string }>(
        `INSERT INTO oauth_sessions (user_id, access_token_enc, refresh_token_enc, id_token_enc, scopes, access_expires_at, refresh_expires_at, granted_resource_infos)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [userId, encryptSecret(tokens.access_token, this.config.tokenEncryptionKey),
          encryptSecret(tokens.refresh_token ?? tokens.access_token, this.config.tokenEncryptionKey),
          tokens.id_token ? encryptSecret(tokens.id_token, this.config.tokenEncryptionKey) : null,
          (tokens.scope ?? '').split(/\s+/).filter(Boolean), accessExpiresAt, refreshExpiresAt,
          JSON.stringify(resources)],
      );

      const token = randomOpaque(48);
      await client.query(
        `INSERT INTO app_sessions (token_hash, user_id, oauth_session_id, user_agent, expires_at)
         VALUES ($1,$2,$3,$4, now() + interval '7 days')`,
        [sha256(token), userId, oauthRes.rows[0].id, userAgent?.slice(0, 400) ?? null],
      );
      await client.query('COMMIT');
      await this.audit({ userId, action: 'oauth.session.created', resourceType: 'user', resourceId: user.sub });
      const resolved = await this.resolve(token);
      if (!resolved) throw new AppError('INTERNAL_ERROR', 'Failed to load newly created session');
      return { token, session: resolved };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async resolve(token: string): Promise<Session | null> {
    const res = await this.db.query<{
      app_session_id: string;
      user_id: string;
      oauth_session_id: string;
      roblox_user_id: string;
      username: string | null;
      display_name: string | null;
      avatar_url: string | null;
      profile_url: string | null;
      api_key_enc: string | null;
      access_token_enc: string;
      refresh_token_enc: string;
      access_expires_at: Date;
      refresh_expires_at: Date;
      scopes: string[];
      resource_infos: ResourceInfo[];
      revoked_at: Date | null;
    }>(
      `SELECT s.id AS app_session_id, s.user_id, s.oauth_session_id,
              u.roblox_user_id, u.username, u.display_name, u.avatar_url, u.profile_url, u.api_key_enc,
              o.access_token_enc, o.refresh_token_enc, o.access_expires_at, o.refresh_expires_at,
              o.scopes, o.granted_resource_infos AS resource_infos, o.revoked_at
       FROM app_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN oauth_sessions o ON o.id = s.oauth_session_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
      [sha256(token)],
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.revoked_at) throw new AppError('UNAUTHENTICATED', 'Roblox authorization was revoked. Reconnect your account.', 401);
    if (new Date(row.refresh_expires_at).getTime() < Date.now()) {
      throw new AppError('UNAUTHENTICATED', 'Roblox OAuth refresh token expired. Reconnect your account.', 401);
    }

    let accessToken = decryptSecret(row.access_token_enc, this.config.tokenEncryptionKey);
    let refreshToken = decryptSecret(row.refresh_token_enc, this.config.tokenEncryptionKey);
    let scopes = row.scopes ?? [];
    let accessExpiresAt = new Date(row.access_expires_at).getTime();
    let resourceInfos = row.resource_infos ?? [];

    if (accessExpiresAt - Date.now() < 60_000) {
      const refreshed = await this.oauth.refresh(refreshToken);
      accessToken = refreshed.access_token;
      if (refreshed.refresh_token) refreshToken = refreshed.refresh_token;
      scopes = (refreshed.scope ?? scopes).split(/\s+/).filter(Boolean);
      accessExpiresAt = Date.now() + Math.max(60, refreshed.expires_in - 30) * 1000;
      try {
        const r = await this.oauth.resources(accessToken);
        resourceInfos = r.resource_infos ?? resourceInfos;
      } catch { /* keep previously granted resources if resources endpoint transiently fails */ }
      await this.db.query(
        `UPDATE oauth_sessions SET access_token_enc=$1, refresh_token_enc=$2, scopes=$3,
         access_expires_at=$4, granted_resource_infos=$5, updated_at=now() WHERE id=$6`,
        [encryptSecret(accessToken, this.config.tokenEncryptionKey),
          encryptSecret(refreshToken, this.config.tokenEncryptionKey),
          scopes, new Date(accessExpiresAt), JSON.stringify(resourceInfos), row.oauth_session_id],
      );
    }

    const allowedUniverseIds = new Set<string>();
    for (const info of resourceInfos) {
      for (const id of info.resources?.universe?.ids ?? []) allowedUniverseIds.add(id);
    }

    const auth: RobloxAuthContext = {
      method: 'oauth',
      getAccessToken: async () => accessToken,
      scopes: async () => scopes,
      getApiKey: async () => row.api_key_enc ? decryptSecret(row.api_key_enc, this.config.tokenEncryptionKey) : null,
      allowedUniverseIds: async () => allowedUniverseIds,
    };

    return {
      token,
      userId: row.user_id,
      robloxUserId: row.roblox_user_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      profileUrl: row.profile_url,
      appSessionId: row.app_session_id,
      oauthSessionId: row.oauth_session_id,
      scopes,
      resourceInfos,
      auth,
      hasApiKey: Boolean(row.api_key_enc),
    };
  }

  async revoke(token: string): Promise<void> {
    const session = await this.resolve(token);
    if (!session) return;
    const row = await this.db.query<{ refresh_token_enc: string }>(
      'SELECT refresh_token_enc FROM oauth_sessions WHERE id=$1', [session.oauthSessionId],
    );
    if (row.rows[0]) {
      const refresh = decryptSecret(row.rows[0].refresh_token_enc, this.config.tokenEncryptionKey);
      await this.oauth.revoke(refresh).catch((err) => console.warn('[oauth] revoke failed:', err));
    }
    await this.db.query('UPDATE oauth_sessions SET revoked_at=now() WHERE id=$1', [session.oauthSessionId]);
    await this.db.query('UPDATE app_sessions SET revoked_at=now() WHERE user_id=$1', [session.userId]);
    await this.audit({ userId: session.userId, action: 'oauth.session.revoked', resourceType: 'user', resourceId: session.robloxUserId });
  }

  async setApiKey(session: Session, apiKey: string | null): Promise<void> {
    const enc = apiKey ? encryptSecret(apiKey, this.config.tokenEncryptionKey) : null;
    await this.db.query('UPDATE users SET api_key_enc=$1, updated_at=now() WHERE id=$2', [enc, session.userId]);
    await this.audit({ userId: session.userId, action: apiKey ? 'settings.api_key.set' : 'settings.api_key.cleared' });
  }
}
