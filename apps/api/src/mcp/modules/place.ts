import { AppError } from '../../errors.js';
import { tool, type McpToolDefinition } from '../context.js';

export const placeTools: McpToolDefinition[] = [
  tool('Place', 'place.list', 'List real places of an experience from Roblox Open Cloud (root place, session metadata, linked places).', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => ctx.projects.listPlaces(ctx.session, String(a.universeId))),
  tool('Place', 'place.get', 'Get official Cloud/v2 details for a single place.', {
    type: 'object', required: ['universeId', 'placeId'], properties: { universeId: { type: 'string' }, placeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('getPlace', { universeId: a.universeId, placeId: a.placeId });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'place.get', resourceType: 'place', resourceId: a.placeId });
    return data;
  }),
  tool('Place', 'place.link', 'Link a known Place ID to a universe after official verification.', {
    type: 'object', required: ['universeId', 'placeId'], properties: { universeId: { type: 'string' }, placeId: { type: 'string' } },
  }, async (a, ctx) => ctx.projects.linkPlace(ctx.session, String(a.universeId), String(a.placeId)), { mutating: true }),
  tool('Place', 'place.get_safety_status', 'Get Content Safety status for a real place via /content-safety/v1/places/{assetId}/safety-status.', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getPlaceSafetyStatus', { assetId: a.placeId });
    return data;
  }),
  tool('Place', 'place.create', 'Create a new place inside a universe via official POST /universes/v1/user/universes/{universeId}/places.', {
    type: 'object', required: ['universeId'], properties: {
      universeId: { type: 'string' }, name: { type: 'string', minLength: 1 }, description: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const body: Record<string, unknown> = {};
    if (a.name) body.name = a.name;
    if (a.description) body.description = a.description;
    const { data } = await ctx.projects.cloud(ctx.session).call('createPlace', { universeId: a.universeId }, { body });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'place.created', resourceType: 'place', resourceId: String((data as any)?.id ?? ''), details: body });
    return data;
  }, { mutating: true }),
  tool('Place', 'place.update_metadata', 'Update a place displayName/description/serverSize via PATCH /cloud/v2/universes/{universeId}/places/{placeId}.', {
    type: 'object', required: ['universeId', 'placeId'], properties: {
      universeId: { type: 'string' }, placeId: { type: 'string' }, displayName: { type: 'string' },
      description: { type: 'string' }, serverSize: { type: 'integer', minimum: 1, maximum: 700 },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const body: Record<string, unknown> = {};
    for (const k of ['displayName', 'description', 'serverSize'] as const) if (a[k] !== undefined) body[k] = a[k];
    if (Object.keys(body).length === 0) throw new AppError('VALIDATION_ERROR', 'Provide at least one field to update');
    const { data } = await ctx.projects.cloud(ctx.session).call('updatePlace', { universeId: a.universeId, placeId: a.placeId }, { body });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'place.update_metadata', resourceType: 'place', resourceId: a.placeId, details: body });
    return data;
  }, { mutating: true }),
  tool('Place', 'place.list_session_metadata', 'List places with active play sessions in the last 30 days and their versions (official session metadata service).', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('getSessionPlaces', { universeId: a.universeId });
    return data;
  }),
  tool('Place', 'place.get_contributors', 'Get real place version contributors (requires BYOK Open Cloud API key; OAuth is not supported by Roblox for this endpoint).', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => {
    const { data } = await ctx.projects.cloud(ctx.session).call('getPlaceContributors', { placeId: a.placeId });
    return data;
  }),
];
