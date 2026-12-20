import { isRecord } from './foundry-utils';

/** Narrow, source-preserving view of the advancement fields consumed by this plugin. */
export interface FoundryAdvancementProvenance {
  sourcePath: string;
  ruleset: '2014' | '2024';
  parentChoice?: { key: string; value: string };
}

export type FoundryAdvancementRead =
  | { supported: true; id: string; type: string; level?: number; classRestriction?: string; configuration: Record<string, unknown>; raw: Record<string, unknown>; provenance: FoundryAdvancementProvenance }
  | { supported: false; diagnostic: string; raw?: Record<string, unknown>; provenance: FoundryAdvancementProvenance };

export interface FoundryChoiceGroup { level: number; count: number; pool: string[]; replacement: boolean; }
export type FoundryChoiceRead = { supported: true; groups: FoundryChoiceGroup[]; mode?: string } | { supported: false; diagnostic: string };
export type FoundryGrantRead = { supported: true; uuids: string[] } | { supported: false; diagnostic: string };

const SUPPORTED_TYPES = new Set(['AbilityScoreImprovement', 'HitPoints', 'ItemChoice', 'ItemGrant', 'ScaleValue', 'Size', 'Subclass', 'Trait']);
const validUuid = (value: unknown): boolean => typeof value === 'string' && value.length > 0 && !/\s/.test(value);

/**
 * Interpret only advancement vocabulary used by the plugin. This is not a Foundry schema replacement.
 * Official reference baseline: foundryvtt/dnd5e 6.0.0, module/data/advancement/*-data.mjs.
 */
export function readFoundryAdvancement(raw: unknown, provenance: FoundryAdvancementProvenance): FoundryAdvancementRead {
  const fail = (reason: string, value?: Record<string, unknown>): FoundryAdvancementRead => ({
    supported: false,
    diagnostic: `${provenance.sourcePath}: advancement ${typeof value?._id === 'string' ? value._id : '(missing id)'} ${reason}`,
    ...(value === undefined ? {} : { raw: value }),
    provenance,
  });
  if (!isRecord(raw)) return fail('is not an object');
  if (typeof raw._id !== 'string' || raw._id.length === 0) return fail('has no valid _id', raw);
  if (typeof raw.type !== 'string') return fail('has no valid type', raw);
  if (!SUPPORTED_TYPES.has(raw.type)) return fail(`has unsupported type ${raw.type}`, raw);
  if (raw.configuration !== undefined && !isRecord(raw.configuration)) return fail('has malformed configuration', raw);
  if (raw.level !== undefined && (typeof raw.level !== 'number' || !Number.isInteger(raw.level) || raw.level < 0)) return fail('has malformed level', raw);
  if (raw.classRestriction !== undefined && typeof raw.classRestriction !== 'string') return fail('has malformed classRestriction', raw);
  const configuration = isRecord(raw.configuration) ? raw.configuration : {};
  if (raw.type === 'ItemChoice') {
    if (configuration.choices !== undefined && !(isRecord(configuration.choices) || (typeof configuration.choices === 'number' && Number.isInteger(configuration.choices) && configuration.choices >= 0))) return fail('has malformed ItemChoice choices', raw);
    if (isRecord(configuration.choices)) for (const [level, choice] of Object.entries(configuration.choices)) {
      if (!/^\d+$/.test(level) || !(choice === null || typeof choice === 'number' || isRecord(choice)) || (typeof choice === 'number' ? !Number.isInteger(choice) || choice < 0 : choice !== null && (choice.count !== null && (typeof choice.count !== 'number' || !Number.isInteger(choice.count) || choice.count < 0) || (choice.replacement !== undefined && typeof choice.replacement !== 'boolean')))) return fail('has malformed ItemChoice choice schedule', raw);
    }
    if (configuration.pool !== undefined && (!Array.isArray(configuration.pool) || configuration.pool.some((item) => !validUuid(typeof item === 'string' ? item : isRecord(item) ? item.uuid : undefined)))) return fail('has malformed ItemChoice pool UUID', raw);
  }
  if (raw.type === 'ItemGrant' && configuration.items !== undefined && (!Array.isArray(configuration.items) || configuration.items.some((item) => !validUuid(typeof item === 'string' ? item : isRecord(item) ? item.uuid : undefined)))) return fail('has malformed ItemGrant UUID', raw);
  if (raw.type === 'ItemGrant' && configuration.uuid !== undefined && !validUuid(configuration.uuid)) return fail('has malformed legacy ItemGrant UUID', raw);
  if (raw.type === 'Trait') {
    if (configuration.grants !== undefined && (!Array.isArray(configuration.grants) || configuration.grants.some((item) => typeof item !== 'string'))) return fail('has malformed Trait grants', raw);
    if (configuration.choices !== undefined && (!Array.isArray(configuration.choices) || configuration.choices.some((choice) => !isRecord(choice) || typeof choice.count !== 'number' || !Number.isInteger(choice.count) || choice.count < 1 || !Array.isArray(choice.pool) || choice.pool.some((item) => typeof item !== 'string')))) return fail('has malformed Trait choices', raw);
    if (configuration.mode !== undefined && typeof configuration.mode !== 'string') return fail('has malformed Trait mode', raw);
  }
  if (raw.type === 'ScaleValue') {
    if (configuration.identifier !== undefined && typeof configuration.identifier !== 'string') return fail('has malformed ScaleValue identifier', raw);
    if (configuration.type !== undefined && typeof configuration.type !== 'string') return fail('has malformed ScaleValue type', raw);
    if (configuration.scale !== undefined && !isRecord(configuration.scale)) return fail('has malformed ScaleValue scale map', raw);
  }
  const normalizedConfiguration = {
    ...configuration,
    ...(configuration.type === 'numeric' ? { type: 'number' } : {}),
    ...(raw.type === 'ItemChoice' && typeof configuration.choices === 'number' ? { choices: { 0: { count: configuration.choices } } } : {}),
    ...(raw.type === 'ItemChoice' && isRecord(configuration.choices) ? { choices: Object.fromEntries(Object.entries(configuration.choices).map(([level, choice]) => [level, choice === null ? { count: 0 } : typeof choice === 'number' ? { count: choice } : isRecord(choice) && choice.count === null ? { ...choice, count: 0 } : choice])) } : {}),
    ...(raw.type === 'ItemGrant' && typeof configuration.uuid === 'string' && configuration.items === undefined ? { items: [{ uuid: configuration.uuid }], uuid: undefined } : {}),
    ...(raw.type === 'ItemChoice' && Array.isArray(configuration.pool) ? { pool: configuration.pool.map((item) => typeof item === 'string' ? { uuid: item } : item) } : {}),
    ...(raw.type === 'ItemGrant' && Array.isArray(configuration.items) ? { items: configuration.items.map((item) => typeof item === 'string' ? { uuid: item } : item) } : {}),
  };
  return {
    supported: true,
    id: raw._id,
    type: raw.type,
    ...(typeof raw.level === 'number' ? { level: raw.level } : {}),
    ...(typeof raw.classRestriction === 'string' ? { classRestriction: raw.classRestriction } : {}),
    configuration: normalizedConfiguration,
    raw,
    provenance,
  };
}

