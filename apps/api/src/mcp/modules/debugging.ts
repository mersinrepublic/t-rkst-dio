import { AppError } from '../../errors.js';
import { analyzeLuau } from '../../place/luau.js';
import { listScripts, publishWarnings } from '../../place/operations.js';
import { loadDocument, tool, unsupported, type McpToolDefinition } from '../context.js';

export const debuggingTools: McpToolDefinition[] = [
  tool('Debugging', 'debugging.analyze_all_scripts', 'Run real static Luau diagnostics across every real script in the active project.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const scripts = listScripts(doc).map((s) => ({ referent: s.referent, path: s.path, className: s.className, ...analyzeLuau(s.source) }));
    return {
      scriptCount: scripts.length,
      errorCount: scripts.reduce((n, s) => n + s.diagnostics.filter((d) => d.severity === 'error').length, 0),
      scripts,
    };
  }),
  tool('Debugging', 'debugging.check_place_warnings', 'List open place publishing warnings (unsupported classes, XML parse notes).', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    return { warnings: publishWarnings(doc) };
  }),
  tool('Debugging', 'debugging.get_safety_status', 'Read Content Safety status for a real place.', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getPlaceSafetyStatus', { assetId: a.placeId })).data),
  tool('Debugging', 'debugging.get_server_logs', 'Fetch real game server logs from official server-management API.', {
    type: 'object', required: ['universeId', 'placeId', 'versionNumber', 'jobId'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, versionNumber: { type: 'string' }, jobId: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getGameServerLogs', { universeId: a.universeId, placeId: a.placeId, versionNumber: a.versionNumber, jobId: a.jobId })).data;
  }),
  tool('Debugging', 'debugging.get_client_logs', 'Fetch real client session logs from official server-management API.', {
    type: 'object', required: ['universeId', 'placeId', 'jobId', 'sessionId'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, jobId: { type: 'string' }, sessionId: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getClientLogs', { universeId: a.universeId, placeId: a.placeId, jobId: a.jobId, sessionId: a.sessionId })).data;
  }),
  tool('Debugging', 'debugging.get_game_servers', 'List real running game servers.', {
    type: 'object', required: ['universeId', 'placeId', 'versionNumber'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, versionNumber: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getGameServers', { universeId: a.universeId, placeId: a.placeId, versionNumber: a.versionNumber })).data;
  }),
  tool('Debugging', 'debugging.execute_luau', 'Remote Luau execution session requires a Roblox Open Cloud API key (game-runtime API is not third-party OAuth).', {
    type: 'object', properties: { universeId: { type: 'string' }, placeId: { type: 'string' }, jobId: { type: 'string' }, luauCode: { type: 'string' } },
  }, async () => unsupported('debugging.execute_luau', 'Official /game-runtime/v1 Luau execution endpoints require a user-owned Open Cloud API key with universe.place.luau-execution-session:write and a running server. Add your API key in Settings to use opencloud.call with endpoint getGameServers/POST tasks.')),
  tool('Debugging', 'debugging.get_live_stats', 'Get real Creator Recommended live stats for a universe.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getLiveStats', { universeId: a.universeId })).data;
  }),
];
