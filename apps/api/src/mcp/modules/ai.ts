import { allHandles, getPath, nodeSummary, type PlaceDocument } from '../../place/model.js';
import { analyzeLuau } from '../../place/luau.js';
import { listScripts, publishWarnings } from '../../place/operations.js';
import { readEditorProperties, readScriptSource } from '../../place/properties.js';
import { loadDocument, tool, type McpToolDefinition } from '../context.js';

export const aiTools: McpToolDefinition[] = [
  tool('AI', 'ai.inspect_place', 'Produce a real structural report of the active place (services, class distribution, scripts, warnings).', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const byClass: Record<string, number> = {};
    for (const n of allHandles(doc)) {
      const c = nodeSummary(doc, n).className;
      byClass[c] = (byClass[c] ?? 0) + 1;
    }
    return {
      instanceCount: doc.index.size,
      distinctClasses: Object.keys(byClass).length,
      topClasses: Object.entries(byClass).sort((a, b) => b[1] - a[1]).slice(0, 15),
      scriptCount: listScripts(doc).length,
      warnings: publishWarnings(doc),
    };
  }),
  tool('AI', 'ai.summarize_script', 'Extract structural facts (functions, services, remotes, events, pcall/task usage, diagnostics) from a real script.', {
    type: 'object', required: ['referent'], properties: { referent: { type: 'string' } },
  }, async (a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const node = doc.index.get(String(a.referent));
    if (!node) throw new Error('Referent not found');
    const source = readScriptSource(node);
    const analysis = analyzeLuau(source);
    const count = (re: RegExp) => (source.match(re) ?? []).length;
    return {
      referent: node.referent,
      path: getPath(doc, node),
      lines: analysis.lineCount,
      bytes: Buffer.byteLength(source, 'utf8'),
      functions: analysis.symbols.filter((s) => /^[A-Za-z_]/.test(s)).slice(0, 50),
      diagnostics: analysis.diagnostics,
      servicesUsed: [...new Set(source.match(/game:GetService\("([^"]+)"\)/g) ?? [])],
      remotes: count(/RemoteEvent|RemoteFunction/g),
      connections: count(/:Connect\(/g),
      protectedCalls: count(/pcall\(|xpcall\(/g),
      yields: count(/task\.wait|wait\(/g),
    };
  }),
  tool('AI', 'ai.find_suspicious_patterns', 'Scan real Luau sources for risky patterns (unprotected requires, infinite loops, raw HTTP, unbounded waits).', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const checks: Array<{ pattern: RegExp; code: string; message: string }> = [
      { pattern: /loadstring\s*\(/g, code: 'LUAU_LOADSTRING', message: 'loadstring is disabled in Roblox Luau' },
      { pattern: /while\s+true\s+do/g, code: 'LUAU_INFINITE_LOOP', message: 'Unbounded while true loop without task.wait' },
      { pattern: /HttpService:GetAsync|HttpService:PostAsync/g, code: 'LUAU_HTTP', message: 'External HTTP call — verify HttpService is enabled and URL is trusted' },
      { pattern: /\.Value\s*=/g, code: 'LUAU_VALUE_WRITE', message: 'Writes a .Value property — verify server/client authority' },
      { pattern: /game:GetService\("TeleportService"\)/g, code: 'LUAU_TELEPORT', message: 'TeleportService usage' },
    ];
    const findings = [];
    for (const s of listScripts(doc)) {
      for (const check of checks) {
        check.pattern.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = check.pattern.exec(s.source)) !== null) {
          const line = s.source.slice(0, m.index).split('\n').length;
          findings.push({ script: s.path, referent: s.referent, line, code: check.code, message: check.message, match: m[0] });
        }
      }
    }
    return { scriptsScanned: listScripts(doc).length, findings };
  }),
  tool('AI', 'ai.find_unused_scripts', 'Find scripts that are never referenced by require(), LocalScript parent, or script name in other sources.', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const scripts = listScripts(doc);
    const allSource = scripts.map((s) => s.source).join('\n');
    const unused = scripts.filter((s) => {
      if (s.className === 'LocalScript') return false; // loaded by engine from StarterPlayer/StarterGui
      if (new RegExp(`require\\([^)]*${s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(allSource)) return false;
      return !allSource.toLowerCase().includes(s.name.toLowerCase());
    });
    return { totalScripts: scripts.length, potentiallyUnused: unused.map(({ source: _s, ...s }) => s) };
  }),
  tool('AI', 'ai.suggest_property_fixes', 'Inspect real BasePart/UI property combinations for common Roblox issues (anchored + CanCollide, invisible UI, negative size).', {}, async (_a, ctx) => {
    const { doc } = await loadDocument(ctx);
    const suggestions = [];
    for (const node of allHandles(doc)) {
      const props = Object.fromEntries(readEditorProperties(node).map((p) => [p.name, p.value]));
      const path = getPath(doc, node);
      if (props.Anchored === false && props.CanCollide === false && props.CanTouch === false && props.CanQuery === false) {
        suggestions.push({ path, referent: node.referent, issue: 'Part is unanchored with all collisions/queries disabled — it may fall forever' });
      }
      if (props.Visible === false) suggestions.push({ path, referent: node.referent, issue: 'GUI element is hidden (Visible=false)' });
      if (props.size && typeof props.size === 'object' && Object.values(props.size as object).some((v) => Number(v) <= 0)) {
        suggestions.push({ path, referent: node.referent, issue: 'Non-positive part size' });
      }
    }
    return { suggestions };
  }),
  tool('AI', 'ai.generate_luau_snippet', 'Generate a real, valid Luau code template locally (no external model call) for common Roblox tasks.', {
    type: 'object', required: ['kind'], properties: {
      kind: { type: 'string', enum: ['remote_event_server', 'remote_event_client', 'module_script', 'leaderstats', 'touch_handler'] },
      name: { type: 'string' },
    },
  }, async (a) => {
    const name = String(a.name ?? 'MyHandler').replace(/[^A-Za-z0-9_]/g, '') || 'MyHandler';
    const templates: Record<string, string> = {
      remote_event_server: `local ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal remote = ReplicatedStorage:WaitForChild("${name}")\n\nremote.OnServerEvent:Connect(function(player, ...)\n\t-- Validate player input on the server\n\tprint(player.Name, ...)\nend)\n`,
      remote_event_client: `local ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal remote = ReplicatedStorage:WaitForChild("${name}")\n\nremote:FireServer()\n`,
      module_script: `local ${name} = {}\n\nfunction ${name}.init()\n\treturn true\nend\n\nreturn ${name}\n`,
      leaderstats: `local Players = game:GetService("Players")\n\nPlayers.PlayerAdded:Connect(function(player)\n\tlocal leaderstats = Instance.new("Folder")\n\tleaderstats.Name = "leaderstats"\n\tleaderstats.Parent = player\n\n\tlocal coins = Instance.new("IntValue")\n\tcoins.Name = "Coins"\n\tcoins.Value = 0\n\tcoins.Parent = leaderstats\nend)\n`,
      touch_handler: `local part = script.Parent\n\npart.Touched:Connect(function(hit)\n\tlocal character = hit.Parent\n\tlocal player = game:GetService("Players"):GetPlayerFromCharacter(character)\n\tif player then\n\t\tprint(player.Name .. " touched " .. part.Name)\n\tend\nend)\n`,
    };
    const source = templates[a.kind];
    return { kind: a.kind, source, diagnostics: analyzeLuau(source).diagnostics, note: 'Locally generated Luau template; review before publishing.' };
  }),
  tool('AI', 'ai.review_publish_risk', 'Assess real publish readiness from scopes, version conflict, serialized size and unsupported classes.', {}, async (_a, ctx) => {
    const { doc, row } = await loadDocument(ctx);
    const exported = await ctx.projects.exportProject(ctx.session, row.id);
    const scopes = await ctx.session.auth.scopes();
    let liveVersion: string | null = null;
    try {
      const { data } = await ctx.projects.cloud(ctx.session).call<{ revisionId?: string }>('getAsset', { assetId: row.place_id });
      liveVersion = data?.revisionId ? String(data.revisionId) : null;
    } catch { /* asset:read may be absent */ }
    const risks: string[] = [];
    if (liveVersion && row.base_version && liveVersion !== row.base_version) risks.push(`Version conflict: imported base ${row.base_version}, live ${liveVersion}`);
    if (!scopes.includes('universe:publish') && !scopes.includes('asset:write')) risks.push('Missing universe:publish OAuth scope');
    if (exported.buffer.length > 20 * 1024 * 1024) risks.push('Place file exceeds 20 MB Roblox upload limit');
    risks.push(...publishWarnings(doc));
    return {
      ready: risks.length === 0,
      risks,
      scopes,
      placeId: row.place_id,
      baseVersion: row.base_version,
      liveVersion,
      bytes: exported.buffer.length,
    };
  }),
];
