import { isRecord } from './foundry-utils';

export interface OfficialConfigLiterals {
  skills: Record<string, unknown>;
  languages: Record<string, unknown>;
  currencies: Record<string, unknown>;
  defaultCurrency: string;
}

export interface OfficialMetadataInput {
  systemJson: string;
  localizationJson: string;
  configSource: string;
  licenseText: string;
  sourceCommit: string;
  requiredLocalizationKeys?: string[];
  licenseSha256?: string;
}

export interface OfficialMetadata {
  system: { id: string; version: string; packs: Array<{ name: string; path: string; type: string; label?: string }> };
  localization: Record<string, unknown>;
  config: OfficialConfigLiterals;
  license: { text: string; sha256?: string };
  provenance: { commit: string; systemVersion: string };
  localizationDiagnostics: Array<{ key: string; source: 'lang/en.json'; message: string }>;
}

interface Token { kind: 'identifier' | 'string' | 'number' | 'punctuation' | 'template'; value: string; offset: number }

const literalKeys = ['skills', 'languages', 'currencies', 'defaultCurrency'] as const;
type LiteralKey = typeof literalKeys[number];

export function parseOfficialMetadata(input: OfficialMetadataInput): OfficialMetadata {
  const systemValue = parseJson(input.systemJson, 'system.json');
  if (!isRecord(systemValue) || systemValue.id !== 'dnd5e' || typeof systemValue.version !== 'string' || !/^6\.0\.\d+$/.test(systemValue.version)) {
    throw new Error('system.json: missing required dnd5e id or unsupported system version.');
  }
  if (!Array.isArray(systemValue.packs) || systemValue.packs.length === 0) throw new Error('system.json: packs must be a non-empty array.');
  const packs = systemValue.packs.map((pack, index) => {
    if (!isRecord(pack) || typeof pack.name !== 'string' || !pack.name || typeof pack.path !== 'string' || !isSafePackPath(pack.path) || typeof pack.type !== 'string' || !pack.type || (pack.label !== undefined && typeof pack.label !== 'string')) {
      throw new Error(`system.json: invalid pack declaration at packs[${index}].`);
    }
    return { name: pack.name, path: pack.path, type: pack.type, ...(typeof pack.label === 'string' ? { label: pack.label } : {}) };
  });

  const localizationValue = parseJson(input.localizationJson, 'lang/en.json');
  if (!isRecord(localizationValue) || !isLocalization(localizationValue)) throw new Error('lang/en.json: expected a nested object of labels.');
  if (!/^([0-9a-f]{40})$/i.test(input.sourceCommit)) throw new Error('source provenance: invalid commit SHA.');
  if (typeof input.licenseText !== 'string') throw new Error('LICENSE.txt: expected text.');
  if (input.licenseSha256 !== undefined && !/^[0-9a-f]{64}$/i.test(input.licenseSha256)) throw new Error('LICENSE.txt: invalid verified SHA-256.');

  const config = parseConfigLiterals(input.configSource);
  const localizationDiagnostics = (input.requiredLocalizationKeys ?? []).flatMap((key) => {
    if (typeof key !== 'string' || !key) return [];
    return lookupLocalization(localizationValue, key) === undefined
      ? [{ key, source: 'lang/en.json' as const, message: 'Localization key is missing.' }]
      : [];
  });
  return {
    system: { id: 'dnd5e', version: systemValue.version, packs },
    localization: localizationValue,
    config,
    license: { text: input.licenseText, ...(input.licenseSha256 === undefined ? {} : { sha256: input.licenseSha256 }) },
    provenance: { commit: input.sourceCommit.toLowerCase(), systemVersion: systemValue.version },
    localizationDiagnostics,
  };
}