/** Read source-backed ItemChoice schedules and Trait choice groups after decoding. */
export function readFoundryAdvancementChoices(advancement: FoundryAdvancementRead): FoundryChoiceRead {
  if (!advancement.supported) return { supported: false, diagnostic: advancement.diagnostic };
  const config = advancement.configuration;
  const fail = (reason: string): FoundryChoiceRead => ({ supported: false, diagnostic: `${advancement.provenance.sourcePath}: advancement ${advancement.id} (${advancement.type}) ${reason}` });
  if (advancement.type === 'ItemChoice') {
    if (!isRecord(config.choices)) return fail('has no level-keyed choice count');
    if (!Array.isArray(config.pool)) return fail('has no ItemChoice pool');
    if (config.pool.some((entry) => !isRecord(entry) || !validUuid(entry.uuid))) return fail('has unsupported ItemChoice pool');
    const pool = config.pool.map((entry) => (entry as { uuid: string }).uuid);
    const groups: FoundryChoiceGroup[] = [];
    for (const [rawLevel, rawChoice] of Object.entries(config.choices)) {
      const level = Number(rawLevel);
      if (!Number.isInteger(level) || level < 0 || !isRecord(rawChoice) || typeof rawChoice.count !== 'number' || !Number.isInteger(rawChoice.count) || rawChoice.count < 0) return fail(`has unsupported choice schedule at level ${rawLevel}`);
      groups.push({ level, count: rawChoice.count, pool, replacement: rawChoice.replacement === true });
    }
    if (groups.length === 0) return fail('has an empty choice schedule');
    return { supported: true, groups: groups.sort((a, b) => a.level - b.level) };
  }
  if (advancement.type === 'Trait') {
    if (!Array.isArray(config.choices) || config.choices.length === 0) return fail('has no structured Trait choice groups');
    const groups: FoundryChoiceGroup[] = [];
    for (const [index, rawChoice] of config.choices.entries()) {
      if (!isRecord(rawChoice) || typeof rawChoice.count !== 'number' || !Number.isInteger(rawChoice.count) || rawChoice.count < 1 || !Array.isArray(rawChoice.pool) || rawChoice.pool.some((entry) => typeof entry !== 'string')) return fail(`has unsupported Trait choice group ${index}`);
      groups.push({ level: advancement.level ?? 0, count: rawChoice.count, pool: rawChoice.pool as string[], replacement: false });
    }
    return { supported: true, groups, ...(typeof config.mode === 'string' ? { mode: config.mode } : {}) };
  }
  return fail('does not define supported choices');
}

/** Preserve original UUID strings from an ItemGrant's decoded source entries. */
export function readFoundryItemGrant(advancement: FoundryAdvancementRead): FoundryGrantRead {
  if (!advancement.supported) return { supported: false, diagnostic: advancement.diagnostic };
  const fail = (reason: string): FoundryGrantRead => ({ supported: false, diagnostic: `${advancement.provenance.sourcePath}: advancement ${advancement.id} (ItemGrant) ${reason}` });
  if (advancement.type !== 'ItemGrant') return fail('is not an ItemGrant');
  const items = advancement.configuration.items;
  if (!Array.isArray(items)) return fail('has no items array');
  if (items.some((entry) => !isRecord(entry) || !validUuid(entry.uuid))) return fail('has unsupported items');
  return { supported: true, uuids: items.map((entry) => (entry as { uuid: string }).uuid) };
}
