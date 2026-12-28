import { describe, expect, it } from 'vitest';
import { analyzeLuau, autocompleteLuau, searchLuau, tokenizeLuau } from '../src/place/luau.js';

describe('Luau static analysis', () => {
  it('accepts valid Luau code', () => {
    const src = `local Players = game:GetService("Players")\nlocal function onPlayer(player)\n\tprint(player.Name)\nend\nPlayers.PlayerAdded:Connect(onPlayer)\n`;
    expect(analyzeLuau(src).diagnostics).toEqual([]);
    expect(analyzeLuau(src).symbols).toContain('onPlayer');
  });

  it('reports unclosed blocks, brackets and strings', () => {
    const res = analyzeLuau('if true then\n  local x = "unterminated\n  print(x\n');
    expect(res.diagnostics.some((d) => d.code === 'LUAU_UNCLOSED_BRACKET')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'LUAU_MISSING_END')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'LUAU_UNTERMINATED_STRING')).toBe(true);
  });

  it('tokenizes comments, long strings and numbers', () => {
    const tokens = tokenizeLuau('--[[ block ]] local n = 0xFF -- note\nlocal s = [=[hello]=]').tokens;
    expect(tokens.some((t) => t.kind === 'comment' && t.value.includes('block'))).toBe(true);
    expect(tokens.some((t) => t.kind === 'string' && t.value.includes('hello'))).toBe(true);
    expect(tokens.some((t) => t.kind === 'number' && t.value === '0xFF')).toBe(true);
  });

  it('searches and autocompletes from real source symbols', () => {
    const src = 'local function teleportHome(player)\n\tprint(player)\nend\n';
    expect(searchLuau(src, 'teleport')).toHaveLength(1);
    expect(searchLuau(src, 'function\\s+\\w+', true)).toHaveLength(1);
    expect(autocompleteLuau(src, 'tele')).toContain('teleportHome');
    expect(autocompleteLuau(src, 'Replicated')).toContain('ReplicatedStorage');
  });
});
