import { createInterface } from 'node:readline';
import { loadConfig } from '../config.js';
import { createDb } from '../db/postgres.js';
import { createCache } from '../db/redis.js';
import { RobloxOAuth } from '../roblox/oauth.js';
import { SessionService } from '../services/session.js';
import { ProjectService } from '../services/projects.js';
import { mcpToolDefinitions, McpRegistry } from './registry.js';

/** MCP stdio JSON-RPC server for desktop MCP clients. Requires a real TÜRK STÜDİO session token. */
async function main() {
  const config = loadConfig();
  const db = await createDb(config.databaseUrl);
  const cache = await createCache(config.redisUrl, true);
  const oauth = new RobloxOAuth(config, cache);
  const sessions = new SessionService(config, db, cache, oauth);
  const projects = new ProjectService(config, db, cache, sessions, oauth);
  const registry = new McpRegistry({ config, db, cache, sessions, projects });

  const token = process.env.TURK_STUDIO_SESSION_TOKEN;
  const session = token ? await sessions.resolve(token) : null;

  const send = (obj: unknown) => process.stdout.write(JSON.stringify(obj) + '\n');
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', async (line) => {
    let req: any;
    try { req = JSON.parse(line); } catch { return; }
    const id = req.id ?? null;
    try {
      if (req.method === 'initialize') {
        send({ jsonrpc: '2.0', id, result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'turk-studio', version: '0.1.0' },
        } });
        return;
      }
      if (req.method === 'notifications/initialized' || req.method === 'ping') {
        if (id !== null) send({ jsonrpc: '2.0', id, result: {} });
        return;
      }
      if (req.method === 'tools/list') {
        send({ jsonrpc: '2.0', id, result: { tools: mcpToolDefinitions() } });
        return;
      }
      if (req.method === 'tools/call') {
        if (!session) {
          send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: 'Not authenticated. Sign in through the TÜRK STÜDİO API and set TURK_STUDIO_SESSION_TOKEN.' }] } });
          return;
        }
        const res = await registry.call(session, String(req.params?.name ?? ''), req.params?.arguments ?? {});
        send({ jsonrpc: '2.0', id, result: res });
        return;
      }
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${req.method}` } });
    } catch (err) {
      send({ jsonrpc: '2.0', id, error: { code: -32603, message: err instanceof Error ? err.message : String(err) } });
    }
  });
}

main().catch((err) => {
  console.error('[TÜRK STÜDİO MCP] failed to start:', err);
  process.exit(1);
});