/** Extract only the four approved DND5E literal assignments. No source is evaluated. */
export function parseConfigLiterals(source: string): OfficialConfigLiterals {
  if (typeof source !== 'string') throw new Error('config.mjs offset 0: expected source text.');
  const tokens = tokenize(source);
  const found = new Map<LiteralKey, unknown>();
  for (let i = 0; i < tokens.length - 3; i += 1) {
    if (tokens[i]?.value !== 'DND5E' || tokens[i + 1]?.value !== '.' || !isLiteralKey(tokens[i + 2]?.value)) continue;
    const key = tokens[i + 2]!.value as LiteralKey;
    const assignment = tokens[i + 3];
    if (assignment?.value !== '=') {
      if (assignment?.value === '.' || assignment?.value === '[') configError(assignment.offset, `mutation of DND5E.${key} is unsupported`);
      continue;
    }
    if (found.has(key)) configError(tokens[i]!.offset, `duplicate DND5E.${key} assignment`);
    const parsed = parseLiteral(tokens, i + 4);
    const after = tokens[parsed.next];
    if (after !== undefined && after.value !== ';' && !(after.value === 'DND5E' && after.offset > tokens[parsed.next - 1]!.offset)) configError(after.offset, `unsupported expression after DND5E.${key} literal`);
    found.set(key, parsed.value);
  }
  for (const key of literalKeys) if (!found.has(key)) configError(source.length, `missing DND5E.${key} literal assignment`);
  const skills = found.get('skills');
  const languages = found.get('languages');
  const currencies = found.get('currencies');
  const defaultCurrency = found.get('defaultCurrency');
  if (!isRecord(skills)) configError(0, 'DND5E.skills must be an object literal');
  if (!isRecord(languages)) configError(0, 'DND5E.languages must be an object literal');
  if (!isRecord(currencies)) configError(0, 'DND5E.currencies must be an object literal');
  if (typeof defaultCurrency !== 'string' || !defaultCurrency) configError(0, 'DND5E.defaultCurrency must be a non-empty string literal');
  return { skills, languages, currencies, defaultCurrency };
}

function parseJson(text: string, path: string): unknown {
  try { return JSON.parse(text) as unknown; }
  catch (error) { throw new Error(`${path}: malformed JSON (${error instanceof Error ? error.message : 'parse error'}).`); }
}

function isSafePackPath(path: string): boolean {
  return path.startsWith('packs/') && !path.startsWith('/') && !path.includes('\\') && path.split('/').every((part) => Boolean(part) && part !== '.' && part !== '..');
}

function isLocalization(value: Record<string, unknown>): boolean {
  return Object.values(value).every((entry) => typeof entry === 'string' || isRecord(entry) && isLocalization(entry));
}

function lookupLocalization(root: Record<string, unknown>, key: string): unknown {
  let current: unknown = root;
  for (const part of key.split('.')) {
    if (!isRecord(current) || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

function isLiteralKey(value: string | undefined): value is LiteralKey {
  return value !== undefined && literalKeys.includes(value as LiteralKey);
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i]!;
    if (/\s/.test(char)) { i += 1; continue; }
    if (char === '/' && source[i + 1] === '/') { i += 2; while (i < source.length && source[i] !== '\n') i += 1; continue; }
    if (char === '/' && source[i + 1] === '*') {
      const start = i; i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      if (i >= source.length) configError(start, 'unterminated block comment');
      i += 2; continue;
    }
    if (char === '"' || char === "'") {
      const start = i; const quote = char; i += 1; let value = '';
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\n' || source[i] === '\r') configError(start, 'newline in string literal');
        if (source[i] === '\\') {
          i += 1; if (i >= source.length) configError(start, 'unterminated string literal');
          const escaped = source[i]!;
          const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0', '\\': '\\', "'": "'", '"': '"', '/': '/' };
          if (escaped === 'u' && /^[0-9a-fA-F]{4}$/.test(source.slice(i + 1, i + 5))) {
            value += String.fromCharCode(Number.parseInt(source.slice(i + 1, i + 5), 16)); i += 5;
          } else if (escaped === 'x' && /^[0-9a-fA-F]{2}$/.test(source.slice(i + 1, i + 3))) {
            value += String.fromCharCode(Number.parseInt(source.slice(i + 1, i + 3), 16)); i += 3;
          } else if (escapes[escaped] !== undefined) { value += escapes[escaped]; i += 1; }
          else configError(i - 1, 'unsupported string escape');
        } else { value += source[i]!; i += 1; }
      }
      if (source[i] !== quote) configError(start, 'unterminated string literal');
      i += 1; tokens.push({ kind: 'string', value, offset: start }); continue;
    }
    if (char === '`') { tokens.push({ kind: 'template', value: '`', offset: i }); i += 1; while (i < source.length && source[i] !== '`') i += source[i] === '\\' ? 2 : 1; if (source[i] !== '`') configError(tokens.at(-1)!.offset, 'unterminated template literal'); i += 1; continue; }
    if (/[A-Za-z_$]/.test(char)) { const start = i++; while (i < source.length && /[\w$]/.test(source[i]!)) i += 1; tokens.push({ kind: 'identifier', value: source.slice(start, i), offset: start }); continue; }
    if (/[0-9]/.test(char) || char === '-' && /[0-9]/.test(source[i + 1] ?? '')) { const start = i++; while (i < source.length && /[0-9.eE+-]/.test(source[i]!)) i += 1; tokens.push({ kind: 'number', value: source.slice(start, i), offset: start }); continue; }
    tokens.push({ kind: 'punctuation', value: char, offset: i }); i += 1;
  }
  return tokens;
}

