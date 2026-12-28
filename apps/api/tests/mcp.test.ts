import { describe, expect, it } from 'vitest';
import { mcpToolDefinitions, McpRegistry, MCP_MODULES } from '../src/mcp/registry.js';
import type { McpContext } from '../src/mcp/context.js';

describe('MCP module registry', () => {
  it('exposes 25 modules and more than 160 real tools', () => {
    expect(Object.keys(MCP_MODULES)).toHaveLength(25);
    expect(mcpToolDefinitions().length).toBeGreaterThanOrEqual(160);
    const names = mcpToolDefinitions().map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of mcpToolDefinitions()) expect(t.inputSchema.type).toBe('object');
  });

  it('executes a tool with real data context and audits success + failure', async () => {
    const audits: any[] = [];
    const ctx: Omit<McpContext, 'session' | 'activeProjectId'> = {
      config: { roblox: { clientId: 'c', clientSecret: 's', redirectUri: 'u', scopes: [] } } as any,
      db: {} as any,
      cache: { async get() { return null; }, async set() {}, async del() {}, async publish() {}, async subscribe() { return async () => {}; }, async quit() {} },
      sessions: { async audit(entry: any) { audits.push(entry); } } as any,
      projects: {} as any,
    };
    const registry = new McpRegistry(ctx);
    const session = { userId: 'u1', robloxUserId: '999', scopes: ['universe:read'], resourceInfos: [] } as any;

    const access = await registry.call(session, 'collaboration.get_access', {});
    expect(access.isError).toBeFalsy();
    expect((access.structuredContent as any).robloxUserId).toBe('999');

    const missing = await registry.call(session, 'does.not.exist', {});
    expect(missing.isError).toBe(true);

    const noProject = await registry.call(session, 'explorer.get_tree', {});
    expect(noProject.isError).toBe(true);
    expect((noProject.structuredContent as any).error.code).toBe('VALIDATION_ERROR');
    expect(audits.length).toBe(2);
    expect(audits[0].action).toBe('mcp.collaboration.get_access');
    expect(audits[1].success).toBe(false);
  });
});
