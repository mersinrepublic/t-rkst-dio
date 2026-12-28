import { tool, type McpToolDefinition } from '../context.js';

export const securityTools: McpToolDefinition[] = [
  tool('Security', 'security.get_status', 'Inspect current OAuth grant, scopes, granted universes, token expiry and BYOK API key status.', {}, async (_a, ctx) => ({
    robloxUserId: ctx.session.robloxUserId,
    scopes: ctx.session.scopes,
    resourceInfos: ctx.session.resourceInfos,
    sessionExpires: '7 days',
    oauthRefreshTokenExpires: '90 days (single-use rotated)',
    byokApiKeyConfigured: ctx.session.hasApiKey,
    passwordOrCookieStorage: 'NEVER — TÜRK STÜDİO only uses official OAuth 2.0 + PKCE and optional user-owned API keys.',
  })),
  tool('Security', 'security.get_audit_log', 'Read the immutable audit log of real account, project and publish actions.', {
    type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 }, successOnly: { type: 'boolean' } },
  }, async (a, ctx) => {
    const res = await ctx.db.query(
      `SELECT id, action, resource_type, resource_id, success, details, ip_address, created_at
       FROM audit_log WHERE user_id=$1 AND ($2::boolean IS NULL OR success=$2) ORDER BY id DESC LIMIT $3`,
      [ctx.session.userId, a.successOnly ?? null, Math.min(200, Number(a.limit ?? 50))],
    );
    return { entries: res.rows };
  }),
  tool('Security', 'security.list_sessions', 'List active TÜRK STÜDİO app sessions.', {}, async (_a, ctx) => {
    const res = await ctx.db.query(
      'SELECT id, user_agent, created_at, expires_at FROM app_sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC',
      [ctx.session.userId],
    );
    return { sessions: res.rows, current: ctx.session.appSessionId };
  }),
  tool('Security', 'security.revoke_account', 'Revoke the Roblox OAuth grant and all TÜRK STÜDİO sessions.', {}, async (_a, ctx) => {
    await ctx.sessions.revoke(ctx.session.token);
    return { revoked: true };
  }, { mutating: true }),
  tool('Security', 'security.introspect_token', 'Check whether the current OAuth access token is active with Roblox.', {}, async (_a, ctx) => {
    const access = await ctx.session.auth.getAccessToken();
    const res = await fetch('https://apis.roblox.com/oauth/v1/token/introspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: ctx.config.roblox.clientId, client_secret: ctx.config.roblox.clientSecret, token: access }).toString(),
    });
    if (!res.ok) throw new Error(`Roblox introspection failed (${res.status})`);
    return res.json();
  }),
  tool('Security', 'security.validate_universe_access', 'Verify that the signed-in OAuth grant covers a specific Universe ID.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return { universeId: a.universeId, allowed: true };
  }),
  tool('Security', 'security.check_publish_readiness', 'Verify scopes and active project state required for an official place publish.', {}, async (_a, ctx) => {
    const scopes = await ctx.session.auth.scopes();
    const res = await ctx.db.query('SELECT id, place_id::text AS place_id, dirty, base_version::text AS base_version FROM projects WHERE user_id=$1', [ctx.session.userId]);
    return {
      hasPublishScope: scopes.includes('universe:publish') || scopes.includes('asset:write'),
      hasSaveScope: scopes.includes('universe-places:write') || scopes.includes('asset:write'),
      activeProjectId: ctx.activeProjectId,
      projects: res.rows,
    };
  }),
  tool('Security', 'security.set_api_key', 'Set a BYOK Roblox Open Cloud API key (AES-256-GCM encrypted at rest).', {
    type: 'object', required: ['apiKey'], properties: { apiKey: { type: 'string', minLength: 10 } },
  }, async (a, ctx) => {
    await ctx.sessions.setApiKey(ctx.session, a.apiKey);
    return { configured: true };
  }, { mutating: true }),
];
