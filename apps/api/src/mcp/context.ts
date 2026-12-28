import type { AppConfig } from '../config.js';
import type { Db } from '../db/postgres.js';
import type { Cache } from '../db/redis.js';
import { AppError } from '../errors.js';
import { hydrateDocument, ProjectService, type StoredDocument } from '../services/projects.js';
import type { Session, SessionService } from '../services/session.js';
import type { PlaceDocument } from '../place/model.js';

export interface McpContext {
  session: Session;
  config: AppConfig;
  db: Db;
  cache: Cache;
  sessions: SessionService;
  projects: ProjectService;
  /** Explicit active project chosen by the user. Never auto-guesses place content. */
  activeProjectId: string | null;
}

export interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
  structuredContent?: unknown;
}

export interface McpToolDefinition {
  name: string;
  module: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Mutating operations must be flagged so the executor can audit them. */
  mutating?: boolean;
  /** Requires an imported .rbxlx project to be active. */
  requiresProject?: boolean;
  execute: (args: Record<string, any>, ctx: McpContext) => Promise<unknown>;
}

export function ok(data: unknown): McpToolResult {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

export function unsupported(feature: string, detail: string): never {
  throw new AppError(
    'UNSUPPORTED_BY_ROBLOX_API',
    `${feature}: ${detail}`,
    422,
    { feature, officialAlternative: 'Roblox Studio (File → Export/Publish) or user-imported .rbxlx file' },
  );
}

export function requireProject(ctx: McpContext): string {
  if (!ctx.activeProjectId) {
    throw new AppError('VALIDATION_ERROR', 'No active project selected. Import a real .rbxl/.rbxlx/.rbxm/.rbxmx file with project.import first, then set active_project_id.', 400);
  }
  return ctx.activeProjectId;
}

export async function loadDocument(ctx: McpContext): Promise<{ projectId: string; doc: PlaceDocument; row: any }> {
  const projectId = requireProject(ctx);
  const res = await ctx.db.query<{ id: string; universe_id: string; place_id: string; document: StoredDocument | null; current_revision: number; dirty: boolean; source_format: string }>(
    'SELECT id, universe_id, place_id, document, current_revision, dirty, source_format FROM projects WHERE id=$1 AND user_id=$2',
    [projectId, ctx.session.userId],
  );
  if (res.rows.length === 0) throw new AppError('NOT_FOUND', 'Active project not found');
  const row = res.rows[0];
  if (!row.document) {
    throw new AppError('UNSUPPORTED_FORMAT', 'Active project has no editable document. Re-import a Roblox Studio .rbxl/.rbxlx/.rbxm/.rbxmx file.', 415);
  }
  return { projectId, doc: hydrateDocument(row.document), row };
}

/** Persists a mutated document and writes one revision + audit entry. */
export async function saveDocument(
  ctx: McpContext,
  projectId: string,
  doc: PlaceDocument,
  toolName: string,
  payload: unknown,
): Promise<{ revision: number }> {
  const stored: StoredDocument = { format: 'rbxlx', xml: doc.xml, nextReferent: doc.nextReferent, warnings: doc.warnings, newline: doc.newline };
  const rev = await ctx.db.query<{ current_revision: number }>(
    'UPDATE projects SET document=$1, current_revision=current_revision+1, dirty=true, updated_at=now() WHERE id=$2 AND user_id=$3 RETURNING current_revision',
    [JSON.stringify(stored), projectId, ctx.session.userId],
  );
  const revision = rev.rows[0]?.current_revision ?? 1;
  await ctx.db.query(
    'INSERT INTO project_revisions (project_id, revision, operation_type, operation_payload, author_user_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
    [projectId, revision, toolName, JSON.stringify(payload ?? {}), ctx.session.userId],
  );
  await ctx.cache.publish(`project:${projectId}`, JSON.stringify({ revision, tool: toolName }));
  return { revision };
}

export function tool(
  module: string,
  name: string,
  description: string,
  inputSchema: Record<string, unknown>,
  execute: McpToolDefinition['execute'],
  opts: { mutating?: boolean; requiresProject?: boolean } = {},
): McpToolDefinition {
  return { module, name, description, inputSchema, execute, ...opts };
}
