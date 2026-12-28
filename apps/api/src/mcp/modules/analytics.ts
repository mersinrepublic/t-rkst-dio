import { tool, type McpToolDefinition } from '../context.js';

export const analyticsTools: McpToolDefinition[] = [
  tool('Analytics', 'analytics.query_metrics', 'Run a real Analytics Query API metrics request for a universe (OAuth universe.analytics:read).', {
    type: 'object', required: ['universeId', 'metricNames'], properties: {
      universeId: { type: 'string' }, metricNames: { type: 'array', items: { type: 'string' } },
      startTime: { type: 'string' }, endTime: { type: 'string' }, granularity: { type: 'string' }, filters: { type: 'array', items: { type: 'object' } },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const body: Record<string, unknown> = { metricNames: a.metricNames };
    for (const k of ['startTime', 'endTime', 'granularity', 'filters'] as const) if (a[k] !== undefined) body[k] = a[k];
    return (await ctx.projects.cloud(ctx.session).call('analyticsMetrics', { universeId: a.universeId }, { body })).data;
  }),
  tool('Analytics', 'analytics.query_dimension_values', 'Query real Analytics dimension values.', {
    type: 'object', required: ['universeId', 'dimensionName'], properties: {
      universeId: { type: 'string' }, dimensionName: { type: 'string' }, startTime: { type: 'string' }, endTime: { type: 'string' }, metricNames: { type: 'array', items: { type: 'string' } }, limit: { type: 'integer' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const body: Record<string, unknown> = { dimensionName: a.dimensionName };
    for (const k of ['startTime', 'endTime', 'metricNames', 'limit'] as const) if (a[k] !== undefined) body[k] = a[k];
    return (await ctx.projects.cloud(ctx.session).call('analyticsDimensionValues', { universeId: a.universeId }, { body })).data;
  }),
  tool('Analytics', 'analytics.get_live_stats', 'Read real Creator Recommended live stats for a universe.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getLiveStats', { universeId: a.universeId })).data;
  }),
  tool('Analytics', 'analytics.get_game_events', 'List real configured virtual events for a universe.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getGameEvents', { universeId: a.universeId })).data;
  }),
  tool('Analytics', 'analytics.get_experiments', 'List real A/B experiments for a universe.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getExperiments', { universeId: a.universeId })).data;
  }),
  tool('Analytics', 'analytics.get_session_places', 'List places with real play sessions in the last 30 days plus their played versions.', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getSessionPlaces', { universeId: a.universeId })).data;
  }),
  tool('Analytics', 'analytics.get_safety_status', 'Read official Content Safety status for a place.', {
    type: 'object', required: ['placeId'], properties: { placeId: { type: 'string' } },
  }, async (a, ctx) => (await ctx.projects.cloud(ctx.session).call('getPlaceSafetyStatus', { assetId: a.placeId })).data),
];
