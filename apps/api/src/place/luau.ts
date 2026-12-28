/**
 * Real Luau static analysis (subset) — lexer + block balance + common syntax checks.
 * This is NOT a full Luau parser/compiler; diagnostics are labelled as static checks.
 */

export interface LuauDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  code: string;
  message: string;
}

export interface LuauToken {
  kind: 'identifier' | 'keyword' | 'number' | 'string' | 'comment' | 'punctuation' | 'operator';
  value: string;
  line: number;
  column: number;
}

const KEYWORDS = new Set([
  'and', 'break', 'continue', 'do', 'else', 'elseif', 'end', 'false', 'for',
  'function', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return',
  'then', 'true', 'until', 'while', 'export', 'type', 'typeof',
]);

export const LUAU_GLOBALS = [
  'game', 'workspace', 'script', 'workspace', 'Instance', 'Vector3', 'Vector2',
  'CFrame', 'Color3', 'BrickColor', 'UDim', 'UDim2', 'Ray', 'RaycastParams',
  'OverlapParams', 'Enum', 'Tick', 'tick', 'time', 'os', 'math', 'string', 'table',
  'coroutine', 'task', 'print', 'warn', 'error', 'assert', 'pcall', 'xpcall',
  'require', 'spawn', 'delay', 'wait', 'typeof', 'type', 'pairs', 'ipairs',
  'next', 'select', 'unpack', 'tonumber', 'tostring', 'setmetatable',
  'getmetatable', 'rawget', 'rawset', 'rawequal', 'rawlen', 'collectgarbage',
  'Buffer', 'buffer', 'utf8', 'Font', 'NumberRange', 'NumberSequence',
  'ColorSequence', 'Rect', 'DateTime', 'RunService', 'Players', 'ReplicatedStorage',
  'ServerScriptService', 'ServerStorage', 'StarterGui', 'StarterPlayer',
  'Lighting', 'Teams', 'SoundService', 'TextChatService', 'HttpService',
];

