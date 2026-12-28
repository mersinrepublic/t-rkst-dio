import type { AppConfig } from '../config.js';
import type { Db } from '../db/postgres.js';
import type { Cache } from '../db/redis.js';
import { AppError } from '../errors.js';
import { detectPlaceFile, type PlaceFileFormat } from '../place/binary.js';
import { parseBinaryPlace, wrapXmlModelInWorkspace } from '../place/binaryParser.js';
import {
  allHandles, findService, getNode, nodeSummary, parsePlaceDocument,
  rootHandles, serializePlaceDocument, type PlaceDocument,
} from '../place/model.js';
import { applyOperation, listScripts, publishWarnings, type PlaceOperation } from '../place/operations.js';
import { readEditorProperties, readScriptSource } from '../place/properties.js';
import { serializeXml, type XmlElement } from '../place/xml.js';
import { RobloxCloudClient, type EndpointName } from '../roblox/client.js';
import type { RobloxOAuth } from '../roblox/oauth.js';
import type { Session, SessionService } from './session.js';

export interface StoredDocument {
  format: 'rbxlx';
  xml: XmlElement;
  nextReferent: number;
  warnings: string[];
  newline?: string;
}

export function hydrateDocument(stored: StoredDocument): PlaceDocument {
  const doc: PlaceDocument = {
    format: 'rbxlx',
    xml: stored.xml,
    index: new Map(),
    nextReferent: stored.nextReferent,
    warnings: stored.warnings ?? [],
    newline: stored.newline ?? '\n',
  };
  const walk = (els: XmlElement[], parent: import('../place/model.js').NodeHandle | null) => {
    for (const el of els) {
      if (el.name !== 'Item') continue;
      const referent = el.attributes.find((a) => a.name === 'referent')?.value;
      const className = el.attributes.find((a) => a.name === 'class')?.value;
      if (!referent || !className) continue;
      const propertiesEl = el.children.find((c) => c.kind === 'element' && c.name === 'Properties') as XmlElement | undefined;
      const handle = { referent, element: el, propertiesEl, parent };
      doc.index.set(referent, handle);
      walk(el.children.filter((c): c is XmlElement => c.kind === 'element'), handle);
    }
  };
  walk(doc.xml.children.filter((c): c is XmlElement => c.kind === 'element'), null);
  return doc;
}

export interface UniverseDto {
  universeId: string;
  displayName: string;
  description: string | null;
  visibility: string | null;
  ownerType: 'User' | 'Group' | null;
  ownerUserId: string | null;
  ownerGroupId: string | null;
  rootPlaceId: string | null;
  createTime: string | null;
  updateTime: string | null;
  isFavorite: boolean;
  lastOpenedAt: string | null;
  source: 'oauth-granted' | 'linked';
}

export interface PlaceDto {
  placeId: string;
  universeId: string;
  displayName: string;
  description: string | null;
  isRoot: boolean;
  currentVersion: string | null;
  updateTime: string | null;
  lastPlayedVersion: number | null;
  source: 'root-place' | 'session-metadata' | 'linked';
}

