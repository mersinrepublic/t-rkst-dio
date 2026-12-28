import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { loadConfig } from './config.js';
import { createDb } from './db/postgres.js';
import { createCache } from './db/redis.js';
import { AppError } from './errors.js';
import { RobloxOAuth } from './roblox/oauth.js';
import { SessionService } from './services/session.js';
import { ProjectService } from './services/projects.js';
import { mcpToolDefinitions, McpRegistry, MCP_MODULES } from './mcp/registry.js';

function safeScheme(url: string): string | null {
  try {
    const scheme = new URL(url).protocol.replace(':', '');
    return /^[a-z][a-z0-9+.-]*$/.test(scheme) && scheme !== 'http' && scheme !== 'https' ? scheme : null;
  } catch {
    return null;
  }
}

export async function buildServer() {
  const config = loadConfig();
  const db = await createDb(config.databaseUrl);
  const cache = await createCache(config.redisUrl, process.env.NODE_ENV !== 'production');
  const oauth = new RobloxOAuth(config, cache);
  const sessions = new SessionService(config, db, cache, oauth);
  const projects = new ProjectService(config, db, cache, sessions, oauth);
  const mcp = new McpRegistry({ config, db, cache, sessions, projects });

  const app = Fastify({ logger: process.env.LOG_LEVEL !== 'silent', bodyLimit: 40 * 1024 * 1024 });
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
  await app.register(cors, { origin: config.corsOrigins });
  await app.register(websocket);

  const requireSession = async (req: any) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
    if (!token) throw new AppError('UNAUTHENTICATED', 'Missing Bearer token', 401);
    const session = await sessions.resolve(token);
    if (!session) throw new AppError('UNAUTHENTICATED', 'Invalid or expired session', 401);
    return session;
  };

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode || 400).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    app.log.error(err);
    return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Unknown error' } });
  });

  app.get('/health', async () => ({ status: 'ok', service: 'turk-studio', modules: Object.keys(MCP_MODULES).length, tools: mcpToolDefinitions().length }));

  app.get('/api/auth/config', async () => ({
    clientId: config.roblox.clientId,
    redirectUri: config.roblox.redirectUri,
    // Custom URL scheme the mobile app must listen for (turkstudio://...). When the backend
    // performs the code exchange it redirects there with ?session=<token>; otherwise the
    // browser returns ?code=&state= straight to the app, which posts them to /api/auth/callback.
    mobileRedirectScheme: process.env.MOBILE_CALLBACK_URL ? safeScheme(process.env.MOBILE_CALLBACK_URL) : null,
    scopes: config.roblox.scopes,
    authorizeEndpoint: 'https://apis.roblox.com/oauth/v1/authorize',
    security: 'OAuth 2.0 Authorization Code + PKCE. Passwords and cookies are never requested or stored.',
  }));

  app.get('/api/auth/start', async (req) => {
    const sessionToken = (req.query as any)?.sessionToken;
    const { url, state } = await oauth.startAuthorization(sessionToken);
    return { url, state };
  });

  const completeOAuth = async (query: { code?: string; state?: string; error?: string }, userAgent?: string) => {
    if (query.error) throw new AppError('UNAUTHENTICATED', `Roblox OAuth denied: ${query.error}`, 401);
    if (!query.code || !query.state) throw new AppError('VALIDATION_ERROR', 'Missing code or state');
    const pending = await oauth.consumePending(query.state);
    const tokens = await oauth.exchangeCode(query.code, pending.verifier);
    const [userinfo, resources] = await Promise.all([
      oauth.userinfo(tokens.access_token),
      oauth.resources(tokens.access_token),
    ]);
    return sessions.createFromOAuth(tokens, userinfo, resources.resource_infos ?? [], userAgent);
  };

  app.get('/api/auth/callback', async (req, reply) => {
    const { token, session } = await completeOAuth(req.query as any, req.headers['user-agent']);
    if (process.env.MOBILE_CALLBACK_URL) {
      const url = new URL(process.env.MOBILE_CALLBACK_URL);
      url.searchParams.set('session', token);
      return reply.redirect(url.toString());
    }
    return { token, user: { id: session.robloxUserId, name: session.displayName, username: session.username }, scopes: session.scopes, grantedResources: session.resourceInfos };
  });

  app.post('/api/auth/callback', async (req) => {
    const { token, session } = await completeOAuth((req.body ?? {}) as any, req.headers['user-agent']);
    return { token, user: { id: session.robloxUserId, name: session.displayName, username: session.username }, scopes: session.scopes, grantedResources: session.resourceInfos };
  });

  app.get('/api/me', async (req) => {
    const s = await requireSession(req);
    return { id: s.robloxUserId, username: s.username, displayName: s.displayName, avatarUrl: s.avatarUrl, profileUrl: s.profileUrl, scopes: s.scopes, grantedResources: s.resourceInfos, hasApiKey: s.hasApiKey };
  });

  app.post('/api/auth/disconnect', async (req) => {
    const s = await requireSession(req);
    await sessions.revoke(s.token);
    return { disconnected: true };
  });

  app.put('/api/settings/api-key', async (req) => {
    const s = await requireSession(req);
    const apiKey = (req.body as any)?.apiKey;
    if (typeof apiKey !== 'string' || apiKey.length < 10) throw new AppError('VALIDATION_ERROR', 'apiKey is required');
    await sessions.setApiKey(s, apiKey);
    return { configured: true };
  });

  app.get('/api/universes', async (req) => {
    const s = await requireSession(req);
    return projects.listUniverses(s);
  });

  app.post('/api/universes/link', async (req) => {
    const s = await requireSession(req);
    return projects.linkUniverse(s, String((req.body as any)?.universeId ?? ''));
  });

  app.get('/api/universes/:universeId/places', async (req) => {
    const s = await requireSession(req);
    return projects.listPlaces(s, (req.params as any).universeId);
  });

  app.post('/api/projects/import', async (req, reply) => {
    const s = await requireSession(req);
    const universeId = String((req.query as any)?.universeId ?? (req.body as any)?.universeId ?? '');
    const placeId = String((req.query as any)?.placeId ?? (req.body as any)?.placeId ?? '');
    if (!/^\d+$/.test(universeId) || !/^\d+$/.test(placeId)) throw new AppError('VALIDATION_ERROR', 'universeId and placeId are required numeric query parameters');
    let buffer: Buffer;
    if (Buffer.isBuffer(req.body)) buffer = req.body;
    else if (typeof (req.body as any)?.fileBase64 === 'string') buffer = Buffer.from((req.body as any).fileBase64, 'base64');
    else throw new AppError('VALIDATION_ERROR', 'Send the raw .rbxl/.rbxlx/.rbxm/.rbxmx bytes with application/octet-stream, or { fileBase64, filename } as JSON');
    const filename = String((req.headers['x-filename'] ?? (req.query as any)?.filename ?? (req.body as any)?.filename ?? '')).slice(0, 255);
    const result = await projects.importProject(s, universeId, placeId, buffer, filename);
    await cache.set(`active_project:${s.userId}`, result.projectId, 86400);
    return reply.status(201).send(result);
  });

  app.get('/api/projects', async (req) => {
    const s = await requireSession(req);
    const res = await db.query(
      `SELECT p.id, p.universe_id::text AS universe_id, p.place_id::text AS place_id, p.source_format, p.current_revision,
              p.dirty, p.base_version::text AS base_version, p.updated_at, u.display_name AS universe_name
       FROM projects p LEFT JOIN universes u ON u.id=p.universe_id WHERE p.user_id=$1 ORDER BY p.updated_at DESC`,
      [s.userId],
    );
    return { projects: res.rows, activeProjectId: await cache.get(`active_project:${s.userId}`) };
  });

  app.post('/api/projects/:projectId/activate', async (req) => {
    const s = await requireSession(req);
    const id = (req.params as any).projectId;
    const res = await db.query('SELECT id FROM projects WHERE id=$1 AND user_id=$2', [id, s.userId]);
    if (!res.rows.length) throw new AppError('NOT_FOUND', 'Project not found');
    await cache.set(`active_project:${s.userId}`, id, 86400);
    return { activeProjectId: id };
  });

  app.get('/api/projects/:projectId', async (req) => {
    const s = await requireSession(req);
    return projects.getProject(s, (req.params as any).projectId);
  });

  app.get('/api/projects/:projectId/export', async (req, reply) => {
    const s = await requireSession(req);
    const exported = await projects.exportProject(s, (req.params as any).projectId);
    reply.header('Content-Type', exported.mimeType);
    reply.header('Content-Disposition', `attachment; filename="${exported.filename}"`);
    reply.header('X-Content-Sha256', exported.sha256);
    return reply.send(exported.buffer);
  });

  app.post('/api/projects/:projectId/operations', async (req) => {
    const s = await requireSession(req);
    return projects.applyOperation(s, (req.params as any).projectId, (req.body as any)?.operation);
  });

  app.post('/api/projects/:projectId/publish', async (req) => {
    const s = await requireSession(req);
    const body = (req.body ?? {}) as any;
    return projects.publishProject(s, (req.params as any).projectId, {
      confirm: body.confirm === true,
      published: body.published !== false,
      expectedVersion: body.expectedVersion,
    });
  });

  app.get('/api/mcp/modules', async () => Object.fromEntries(Object.entries(MCP_MODULES).map(([k, v]) => [k, v.length])));
  app.get('/api/mcp/tools', async () => ({ count: mcpToolDefinitions().length, modules: Object.keys(MCP_MODULES).length, tools: mcpToolDefinitions() }));
  app.post('/api/mcp/call', async (req) => {
    const s = await requireSession(req);
    const body = (req.body ?? {}) as any;
    return mcp.call(s, String(body.name ?? ''), body.arguments ?? {});
  });

  app.get('/ws', { websocket: true }, (socket, req) => {
    const token = new URL(req.url ?? '/', 'http://localhost').searchParams.get('token');
    if (!token) { socket.close(1008, 'Missing token'); return; }
    sessions.resolve(token).then((session) => {
      if (!session) { socket.close(1008, 'Invalid token'); return; }
      let unsub: (() => Promise<void>) | null = null;
      // Subscribe to each owned project channel
      const setup = async () => {
        const rows = await db.query<{ id: string }>('SELECT id FROM projects WHERE user_id=$1', [session.userId]);
        const unsubs = await Promise.all(rows.rows.map((r) =>
          cache.subscribe(`project:${r.id}`, (msg) => { if (socket.readyState === 1) socket.send(msg); }),
        ));
        unsub = async () => { for (const u of unsubs) await u(); };
      };
      setup().catch(() => {});
      socket.on('close', () => unsub?.().catch(() => {}));
      socket.send(JSON.stringify({ type: 'connected', userId: session.robloxUserId }));
    }).catch(() => socket.close(1008, 'Invalid token'));
  });

  return { app, db, cache, config };
}

if (process.env.NODE_ENV !== 'test' && (process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js'))) {
  const { app, config, db, cache } = await buildServer();
  await app.listen({ port: config.port, host: '0.0.0.0' });
  process.on('SIGTERM', async () => { await app.close(); await db.end(); await cache.quit(); });
}
