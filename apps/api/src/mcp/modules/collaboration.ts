import { unsupported, tool, type McpToolDefinition } from '../context.js';

export const collaborationTools: McpToolDefinition[] = [
  tool('Collaboration', 'collaboration.get_access', 'Show real OAuth-granted owner, universes and creator permissions for this session.', {}, async (_a, ctx) => ({
    robloxUserId: ctx.session.robloxUserId,
    grantedResources: ctx.session.resourceInfos,
    scopes: ctx.session.scopes,
  })),
  tool('Collaboration', 'collaboration.get_contributors', 'List real place version contributors (BYOK API key required by Roblox).', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getPlaceContributors', { placeId: a.placeId })).data),
  tool('Collaboration', 'collaboration.get_activity', 'List real audited collaboration/editing activity for the signed-in user.', {
    type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
  }, async (a, ctx) => {
    const res = await ctx.db.query(
      'SELECT id, action, resource_type, resource_id, success, details, created_at FROM audit_log WHERE user_id=$1 ORDER BY id DESC LIMIT $2',
      [ctx.session.userId, Math.min(200, Number(a.limit ?? 50))],
    );
    return { activity: res.rows };
  }),
  tool('Collaboration', 'collaboration.get_project_editors', 'Show revision authors recorded on the real project history.', {
    type: 'object', properties: { projectId: { type: 'string' } },
  }, async (a, ctx) => {
    const res = await ctx.db.query(
      `SELECT DISTINCT u.roblox_user_id, u.display_name, u.username, count(*)::int AS edit_count, max(r.created_at) AS last_edit
       FROM project_revisions r JOIN users u ON u.id=r.author_user_id
       WHERE ($1::uuid IS NULL OR r.project_id=$1::uuid) AND r.author_user_id IS NOT NULL
       GROUP BY u.roblox_user_id, u.display_name, u.username`,
      [a.projectId ?? null],
    );
    return { editors: res.rows };
  }),
  tool('Collaboration', 'collaboration.send_message', 'Publish a real MessagingService message to a universe.', {
    type: 'object', required: ['universeId', 'topic', 'message'], properties: { universeId: { type: 'string' }, topic: { type: 'string' }, message: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('publishMessage', { universeId: a.universeId }, { body: { topic: a.topic, message: a.message } });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'collaboration.send_message', resourceType: 'universe', resourceId: a.universeId, details: { topic: a.topic } });
    return data ?? { published: true };
  }, { mutating: true }),
  tool('Collaboration', 'collaboration.manage_group_permissions', 'Roblox group role management is not available through third-party Open Cloud.', {}, async () =>
    unsupported('collaboration.manage_group_permissions', 'Group membership and experience permission delegation are managed in Roblox Creator Dashboard / Group Admin; no official third-party OAuth endpoint exists.')),
  tool('Collaboration', 'collaboration.invite_editor', 'Inviting team collaborators to a Roblox experience is not available through third-party Open Cloud.', {}, async () =>
    unsupported('collaboration.invite_editor', 'Roblox does not provide a third-party OAuth endpoint for experience team invites. Manage access in Creator Dashboard → Experience → Collaborators.')),
];