export class ProjectService {
  constructor(
    private readonly config: AppConfig,
    private readonly db: Db,
    private readonly cache: Cache,
    private readonly sessions: SessionService,
    private readonly oauth: RobloxOAuth,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  cloud(session: Session): RobloxCloudClient {
    return new RobloxCloudClient(session.auth, this.fetchImpl);
  }

  /** Allows a universe granted via creator-wide "U" access after Cloud GetUniverse confirms it. */
  async ensureUniverseAllowed(session: Session, universeId: string | number): Promise<void> {
    const id = String(universeId);
    const allowed = await session.auth.allowedUniverseIds();
    if (allowed.has(id)) return;
    // Probe via official GetUniverse: 200 proves the authenticated token can access this universe.
    await this.cloud(session).call('getUniverse', { universeId: id });
    allowed.add(id);
  }

  private parseUniverse(id: string, data: any, extra: { isFavorite: boolean; lastOpenedAt: string | null; source: 'oauth-granted' | 'linked' }): UniverseDto {
    const user = typeof data?.user === 'string' ? data.user.replace(/^users\//, '') : null;
    const group = typeof data?.group === 'string' ? data.group.replace(/^groups\//, '') : null;
    const root = typeof data?.rootPlace === 'string' ? data.rootPlace.replace(/^places\//, '').replace(/^universes\/[^/]+\/places\//, '') : null;
    return {
      universeId: id,
      displayName: data?.displayName ?? `Universe ${id}`,
      description: data?.description ?? null,
      visibility: data?.visibility ?? null,
      ownerType: group ? 'Group' : user ? 'User' : null,
      ownerUserId: user,
      ownerGroupId: group,
      rootPlaceId: root,
      createTime: data?.createTime ?? null,
      updateTime: data?.updateTime ?? null,
      ...extra,
    };
  }

  /** Only universes explicitly authorized by OAuth / confirmed by Roblox Open Cloud are returned. */
  async listUniverses(session: Session): Promise<{ universes: UniverseDto[]; creatorWideAccess: boolean; note: string }> {
    const grantedIds = new Set<string>();
    let creatorWideAccess = false;
    for (const info of session.resourceInfos) {
      for (const id of info.resources?.universe?.ids ?? []) grantedIds.add(id);
      if (info.resources?.creator?.ids?.includes('U')) creatorWideAccess = true;
    }
    const linked = await this.db.query<{ universe_id: string; is_favorite: boolean; last_opened_at: Date | null }>(
      `SELECT u.id::text AS universe_id,
              EXISTS(SELECT 1 FROM favorites f WHERE f.user_id=$1 AND f.universe_id=u.id) AS is_favorite,
              (SELECT r.opened_at FROM recent_projects r WHERE r.user_id=$1 AND r.universe_id=u.id) AS last_opened_at
       FROM universes u
       WHERE EXISTS (SELECT 1 FROM projects p WHERE p.user_id=$1 AND p.universe_id=u.id)
          OR EXISTS (SELECT 1 FROM favorites f WHERE f.user_id=$1 AND f.universe_id=u.id)
          OR EXISTS (SELECT 1 FROM recent_projects r WHERE r.user_id=$1 AND r.universe_id=u.id)`,
      [session.userId],
    );
    for (const row of linked.rows) grantedIds.add(row.universe_id);

    const universes: UniverseDto[] = [];
    const errors: string[] = [];
    for (const id of grantedIds) {
      try {
        const { data } = await this.cloud(session).call('getUniverse', { universeId: id });
        const metaRow = linked.rows.find((r) => r.universe_id === id);
        const dto = this.parseUniverse(id, data, {
          isFavorite: metaRow?.is_favorite ?? false,
          lastOpenedAt: metaRow?.last_opened_at?.toISOString() ?? null,
          source: session.resourceInfos.some((r) => r.resources?.universe?.ids?.includes(id)) ? 'oauth-granted' : 'linked',
        });
        universes.push(dto);
        await this.db.query(
          `INSERT INTO universes (id, owner_user_id, owner_group_id, display_name, description, visibility, root_place_id, roblox_create_time, roblox_update_time, cached_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())
           ON CONFLICT (id) DO UPDATE SET display_name=EXCLUDED.display_name, description=EXCLUDED.description,
             visibility=EXCLUDED.visibility, root_place_id=EXCLUDED.root_place_id,
             roblox_update_time=EXCLUDED.roblox_update_time, cached_at=now()`,
          [id, dto.ownerUserId, dto.ownerGroupId, dto.displayName, dto.description, dto.visibility, dto.rootPlaceId, dto.createTime, dto.updateTime],
        );
      } catch (err) {
        errors.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    universes.sort((a, b) => (b.updateTime ?? '').localeCompare(a.updateTime ?? ''));
    return {
      universes,
      creatorWideAccess,
      note: creatorWideAccess
        ? 'Roblox OAuth granted creator-wide ("U") access, but Open Cloud has no third-party endpoint to enumerate all creator experiences. Authorize specific universes in the Roblox consent screen or add a known Universe ID below.'
        : errors.length > 0
          ? `Some authorized universes could not be refreshed: ${errors.join('; ')}`
          : 'Only universes granted by your Roblox OAuth authorization are shown. No sample games.',
    };
  }

  async linkUniverse(session: Session, universeId: string): Promise<UniverseDto> {
    if (!/^\d+$/.test(universeId)) throw new AppError('VALIDATION_ERROR', 'Universe ID must be numeric');
    await this.ensureUniverseAllowed(session, universeId);
    const { data } = await this.cloud(session).call('getUniverse', { universeId });
    const dto = this.parseUniverse(universeId, data, { isFavorite: false, lastOpenedAt: null, source: 'linked' });
    await this.db.query(
      `INSERT INTO universes (id, owner_user_id, owner_group_id, display_name, description, visibility, root_place_id, roblox_create_time, roblox_update_time)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET display_name=EXCLUDED.display_name, owner_user_id=EXCLUDED.owner_user_id,
         owner_group_id=EXCLUDED.owner_group_id, root_place_id=EXCLUDED.root_place_id, cached_at=now()`,
      [dto.universeId, dto.ownerUserId, dto.ownerGroupId, dto.displayName, dto.description, dto.visibility, dto.rootPlaceId, dto.createTime, dto.updateTime],
    );
    await this.sessions.audit({ userId: session.userId, action: 'universe.linked', resourceType: 'universe', resourceId: universeId });
    return dto;
  }

  async setFavorite(session: Session, universeId: string, favorite: boolean): Promise<void> {
    await this.ensureUniverseAllowed(session, universeId);
    if (favorite) await this.db.query('INSERT INTO favorites (user_id, universe_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [session.userId, universeId]);
    else await this.db.query('DELETE FROM favorites WHERE user_id=$1 AND universe_id=$2', [session.userId, universeId]);
  }

  async recordOpen(session: Session, universeId: string, placeId?: string): Promise<void> {
    await this.db.query(
      `INSERT INTO recent_projects (user_id, universe_id, place_id, opened_at) VALUES ($1,$2,$3,now())
       ON CONFLICT (user_id, universe_id) DO UPDATE SET place_id=EXCLUDED.place_id, opened_at=now()`,
      [session.userId, universeId, placeId ?? null],
    );
  }

  /** Lists only real places confirmed by Roblox Open Cloud for this universe. */
  async listPlaces(session: Session, universeId: string): Promise<{ places: PlaceDto[]; warnings: string[] }> {
    await this.ensureUniverseAllowed(session, universeId);
    const warnings: string[] = [];
    const places = new Map<string, PlaceDto>();
    const { data: universe } = await this.cloud(session).call<{ displayName?: string; rootPlace?: string }>('getUniverse', { universeId });
    const rootId = typeof universe?.rootPlace === 'string'
      ? universe.rootPlace.replace(/^universes\/[^/]+\/places\//, '').replace(/^places\//, '')
      : null;

    // 1. Official session metadata (universe:read, last 30 days of real play sessions)
    try {
      const { data } = await this.cloud(session).call<{ places?: Array<{ placeId: string; placeName: string; versions?: number[] }> }>(
        'getSessionPlaces', { universeId },
      );
      for (const p of data?.places ?? []) {
        places.set(p.placeId, {
          placeId: p.placeId,
          universeId,
          displayName: p.placeName || `Place ${p.placeId}`,
          description: null,
          isRoot: p.placeId === rootId,
          currentVersion: null,
          updateTime: null,
          lastPlayedVersion: p.versions?.[0] ?? null,
          source: 'session-metadata',
        });
      }
    } catch (err) {
      warnings.push(`Session place metadata unavailable: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 2. Root place details (official GetPlace)
    if (rootId) {
      try {
        const { data } = await this.cloud(session).call<{ displayName?: string; description?: string; updateTime?: string }>(
          'getPlace', { universeId, placeId: rootId },
        );
        const existing = places.get(rootId);
        places.set(rootId, {
          placeId: rootId,
          universeId,
          displayName: data?.displayName ?? existing?.displayName ?? universe?.displayName ?? `Main Place (${rootId})`,
          description: data?.description ?? existing?.description ?? null,
          isRoot: true,
          currentVersion: existing?.currentVersion ?? null,
          updateTime: data?.updateTime ?? existing?.updateTime ?? null,
          lastPlayedVersion: existing?.lastPlayedVersion ?? null,
          source: existing ? existing.source : 'root-place',
        });
      } catch (err) {
        warnings.push(`Root place ${rootId} could not be fetched: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 3. Places linked/imported by this user, verified by Open Cloud
    const linked = await this.db.query<{ place_id: string }>('SELECT place_id::text FROM places WHERE universe_id=$1', [universeId]);
    for (const row of linked.rows) {
      if (places.has(row.place_id)) continue;
      try {
        const { data } = await this.cloud(session).call<{ displayName?: string; description?: string; updateTime?: string }>(
          'getPlace', { universeId, placeId: row.place_id },
        );
        places.set(row.place_id, {
          placeId: row.place_id,
          universeId,
          displayName: data?.displayName ?? `Place ${row.place_id}`,
          description: data?.description ?? null,
          isRoot: row.place_id === rootId,
          currentVersion: null,
          updateTime: data?.updateTime ?? null,
          lastPlayedVersion: null,
          source: 'linked',
        });
      } catch (err) {
        warnings.push(`Linked place ${row.place_id} could not be verified: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 4. Current published/saved version per place (official Assets API, place ID == asset ID)
    const out = [...places.values()];
    for (const place of out) {
      try {
        const { data } = await this.cloud(session).call<{ revisionId?: string; revisionCreateTime?: string }>(
          'getAsset', { assetId: place.placeId },
        );
        place.currentVersion = data?.revisionId ? String(data.revisionId) : null;
        place.updateTime = data?.revisionCreateTime ?? place.updateTime;
        await this.db.query(
          `INSERT INTO places (id, universe_id, display_name, description, is_root, current_version, roblox_update_time)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO UPDATE SET display_name=EXCLUDED.display_name, current_version=EXCLUDED.current_version,
             roblox_update_time=EXCLUDED.roblox_update_time, cached_at=now()`,
          [place.placeId, universeId, place.displayName, place.description, place.isRoot,
            place.currentVersion ? Number(place.currentVersion) : null, place.updateTime],
        );
      } catch (err) {
        warnings.push(`Current version for place ${place.placeId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    out.sort((a, b) => Number(b.isRoot) - Number(a.isRoot) || a.displayName.localeCompare(b.displayName));
    return { places: out, warnings };
  }

  async linkPlace(session: Session, universeId: string, placeId: string): Promise<PlaceDto> {
    if (!/^\d+$/.test(placeId)) throw new AppError('VALIDATION_ERROR', 'Place ID must be numeric');
    await this.ensureUniverseAllowed(session, universeId);
    const { data } = await this.cloud(session).call<any>('getPlace', { universeId, placeId });
    await this.cloud(session).call('getAsset', { assetId: placeId });
    const dto: PlaceDto = {
      placeId, universeId,
      displayName: data?.displayName ?? `Place ${placeId}`,
      description: data?.description ?? null,
      isRoot: Boolean(data?.root),
      currentVersion: null,
      updateTime: data?.updateTime ?? null,
      lastPlayedVersion: null,
      source: 'linked',
    };
    await this.db.query(
      `INSERT INTO places (id, universe_id, display_name, description, is_root, roblox_update_time)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO UPDATE SET display_name=EXCLUDED.display_name, cached_at=now()`,
      [placeId, universeId, dto.displayName, dto.description, dto.isRoot, dto.updateTime],
    );
    await this.sessions.audit({ userId: session.userId, action: 'place.linked', resourceType: 'place', resourceId: placeId });
    return dto;
  }

  private async loadProjectRow(session: Session, projectId: string) {
    const res = await this.db.query<{
      id: string; universe_id: string; place_id: string; source_format: PlaceFileFormat;
      original_file_sha256: string; original_file: Buffer; document: StoredDocument | null;
      base_version: string | null; current_revision: number; dirty: boolean; updated_at: Date;
    }>('SELECT * FROM projects WHERE id=$1 AND user_id=$2', [projectId, session.userId]);
    if (res.rows.length === 0) throw new AppError('NOT_FOUND', 'Project not found');
    return res.rows[0];
  }

  /** Imports a genuine user-exported .rbxl/.rbxlx/.rbxm/.rbxmx file. Never generates fake place content. */
  async importProject(session: Session, universeId: string, placeId: string, buffer: Buffer, filename?: string) {
    await this.ensureUniverseAllowed(session, universeId);
    await this.cloud(session).call('getPlace', { universeId, placeId });
    const detected = detectPlaceFile(buffer, this.config.maxPlaceFileBytes, filename);
    const binaryWarnings: string[] = [];
    let xmlBuffer = buffer;
    if (detected.format === 'rbxl' || detected.format === 'rbxm') {
      const parsed = parseBinaryPlace(buffer, detected.format === 'rbxm');
      binaryWarnings.push(...parsed.warnings);
      xmlBuffer = Buffer.from(serializeXml(parsed.xml), 'utf8');
    } else if (detected.format === 'rbxmx') {
      // A model XML file has unparented root instances; place them under Workspace
      // before creating the editor document so it behaves like an inserted Studio model.
      try {
        xmlBuffer = wrapXmlModelInWorkspace(buffer);
      } catch (err) {
        throw new AppError('VALIDATION_ERROR', `Invalid .rbxmx XML: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    const doc = parsePlaceDocument(xmlBuffer);
    doc.warnings.unshift(...binaryWarnings);
    if (detected.format === 'rbxm' || detected.format === 'rbxmx') {
      doc.warnings.push('Model file imported into Workspace; publish sends a valid place (.rbxlx) with the model inside Workspace.');
    }
    const storedDoc: StoredDocument = {
      format: 'rbxlx', xml: doc.xml, nextReferent: doc.nextReferent, warnings: doc.warnings, newline: doc.newline,
    };
    const summary = this.summarizeDocument(doc);

    let baseVersion: string | null = null;
    try {
      const { data } = await this.cloud(session).call<{ revisionId?: string }>('getAsset', { assetId: placeId });
      baseVersion = data?.revisionId ? String(data.revisionId) : null;
    } catch { /* asset:read scope may not be granted; version remains unknown */ }

    await this.db.query(
      `INSERT INTO universes (id, display_name) VALUES ($1, 'Universe ' || $1) ON CONFLICT (id) DO NOTHING`,
      [universeId],
    );
    await this.db.query(
      `INSERT INTO places (id, universe_id, display_name) VALUES ($1,$2,'Place ' || $1) ON CONFLICT (id) DO NOTHING`,
      [placeId, universeId],
    );

    const res = await this.db.query<{ id: string }>(
      `INSERT INTO projects (user_id, universe_id, place_id, source_format, original_file_sha256, original_file, document, base_version)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (user_id, place_id) DO UPDATE SET
         source_format=EXCLUDED.source_format, original_file_sha256=EXCLUDED.original_file_sha256,
         original_file=EXCLUDED.original_file, document=EXCLUDED.document, base_version=EXCLUDED.base_version,
         current_revision=projects.current_revision + 1, dirty=false, updated_at=now()
       RETURNING id`,
      [session.userId, universeId, placeId, detected.format, detected.sha256, buffer,
        JSON.stringify(storedDoc), baseVersion],
    );
    const projectId = res.rows[0].id;
    await this.db.query(
      `INSERT INTO project_revisions (project_id, revision, operation_type, operation_payload, author_user_id)
       VALUES ($1, 1, 'import', $2, $3) ON CONFLICT DO NOTHING`,
      [projectId, JSON.stringify({ sha256: detected.sha256, format: detected.format, size: detected.size }), session.userId],
    );
    await this.recordOpen(session, universeId, placeId);
    await this.sessions.audit({
      userId: session.userId, action: 'project.imported', resourceType: 'project', resourceId: projectId,
      details: { universeId, placeId, format: detected.format, size: detected.size, sha256: detected.sha256 },
    });
    return {
      projectId,
      universeId,
      placeId,
      format: detected.format,
      sha256: detected.sha256,
      size: detected.size,
      baseVersion,
      editable: true,
      summary,
      warnings: doc.warnings,
    };
  }

  summarizeDocument(doc: PlaceDocument) {
    return {
      instanceCount: doc.index.size,
      services: rootHandles(doc).map((n) => nodeSummary(doc, n)),
      scriptCount: listScripts(doc).length,
      warnings: doc.warnings,
    };
  }

  async getProject(session: Session, projectId: string) {
    const row = await this.loadProjectRow(session, projectId);
    await this.recordOpen(session, row.universe_id, row.place_id);
    let doc: PlaceDocument | null = null;
    if (row.document) doc = hydrateDocument(row.document);
    return {
      id: row.id,
      universeId: row.universe_id,
      placeId: row.place_id,
      format: row.source_format,
      sha256: row.original_file_sha256,
      baseVersion: row.base_version,
      currentRevision: row.current_revision,
      dirty: row.dirty,
      editable: Boolean(doc),
      warnings: doc ? publishWarnings(doc) : [],
      explorer: doc ? rootHandles(doc).map((n) => this.nodeTree(doc!, n)) : [],
      scripts: doc ? listScripts(doc).map((s) => ({ ...s, source: undefined, bytes: s.bytes })) : [],
    };
  }

  private nodeTree(doc: PlaceDocument, node: import('../place/model.js').NodeHandle): any {
    const summary = nodeSummary(doc, node);
    const children: unknown[] = [];
    const walk = (els: XmlElement[]) => {
      for (const el of els) {
        if (el.name !== 'Item') continue;
        const ref = el.attributes.find((a) => a.name === 'referent')?.value;
        if (!ref) continue;
        const handle = getNode(doc, ref);
        children.push(this.nodeTree(doc, handle));
      }
    };
    walk(node.element.children.filter((c): c is XmlElement => c.kind === 'element'));
    return { ...summary, properties: readEditorProperties(node).slice(0, 30), children };
  }

  async getNodeDetails(session: Session, projectId: string, referent: string) {
    const row = await this.loadProjectRow(session, projectId);
    if (!row.document) throw new AppError('UNSUPPORTED_FORMAT', 'This project has no editable instance tree');
    const doc = hydrateDocument(row.document);
    const node = getNode(doc, referent);
    const summary = nodeSummary(doc, node);
    return {
      ...summary,
      properties: readEditorProperties(node),
      source: ['Script', 'LocalScript', 'ModuleScript'].includes(summary.className) ? readScriptSource(node) : undefined,
      tags: readEditorProperties(node).find((p) => p.name === 'Tags')?.value,
    };
  }

  async applyOperation(session: Session, projectId: string, op: unknown) {
    const row = await this.loadProjectRow(session, projectId);
    if (!row.document) throw new AppError('UNSUPPORTED_FORMAT', 'This project is not editable');
    const doc = hydrateDocument(row.document);
    const result = applyOperation(doc, op);
    const stored: StoredDocument = { format: 'rbxlx', xml: doc.xml, nextReferent: doc.nextReferent, warnings: doc.warnings, newline: doc.newline };
    const revision = row.current_revision + 1;
    await this.db.query(
      'UPDATE projects SET document=$1, current_revision=$2, dirty=true, updated_at=now() WHERE id=$3',
      [JSON.stringify(stored), revision, projectId],
    );
    await this.db.query(
      'INSERT INTO project_revisions (project_id, revision, operation_type, operation_payload, author_user_id) VALUES ($1,$2,$3,$4,$5)',
      [projectId, revision, (op as PlaceOperation)?.type ?? 'unknown', JSON.stringify(op), session.userId],
    );
    await this.sessions.audit({ userId: session.userId, action: 'project.operation', resourceType: 'project', resourceId: projectId, details: { revision, op: (op as PlaceOperation)?.type } });
    await this.cache.publish(`project:${projectId}`, JSON.stringify({ revision, by: session.userId, affected: result.affectedReferents, message: result.message }));
    return { ...result, revision, warnings: publishWarnings(doc, result.affectedReferents) };
  }

  async exportProject(session: Session, projectId: string): Promise<{ filename: string; mimeType: string; buffer: Buffer; sha256: string }> {
    const row = await this.loadProjectRow(session, projectId);
    const { createHash } = await import('node:crypto');
    if (row.document && row.source_format === 'rbxl' && !row.dirty) {
      // Untouched binary place: publish the exact user-exported bytes for full fidelity.
      // Model files (.rbxm) are never passed through because Open Cloud expects a Place file.
      return {
        filename: `turk-studio-place-${row.place_id}.${row.source_format}`,
        mimeType: 'application/octet-stream',
        buffer: row.original_file,
        sha256: row.original_file_sha256,
      };
    }
    const buffer = serializePlaceDocument(hydrateDocument(row.document!));
    return {
      filename: `turk-studio-place-${row.place_id}.rbxlx`,
      mimeType: 'application/xml',
      buffer,
      sha256: createHash('sha256').update(buffer).digest('hex'),
    };
  }

  /** Real Open Cloud Place Publishing with mandatory confirmation and operation polling. */
  async publishProject(
    session: Session,
    projectId: string,
    opts: { confirm: boolean; published: boolean; expectedVersion?: string },
  ) {
    if (opts.confirm !== true) {
      throw new AppError('VALIDATION_ERROR', 'Publication requires explicit confirmation: send { "confirm": true }.', 400);
    }
    const row = await this.loadProjectRow(session, projectId);
    await this.ensureUniverseAllowed(session, row.universe_id);
    const cloud = this.cloud(session);
    const scopes = await session.auth.scopes();
    const required = opts.published ? 'universe:publish' : 'universe-places:write';
    if (!scopes.includes(required) && !scopes.includes('asset:write')) {
      throw new AppError('INSUFFICIENT_SCOPE', `Publishing with published=${opts.published} requires the "${required}" OAuth scope (or asset:write). Reconnect your Roblox account with the required permissions.`, 403, { required, granted: scopes });
    }
    if (opts.expectedVersion && row.base_version && opts.expectedVersion !== row.base_version) {
      throw new AppError('CONFLICT', `Place changed on Roblox since import (expected ${row.base_version}, current ${opts.expectedVersion}). Re-import the latest place file to avoid overwriting newer work.`, 409);
    }

    const exported = await this.exportProject(session, projectId);
    const form = new FormData();
    form.append('request', JSON.stringify({
      assetId: String(row.place_id),
      assetType: 'Place',
      published: opts.published,
    }));
    form.append('fileContent', new Blob([new Uint8Array(exported.buffer)], { type: exported.mimeType }), exported.filename);

    const { data: upload } = await cloud.call<{ path?: string; operationId?: string }>('updateAsset', { assetId: row.place_id }, { formData: form, timeoutMs: 120000 });
    const operationId = (upload?.operationId ?? upload?.path?.replace(/^operations\//, '') ?? '').trim();
    if (!operationId) throw new AppError('ROBLOX_API_ERROR', 'Roblox accepted upload but returned no operation ID', 502, upload);

    await this.db.query(
      `INSERT INTO publish_operations (project_id, user_id, place_id, operation_id, published, file_sha256)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [projectId, session.userId, row.place_id, operationId, opts.published, exported.sha256],
    );
    await this.sessions.audit({
      userId: session.userId, action: 'project.publish.started', resourceType: 'place', resourceId: row.place_id,
      details: { projectId, operationId, published: opts.published, sha256: exported.sha256, revision: row.current_revision },
    });

    // Poll official async operation until done (bounded)
    let done = false;
    let result: any = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const { data } = await cloud.call<any>('getOperation', { operationId });
      if (data?.done) { done = true; result = data; break; }
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!done) {
      await this.db.query(`UPDATE publish_operations SET status='timeout' WHERE operation_id=$1`, [operationId]);
      throw new AppError('ROBLOX_API_ERROR', `Roblox publish operation ${operationId} did not finish within 40s. Check its status later.`, 504, { operationId });
    }
    if (result?.error) {
      const msg = result.error?.message ?? JSON.stringify(result.error);
      await this.db.query(`UPDATE publish_operations SET status='failed', error_message=$2 WHERE operation_id=$1`, [operationId, msg]);
      await this.sessions.audit({ userId: session.userId, action: 'project.publish.failed', resourceType: 'place', resourceId: row.place_id, success: false, details: { operationId, error: result.error } });
      throw new AppError('ROBLOX_API_ERROR', `Roblox rejected the place upload: ${msg}`, 502, { operationId, error: result.error });
    }
    const revisionId = result?.response?.revisionId ? String(result.response.revisionId) : null;
    const isPublished = Boolean(result?.response?.isPublished ?? opts.published);
    await this.db.query(`UPDATE publish_operations SET status='succeeded', revision_id=$2, completed_at=now() WHERE operation_id=$1`, [operationId, revisionId ? Number(revisionId) : null]);
    await this.db.query('UPDATE projects SET dirty=false, base_version=$2, updated_at=now() WHERE id=$1', [projectId, revisionId ? Number(revisionId) : row.base_version]);
    await this.sessions.audit({ userId: session.userId, action: 'project.publish.succeeded', resourceType: 'place', resourceId: row.place_id, details: { operationId, revisionId, isPublished } });
    return { operationId, revisionId, published: isPublished, status: 'succeeded' };
  }

  async listVersions(session: Session, placeId: string) {
    await this.cloud(session).call('getAsset', { assetId: placeId });
    const { data } = await this.cloud(session).call<{ assetVersions?: Array<{ path?: string; createTime?: string; published?: boolean }>; nextPageToken?: string }>(
      'listAssetVersions', { assetId: placeId }, { query: { maxPageSize: 50 } },
    );
    const versions = (data?.assetVersions ?? []).map((v) => ({
      version: v.path?.split('/').pop() ?? null,
      createTime: v.createTime ?? null,
      published: Boolean(v.published),
    }));
    let contributors: unknown = null;
    try {
      const c = await this.cloud(session).call('getPlaceContributors', { placeId });
      contributors = c.data;
    } catch { /* API key only; not available via OAuth */ }
    return { placeId, versions, nextPageToken: data?.nextPageToken ?? null, contributors };
  }

  async callOfficial(session: Session, endpoint: EndpointName, params: Record<string, string | number> = {}, query?: Record<string, string | number | undefined>, body?: unknown) {
    return this.cloud(session).call(endpoint, params, { query, body });
  }
}
