import { AppError } from '../../errors.js';
import { tool, type McpToolDefinition } from '../context.js';

function q(a: Record<string, any>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const k of ['datastoreName', 'scope', 'key', 'keyPrefix', 'pageSize', 'pageToken', 'allScopes']) {
    if (a[k] !== undefined) out[k] = String(a[k]);
  }
  return out;
}

export const dataStoreTools: McpToolDefinition[] = [
  tool('DataStore', 'datastore.list_datastores', 'List standard DataStores of a universe (official API-key-only endpoint).', {
    type: 'object', required: ['universeId'], properties: { universeId: { type: 'string' }, pageSize: { type: 'integer' }, pageToken: { type: 'string' } },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getDataStores', { universeId: a.universeId }, { query: q(a) })).data;
  }),
  tool('DataStore', 'datastore.list_entries', 'List real DataStore entries (API-key only).', {
    type: 'object', required: ['universeId'], properties: {
      universeId: { type: 'string' }, datastoreName: { type: 'string' }, scope: { type: 'string' }, keyPrefix: { type: 'string' }, pageSize: { type: 'integer' }, pageToken: { type: 'string' }, allScopes: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('listDataStoreEntries', { universeId: a.universeId }, { query: q(a) })).data;
  }),
  tool('DataStore', 'datastore.get_entry', 'Read one DataStore entry (API-key only).', {
    type: 'object', required: ['universeId', 'datastoreName', 'scope', 'key'], properties: {
      universeId: { type: 'string' }, datastoreName: { type: 'string' }, scope: { type: 'string' }, key: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getDataStoreEntry', { universeId: a.universeId }, { query: q(a) })).data;
  }),
  tool('DataStore', 'datastore.set_entry', 'Create or update one real DataStore entry (API-key only, requires confirm=true).', {
    type: 'object', required: ['universeId', 'datastoreName', 'scope', 'key', 'value', 'confirm'], properties: {
      universeId: { type: 'string' }, datastoreName: { type: 'string' }, scope: { type: 'string' }, key: { type: 'string' }, value: {}, confirm: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'DataStore write requires { "confirm": true }');
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('setDataStoreEntry', { universeId: a.universeId }, {
      query: q(a), body: { value: typeof a.value === 'string' ? a.value : JSON.stringify(a.value) },
    });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'datastore.set_entry', resourceType: 'universe', resourceId: a.universeId, details: { datastoreName: a.datastoreName, key: a.key } });
    return data ?? { updated: true };
  }, { mutating: true }),
  tool('DataStore', 'datastore.delete_entry', 'Delete one real DataStore entry (API-key only, requires confirm=true).', {
    type: 'object', required: ['universeId', 'datastoreName', 'scope', 'key', 'confirm'], properties: {
      universeId: { type: 'string' }, datastoreName: { type: 'string' }, scope: { type: 'string' }, key: { type: 'string' }, confirm: { type: 'boolean' },
    },
  }, async (a, ctx) => {
    if (a.confirm !== true) throw new AppError('VALIDATION_ERROR', 'DataStore delete requires { "confirm": true }');
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    const { data } = await ctx.projects.cloud(ctx.session).call('deleteDataStoreEntry', { universeId: a.universeId }, { query: q(a) });
    await ctx.sessions.audit({ userId: ctx.session.userId, action: 'datastore.delete_entry', resourceType: 'universe', resourceId: a.universeId, details: { datastoreName: a.datastoreName, key: a.key } });
    return data ?? { deleted: true };
  }, { mutating: true }),
  tool('DataStore', 'datastore.list_entry_versions', 'List version history of a DataStore entry (API-key only).', {
    type: 'object', required: ['universeId', 'datastoreName', 'scope', 'key'], properties: {
      universeId: { type: 'string' }, datastoreName: { type: 'string' }, scope: { type: 'string' }, key: { type: 'string' }, pageSize: { type: 'integer' }, pageToken: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('listDataStoreEntryVersions', { universeId: a.universeId }, { query: q(a) })).data;
  }),
  tool('DataStore', 'datastore.list_ordered_entries', 'List real OrderedDataStore entries (OAuth supported with the ordered-data-store scope).', {
    type: 'object', required: ['universeId', 'orderedDataStore', 'scope'], properties: {
      universeId: { type: 'string' }, orderedDataStore: { type: 'string' }, scope: { type: 'string' }, pageSize: { type: 'integer' }, pageToken: { type: 'string' },
    },
  }, async (a, ctx) => {
    await ctx.projects.ensureUniverseAllowed(ctx.session, a.universeId);
    return (await ctx.projects.cloud(ctx.session).call('getOrderedDataStoreEntries', {
      universeId: a.universeId, orderedDataStore: a.orderedDataStore, scope: a.scope,
    }, { query: q(a) })).data;
  }),
];
