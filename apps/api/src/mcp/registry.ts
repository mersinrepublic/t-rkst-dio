import { AppError } from '../errors.js';
import type { Session } from '../services/session.js';
import { ok, type McpContext, type McpToolDefinition, type McpToolResult } from './context.js';
import { accountTools } from './modules/account.js';
import { experienceTools } from './modules/experience.js';
import { placeTools } from './modules/place.js';
import { explorerTools } from './modules/explorer.js';
import { propertiesTools } from './modules/properties.js';
import { luauTools } from './modules/luau.js';
import { terrainTools } from './modules/terrain.js';
import { assetTools } from './modules/asset.js';
import { animationTools } from './modules/animation.js';
import { physicsTools } from './modules/physics.js';
import { lightingTools } from './modules/lighting.js';
import { publishingTools } from './modules/publishing.js';
import { openCloudTools } from './modules/opencloud.js';
import { debuggingTools } from './modules/debugging.js';
import { projectTools } from './modules/project.js';
import { versionTools } from './modules/version.js';
import { collaborationTools } from './modules/collaboration.js';
import { toolboxTools } from './modules/toolbox.js';
import { uiTools } from './modules/ui.js';
import { securityTools } from './modules/security.js';
import { dataStoreTools } from './modules/datastore.js';
import { analyticsTools } from './modules/analytics.js';
import { buildTools } from './modules/build.js';
import { backupTools } from './modules/backup.js';
import { aiTools } from './modules/ai.js';

export const MCP_MODULES: Record<string, McpToolDefinition[]> = {
  Account: accountTools,
  Experience: experienceTools,
  Place: placeTools,
  Explorer: explorerTools,
  Properties: propertiesTools,
  Luau: luauTools,
  Terrain: terrainTools,
  Asset: assetTools,
  Animation: animationTools,
  Physics: physicsTools,
  Lighting: lightingTools,
  Publishing: publishingTools,
  'Open Cloud': openCloudTools,
  Debugging: debuggingTools,
  Project: projectTools,
  Version: versionTools,
  Collaboration: collaborationTools,
  Toolbox: toolboxTools,
  UI: uiTools,
  Security: securityTools,
  DataStore: dataStoreTools,
  Analytics: analyticsTools,
  Build: buildTools,
  Backup: backupTools,
  AI: aiTools,
};

export const ALL_TOOLS: McpToolDefinition[] = Object.values(MCP_MODULES).flat();
export const TOOL_MAP = new Map(ALL_TOOLS.map((t) => [t.name, t]));

export function mcpToolDefinitions() {
  return ALL_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: { type: 'object', ...t.inputSchema },
    annotations: { module: t.module, mutating: Boolean(t.mutating), requiresProject: Boolean(t.requiresProject) },
  }));
}

export class McpRegistry {
  constructor(private readonly base: Omit<McpContext, 'session' | 'activeProjectId'>) {}

  async call(session: Session, name: string, args: Record<string, any> = {}): Promise<McpToolResult> {
    const def = TOOL_MAP.get(name);
    if (!def) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { code: 'NOT_FOUND', message: `Unknown MCP tool: ${name}` } }) }] };
    }
    const activeProjectId = args._activeProjectId
      ? String(args._activeProjectId)
      : (await this.base.cache.get(`active_project:${session.userId}`)) ?? null;
    const ctx: McpContext = { ...this.base, session, activeProjectId };
    const cleanArgs = { ...args };
    delete cleanArgs._activeProjectId;
    const start = Date.now();
    try {
      const result = await def.execute(cleanArgs, ctx);
      await this.base.sessions.audit({
        userId: session.userId,
        action: `mcp.${name}`,
        resourceType: 'mcp_tool',
        resourceId: name,
        success: true,
        details: { module: def.module, durationMs: Date.now() - start, activeProjectId, args: redact(cleanArgs) },
      });
      return ok(result);
    } catch (err) {
      const code = err instanceof AppError ? err.code : 'INTERNAL_ERROR';
      const message = err instanceof Error ? err.message : String(err);
      const details = err instanceof AppError ? err.details : undefined;
      await this.base.sessions.audit({
        userId: session.userId,
        action: `mcp.${name}`,
        resourceType: 'mcp_tool',
        resourceId: name,
        success: false,
        details: { module: def.module, error: code, message, durationMs: Date.now() - start, args: redact(cleanArgs) },
      });
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ error: { code, message, details } }, null, 2) }],
        structuredContent: { error: { code, message, details } },
      };
    }
  }
}

function redact(args: Record<string, unknown>): Record<string, unknown> {
  const out = { ...args };
  for (const key of ['apiKey', 'fileBase64', 'source', 'value', 'message']) {
    if (key in out) out[key] = `<redacted:${String(out[key]).length} chars>`;
  }
  return out;
}
