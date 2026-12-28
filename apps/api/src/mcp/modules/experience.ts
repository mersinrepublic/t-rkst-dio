import { AppError } from '../../errors.js';
import { tool, type McpToolDefinition } from '../context.js';

export const experienceTools: McpToolDefinition[] = [
  tool('Experience', 'experience.list', 'List real experiences/universes authorized by OAuth and/or linked by the user (no demo content).', {
    type: 'object', properties: { includeFavorites: { type: 'boolean', default: true }, includeRecent: { type: 'boolean', default: true } },
  }, async (_a, ctx) => ctx.projects.listUniverses(ctx.session)),
  tool('Experience', 'experience.get', 'Fetch official Cloud/v2 details for one universe: name, owner (User/Group), visibility, rootPlace, create/update times.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('getUniverse', { universeId: a.universeId });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'experience.get', resourceType: 'universe', resourceId: a.universeId });
    return data;
  }),
  tool('Experience', 'experience.link', 'Authorize and link a known Universe ID after verifying it through official Open Cloud.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => ctx.projects.linkUniverse(ctx.session, String(a.universeId)), { mutating: true }),
  tool('Experience', 'experience.set_favorite', 'Mark or unmark an authorized experience as favorite.', {
    type: 'object', required: ['universeId', 'favorite'], properties: { universeId: { type: 'string' }, favorite: { type: 'boolean' } },
  }, async (a, ctx) => {
    await ctx.projects.setFavorite(ctx.session, String(a.universeId), Boolean(a.favorite));
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'experience.favorite', resourceType: 'universe', resourceId: a.universeId, details: { favorite: a.favorite } });
    return { universeId: a.universeId, favorite: a.favorite };
  }, { mutating: true }),
  tool('Experience', 'experience.list_favorites', 'List favorite experiences stored for this account.', {}, async (_a, ctx) => {
    const res = await ctx.db.query(
      `SELECT f.universe_id::text AS universe_id, f.created_at, u.display_name, u.root_place_id::text AS root_place_id
       FROM favorites f LEFT JOIN universes u ON u.id=f.universe_id WHERE f.user_id=$1 ORDER BY f.created_at DESC`,
      [ctx.session.userId],
    );
    return { favorites: res.rows };
  }),
  tool('Experience', 'experience.list_recent', 'List recently opened experiences.', {}, async (_a, ctx) => {
    const res = await ctx.db.query(
      `SELECT r.universe_id::text AS universe_id, r.place_id::text AS place_id, r.opened_at, u.display_name
       FROM recent_projects r LEFT JOIN universes u ON u.id=r.universe_id WHERE r.user_id=$1 ORDER BY r.opened_at DESC LIMIT 50`,
      [ctx.session.userId],
    );
    return { recent: res.rows };
  }),
  tool('Experience', 'experience.update_metadata', 'Update a universe displayName/description via official PATCH /cloud/v2/universes/{universeId}.', {
    type: 'object', required: ['universeId'], properties: {
      universeId: { type: 'string' }, displayName: { type: 'string', minLength: 1, maxLength: 50 }, description: { type: 'string', maxLength: 1000 },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const body: Record<string, string> = {};
    if (a.displayName !== undefined) body.displayName = a.displayName;
    if (a.description !== undefined) body.description = a.description;
    if (Object.keys(body).length === 0) throw new AppError('VALIDATION_ERROR', 'Provide displayName or description');
    const { data } = await ctx.projects.cloud(ctx.session).call('updateUniverse', { universeId: a.universeId }, { body });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'experience.update_metadata', resourceType: 'universe', resourceId: a.universeId, details: body });
    return data;
  }, { mutating: true }),
  tool('Experience', 'experience.restart_servers', 'Restart all running servers of an experience using official Cloud/v2 :restartServers.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const scopes = await ctx.session.auth.scopes();
    if (!scopes.includes('universe:write')) throw new AppError('INSUFFICIENT_SCOPE', 'Requires universe:write scope', 403);
    const { data } = await ctx.projects.cloud(ctx.session).call('restartServers', { universeId: a.universeId });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'experience.restart_servers', resourceType: 'universe', resourceId: a.universeId });
    return data ?? { restarted: true, universeId: a.universeId };
  }, { mutating: true }),
];
