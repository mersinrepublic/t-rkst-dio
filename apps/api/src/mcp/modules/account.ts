import { AppError } from '../../errors.js';
import { tool, type McpToolDefinition } from '../context.js';

export const accountTools: McpToolDefinition[] = [
  tool('Account', 'account.get_profile', 'Get the authenticated Roblox account profile from official OAuth /v1/userinfo.', {}, async (_a, ctx) => {
    const access = await ctx.session.auth.getAccessToken();
    const res = await fetch('https://apis.roblox.com/oauth/v1/userinfo', { headers: { Authorization: `Bearer ${access}` } });
    if (!res.ok) throw new AppError('ROBLOX_API_ERROR', `OAuth userinfo failed (${res.status})`, 502);
    const userinfo = await res.json();
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'account.profile.viewed' });
    return userinfo;
  }),
  tool('Account', 'account.get_granted_resources', 'Return the exact universes and creator scope granted by the Roblox OAuth consent screen (/v1/token/resources).', {}, async (_a, ctx) => ({
    robloxUserId: ctx.session.robloxUserId,
    scopes: ctx.session.scopes,
    resourceInfos: ctx.session.resourceInfos,
  })),
  tool('Account', 'account.introspect_token', 'Introspect the current OAuth access token using official /v1/token/introspect.', {}, async (_a, ctx) => {
    const access = await ctx.session.auth.getAccessToken();
    // Reuse oauth instance through session service's client via cloud? Direct call with official endpoint.
    const res = await fetch('https://apis.roblox.com/oauth/v1/token/introspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: ctx.config.roblox.clientId,
        client_secret: ctx.config.roblox.clientSecret,
        token: access,
      }).toString(),
    });
    if (!res.ok) throw new AppError('ROBLOX_API_ERROR', `OAuth introspection failed (${res.status})`, 502);
    return res.json();
  }),
  tool('Account', 'account.list_app_sessions', 'List active TÜRK STÜDİO sessions for the signed-in user (no tokens or cookies exposed).', {}, async (_a, ctx) => {
    const rows = await ctx.db.query(
      'SELECT id, user_agent, created_at, expires_at, revoked_at FROM app_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC',
      [ctx.session.userId],
    );
    return { sessions: rows.rows, currentSessionId: ctx.session.appSessionId };
  }),
  tool('Account', 'account.disconnect', 'Revoke the Roblox OAuth grant and invalidate all TÜRK STÜDİO sessions for this user.', {}, async (_a, ctx) => {
    await ctx.sessions.revoke(ctx.session.token);
    return { disconnected: true, robloxUserId: ctx.session.robloxUserId };
  }, { mutating: true }),
  tool('Account', 'account.get_api_key_status', 'Check whether a user-owned Roblox Open Cloud API key (BYOK) is configured for API-key-only endpoints.', {}, async (_a, ctx) => ({
    configured: ctx.session.hasApiKey,
    note: 'BYOK API keys enable Open Cloud endpoints that do not support third-party OAuth (DataStores, version history). Keys are encrypted with AES-256-GCM and never shared.',
  })),
  tool('Account', 'account.set_api_key', 'Store a user-owned Roblox Open Cloud API key (BYOK), encrypted at rest, for API-key-only endpoints.', {
    type: 'object', required: ['apiKey'], properties: { apiKey: { type: 'string', minLength: 10 } },
  }, async (a, ctx) => {
    await ctx.sessions.setApiKey(ctx.session, a.apiKey);
    return { configured: true };
  }, { mutating: true }),
  tool('Account', 'account.clear_api_key', 'Delete the stored BYOK Open Cloud API key.', {}, async (_a, ctx) => {
    await ctx.sessions.setApiKey(ctx.session, null);
    return { configured: false };
  }, { mutating: true }),
  tool('Account', 'account.get_audit_log', 'Read the real audit trail for the authenticated account.', {
    type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
  }, async (a, ctx) => {
    const res = await ctx.db.query(
      'SELECT id, action, resource_type, resource_id, success, details, created_at FROM audit_log WHERE user_id=$1 ORDER BY id DESC LIMIT $2',
      [ctx.session.userId, Math.min(200, Number(a.limit ?? 50))],
    );
    return { entries: res.rows };
  }),
];