export function tokenizeLuau(source: string): { tokens: LuauToken[]; diagnostics: LuauDiagnostic[] } {
  const tokens: LuauToken[] = [];
  const diagnostics: LuauDiagnostic[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const n = source.length;
  const advance = (count = 1) => {
    for (let k = 0; k < count && i < n; k++) {
      if (source[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  };

  while (i < n) {
    const ch = source[i];
    if (/\s/.test(ch)) { advance(); continue; }

    // Comments
    if (source.startsWith('--', i)) {
      const startLine = line, startCol = col;
      let value = '';
      advance(2);
      value += '--';
      const long = matchLongBracket(source, i);
      if (long) {
        value += source.slice(i, i + long.total);
        advance(long.total);
        tokens.push({ kind: 'comment', value, line: startLine, column: startCol });
        continue;
      }
      while (i < n && source[i] !== '\n') { value += source[i]; advance(); }
      tokens.push({ kind: 'comment', value, line: startLine, column: startCol });
      continue;
    }

    // Long strings [[...]], [=[...]=]
    const long = matchLongBracket(source, i);
    if (long) {
      tokens.push({ kind: 'string', value: source.slice(i, i + long.total), line, column: col });
      advance(long.total);
      continue;
    }

    // Quoted strings
    if (ch === '"' || ch === "'" || ch === '`') {
      const startLine = line, startCol = col;
      const quote = ch;
      let value = quote;
      advance();
      let closed = false;
      while (i < n) {
        if (source[i] === '\\') {
          value += source[i]; advance();
          if (i < n) { value += source[i]; advance(); }
          continue;
        }
        if (source[i] === quote) { value += quote; advance(); closed = true; break; }
        if (source[i] === '\n' && quote !== '`') break;
        value += source[i]; advance();
      }
      if (!closed) {
        diagnostics.push({ line: startLine, column: startCol, severity: 'error', code: 'LUAU_UNTERMINATED_STRING', message: `Unterminated ${quote === '`' ? 'interpolated ' : ''}string literal` });
      }
      tokens.push({ kind: 'string', value, line: startLine, column: startCol });
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[i + 1] ?? ''))) {
      const start = i;
      while (i < n && /[0-9a-fA-FxX._eE+-]/.test(source[i])) {
        if ((source[i] === '+' || source[i] === '-') && !/[eEpP]/.test(source[i - 1])) break;
        advance();
      }
      tokens.push({ kind: 'number', value: source.slice(start, i), line, column: col - (i - start) });
      continue;
    }

    // Identifiers / keywords
    if (/[A-Za-z_]/.test(ch)) {
      const start = i, startCol = col;
      while (i < n && /[A-Za-z0-9_]/.test(source[i])) advance();
      const value = source.slice(start, i);
      tokens.push({ kind: KEYWORDS.has(value) ? 'keyword' : 'identifier', value, line, column: startCol });
      continue;
    }

    const startCol = col;
    const two = source.slice(i, i + 2);
    if (['==', '~=', '<=', '>=', '..', '+=', '-=', '*=', '/=', '%=', '^=', '//', '::', '->'].includes(two)) {
      tokens.push({ kind: 'operator', value: two, line, column: startCol });
      advance(2);
      continue;
    }
    if ('(){}[].,:;+-*/%^#=<>~&|?'.includes(ch)) {
      tokens.push({ kind: 'punctuation', value: ch, line, column: startCol });
      advance();
      continue;
    }
    advance();
  }
  return { tokens, diagnostics };
}

function matchLongBracket(source: string, at: number): { total: number } | null {
  if (source[at] !== '[') return null;
  let eq = 0;
  let j = at + 1;
  while (source[j] === '=') { eq++; j++; }
  if (source[j] !== '[') return null;
  const open = `[${'='.repeat(eq)}[`;
  const close = `]${'='.repeat(eq)}]`;
  const end = source.indexOf(close, j + 1);
  if (end === -1) return null;
  return { total: end + close.length - at };
}

export function analyzeLuau(source: string): { diagnostics: LuauDiagnostic[]; symbols: string[]; lineCount: number } {
  const { tokens, diagnostics } = tokenizeLuau(source);
  const code = tokens.filter((t) => t.kind !== 'comment' && t.kind !== 'string');

  // Bracket balance
  const stack: Array<{ value: string; line: number; column: number }> = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  for (const t of code) {
    if (['(', '[', '{'].includes(t.value)) stack.push({ value: t.value, line: t.line, column: t.column });
    else if (t.value in pairs) {
      const top = stack.pop();
      if (!top || top.value !== pairs[t.value]) {
        diagnostics.push({ line: t.line, column: t.column, severity: 'error', code: 'LUAU_UNMATCHED_BRACKET', message: `Unexpected "${t.value}"` });
      }
    }
  }
  for (const left of stack) {
    diagnostics.push({ line: left.line, column: left.column, severity: 'error', code: 'LUAU_UNCLOSED_BRACKET', message: `Unclosed "${left.value}"` });
  }

  // Block balance + control-flow keyword checks
  const openBlocks: Array<{ keyword: string; line: number; column: number }> = [];
  let expectThenForIf: Array<{ line: number; column: number }> = [];
  let expectDoForLoop: Array<{ line: number; column: number }> = [];
  let repeatDepth = 0;
  const symbols = new Set<string>();

  for (let idx = 0; idx < code.length; idx++) {
    const t = code[idx];
    if (t.kind === 'identifier') symbols.add(t.value);
    if (t.kind !== 'keyword') continue;
    if (t.value === 'if' || t.value === 'elseif') expectThenForIf.push({ line: t.line, column: t.column });
    if (t.value === 'then') {
      if (expectThenForIf.length === 0) diagnostics.push({ line: t.line, column: t.column, severity: 'error', code: 'LUAU_UNEXPECTED_THEN', message: '"then" without matching "if"/"elseif"' });
      else {
        expectThenForIf.pop();
        openBlocks.push({ keyword: 'if', line: t.line, column: t.column });
      }
    }
    if (t.value === 'for' || t.value === 'while') expectDoForLoop.push({ line: t.line, column: t.column });
    if (t.value === 'do') {
      if (expectDoForLoop.length > 0) expectDoForLoop.pop();
      else openBlocks.push({ keyword: 'do', line: t.line, column: t.column });
    }
    if (t.value === 'function') {
      openBlocks.push({ keyword: 'function', line: t.line, column: t.column });
      // capture function name if present
      const next = code[idx + 1];
      if (next?.kind === 'identifier') symbols.add(next.value);
    }
    if (t.value === 'repeat') repeatDepth++;
    if (t.value === 'until') {
      if (repeatDepth === 0) diagnostics.push({ line: t.line, column: t.column, severity: 'error', code: 'LUAU_UNEXPECTED_UNTIL', message: '"until" without matching "repeat"' });
      else repeatDepth--;
    }
    if (t.value === 'end') {
      const block = openBlocks.pop();
      if (!block) diagnostics.push({ line: t.line, column: t.column, severity: 'error', code: 'LUAU_UNEXPECTED_END', message: '"end" without matching block opener' });
    }
  }
  for (const pending of expectThenForIf) diagnostics.push({ line: pending.line, column: pending.column, severity: 'error', code: 'LUAU_MISSING_THEN', message: 'Missing "then"' });
  for (const pending of expectDoForLoop) diagnostics.push({ line: pending.line, column: pending.column, severity: 'error', code: 'LUAU_MISSING_DO', message: 'Missing "do"' });
  for (const block of openBlocks) diagnostics.push({ line: block.line, column: block.column, severity: 'error', code: 'LUAU_MISSING_END', message: `Unclosed "${block.keyword}" block — missing "end"` });
  for (let k = 0; k < repeatDepth; k++) diagnostics.push({ line: 1, column: 1, severity: 'error', code: 'LUAU_MISSING_UNTIL', message: 'Unclosed "repeat" block — missing "until"' });

  return {
    diagnostics: diagnostics.sort((a, b) => a.line - b.line || a.column - b.column),
    symbols: [...symbols].sort(),
    lineCount: source.split('\n').length,
  };
}

export function searchLuau(source: string, query: string, regex = false): Array<{ line: number; column: number; text: string }> {
  if (!query) return [];
  const lines = source.split('\n');
  const matcher = regex ? new RegExp(query, 'g') : null;
  const out: Array<{ line: number; column: number; text: string }> = [];
  lines.forEach((text, idx) => {
    if (matcher) {
      matcher.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = matcher.exec(text)) !== null) {
        out.push({ line: idx + 1, column: m.index + 1, text });
        if (m[0].length === 0) matcher.lastIndex++;
      }
    } else {
      let from = 0;
      while (true) {
        const pos = text.toLowerCase().indexOf(query.toLowerCase(), from);
        if (pos === -1) break;
        out.push({ line: idx + 1, column: pos + 1, text });
        from = pos + query.length;
      }
    }
  });
  return out;
}

export function autocompleteLuau(source: string, prefix: string): string[] {
  const { symbols } = analyzeLuau(source);
  const pool = [...new Set([...LUAU_GLOBALS, ...KEYWORDS, ...symbols])];
  const lower = prefix.toLowerCase();
  return pool.filter((s) => s.toLowerCase().startsWith(lower)).sort().slice(0, 40);
}