function parseLiteral(tokens: Token[], start: number): { value: unknown; next: number } {
  const token = tokens[start];
  if (token === undefined) configError(tokens.at(-1)?.offset ?? 0, 'missing literal value');
  if (token.kind === 'identifier' && token.value === 'new') {
    const constructor = tokens[start + 1];
    const openParen = tokens[start + 2];
    if (constructor?.kind !== 'identifier' || constructor.value !== 'Set' || openParen?.value !== '(') {
      configError(token.offset, 'only the literal new Set([...]) form is supported');
    }
    const array = parseLiteral(tokens, start + 3);
    if (!Array.isArray(array.value) || tokens[array.next]?.value !== ')') {
      configError(token.offset, 'new Set requires one literal array argument');
    }
    if (!array.value.every((member): member is string => typeof member === 'string')) {
      configError(token.offset, 'new Set members must be string literals');
    }
    const values = array.value.filter((member, index, all) => all.indexOf(member) === index);
    return { value: { __foundryType: 'Set', values }, next: array.next + 1 };
  }
  if (token.kind === 'string') return { value: token.value, next: start + 1 };
  if (token.kind === 'number') {
    const value = Number(token.value);
    if (!Number.isFinite(value)) configError(token.offset, 'invalid numeric literal');
    return { value, next: start + 1 };
  }
  if (token.kind === 'template') configError(token.offset, 'template literals are unsupported');
  if (token.kind === 'identifier') {
    if (token.value === 'true') return { value: true, next: start + 1 };
    if (token.value === 'false') return { value: false, next: start + 1 };
    if (token.value === 'null') return { value: null, next: start + 1 };
    configError(token.offset, `identifier/reference ${token.value} is unsupported`);
  }
  if (token.value === '{') {
    const output: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    let index = start + 1;
    if (tokens[index]?.value === '}') return { value: output, next: index + 1 };
    while (index < tokens.length) {
      const key = tokens[index]!;
      if (key.value === '[') configError(key.offset, 'computed object keys are unsupported');
      if (key.value === '...') configError(key.offset, 'spread syntax is unsupported');
      if (key.kind !== 'identifier' && key.kind !== 'string' && key.kind !== 'number') configError(key.offset, 'invalid object key');
      if (tokens[index + 1]?.value !== ':') configError(tokens[index + 1]?.offset ?? key.offset, 'expected colon after object key');
      if (Object.prototype.hasOwnProperty.call(output, key.value)) configError(key.offset, 'duplicate object key');
      const child = parseLiteral(tokens, index + 2); output[key.value] = child.value; index = child.next;
      if (tokens[index]?.value === '}') return { value: output, next: index + 1 };
      if (tokens[index]?.value !== ',') configError(tokens[index]?.offset ?? key.offset, 'expected comma or closing brace');
      index += 1;
      if (tokens[index]?.value === '}') return { value: output, next: index + 1 };
    }
    configError(token.offset, 'unbalanced object delimiter');
  }
  if (token.value === '[') {
    const output: unknown[] = []; let index = start + 1;
    if (tokens[index]?.value === ']') return { value: output, next: index + 1 };
    while (index < tokens.length) {
      if (tokens[index]?.value === '...') configError(tokens[index]!.offset, 'spread syntax is unsupported');
      const child = parseLiteral(tokens, index); output.push(child.value); index = child.next;
      if (tokens[index]?.value === ']') return { value: output, next: index + 1 };
      if (tokens[index]?.value !== ',') configError(tokens[index]?.offset ?? token.offset, 'expected comma or closing bracket');
      index += 1;
      if (tokens[index]?.value === ']') return { value: output, next: index + 1 };
    }
    configError(token.offset, 'unbalanced array delimiter');
  }
  if (token.value === '...') configError(token.offset, 'spread syntax is unsupported');
  if (token.value === '(') configError(token.offset, 'calls and parenthesized expressions are unsupported');
  configError(token.offset, 'unsupported literal expression');
}

function configError(offset: number, message: string): never {
  throw new Error(`module/config.mjs offset ${offset}: ${message}.`);
}
