import type { SourceSnapshot } from './source-tree';
import { isRecord } from './foundry-utils';
import type { OfficialMetadata } from './source-metadata';

export interface OfficialSkill { readonly id: string; readonly label?: string; readonly ability: string }
export interface OfficialLanguage { readonly id: string; readonly label?: string; readonly category: string; readonly categoryLabel?: string; readonly path: readonly string[]; readonly pathLabels: readonly (string | undefined)[]; readonly selectable: boolean }
export interface OfficialCurrency { readonly label?: string; readonly copperValue: number }
export interface OfficialPack { readonly name: string; readonly path: string; readonly type: string; readonly label?: string }
export interface OfficialConfigurationContext {
  readonly snapshot: Readonly<SourceSnapshot>;
  readonly skills: readonly OfficialSkill[];
  readonly languages: readonly OfficialLanguage[];
  readonly currencies: Readonly<Record<string, OfficialCurrency>>;
  readonly defaultCurrency: string;
  readonly packs: readonly OfficialPack[];
  readonly diagnostics: readonly { readonly key: string; readonly message: string }[];
  label(key: string): string | undefined;
}

const abilities = new Set(['str', 'dex', 'con', 'int', 'wis', 'cha']);

/** Normalize official metadata once and bind all results to the exact source snapshot. */
export function createOfficialConfigurationContext(metadata: OfficialMetadata, snapshot: SourceSnapshot): OfficialConfigurationContext {
  if (!isRecord(metadata) || !isRecord(metadata.provenance) || !isRecord(metadata.system) || !isRecord(metadata.config) || !isRecord(metadata.localization)) throw new Error('Official configuration metadata is malformed.');
  if (metadata.provenance.commit !== snapshot.commit || metadata.provenance.systemVersion !== snapshot.systemVersion || metadata.system.version !== snapshot.systemVersion) throw new Error('Official configuration provenance does not match the source snapshot.');
  const diagnostics: Array<{ key: string; message: string }> = [];
  const localization = freezeLocalization(metadata.localization);
  const label = (key: string): string | undefined => {
    const flat = localization[key];
    if (typeof flat === 'string' && flat.length > 0) return flat;
    const parts = key.split('.');
    for (let prefixLength = parts.length - 1; prefixLength > 0; prefixLength--) {
      const prefix = parts.slice(0, prefixLength).join('.');
      if (!Object.prototype.hasOwnProperty.call(localization, prefix)) continue;
      let value: unknown = localization[prefix];
      for (const part of parts.slice(prefixLength)) {
        if (!isRecord(value) || !Object.prototype.hasOwnProperty.call(value, part)) { value = undefined; break; }
        value = value[part];
      }
      if (typeof value === 'string' && value.length > 0) return value;
    }
    let value: unknown = localization;
    for (const part of parts) {
      if (!isRecord(value) || !Object.prototype.hasOwnProperty.call(value, part)) return undefined;
      value = value[part];
    }
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  };
  const resolveLabel = (key: unknown, source: string): string | undefined => {
    if (typeof key !== 'string' || key.length === 0) {
      diagnostics.push({ key: source, message: 'Official label key is missing.' });
      return undefined;
    }
    const resolved = label(key);
    if (resolved === undefined) diagnostics.push({ key, message: `Official localization label is unresolved for ${source}.` });
    return resolved;
  };

  const skills: OfficialSkill[] = [];
  for (const [id, raw] of Object.entries(metadata.config.skills)) {
    if (!/^[a-z][a-z0-9_-]*$/i.test(id) || !isRecord(raw) || typeof raw.ability !== 'string' || !abilities.has(raw.ability)) {
      diagnostics.push({ key: `skills.${id}`, message: 'Official skill declaration is malformed or has an unsupported ability.' });
      continue;
    }
    const resolved = typeof raw.label === 'string' ? label(raw.label) : undefined;
    if (resolved === undefined) diagnostics.push({ key: typeof raw.label === 'string' ? raw.label : `skills.${id}`, message: `Official localization label is unresolved for skill ${id}.` });
    skills.push(Object.freeze({ id, ...(resolved === undefined ? {} : { label: resolved }), ability: raw.ability }));
  }
  const languages: OfficialLanguage[] = [];
  const visitLanguage = (value: unknown, category: string, categoryLabel: string | undefined, path: string[], pathLabels: Array<string | undefined>): void => {
    if (typeof value === 'string') {
      const resolved = resolveLabel(value, `languages.${path.join('.')}`);
      languages.push(Object.freeze({ id: path[path.length - 1]!, ...(resolved === undefined ? {} : { label: resolved }), category, ...(categoryLabel === undefined ? {} : { categoryLabel }), path: Object.freeze([...path]), pathLabels: Object.freeze([...pathLabels, resolved]), selectable: true }));
      return;
    }
    if (!isRecord(value)) {
      diagnostics.push({ key: `languages.${path.join('.')}`, message: 'Official language declaration is malformed.' });
      return;
    }
    const nodeLabel = typeof value.label === 'string' ? label(value.label) : undefined;
    if (isRecord(value.children)) {
      for (const [id, child] of Object.entries(value.children)) visitLanguage(child, category, categoryLabel, [...path, id], [...pathLabels, nodeLabel]);
    }
  };
  for (const [category, raw] of Object.entries(metadata.config.languages)) {
    if (!isRecord(raw)) {
      diagnostics.push({ key: `languages.${category}`, message: 'Official language category is malformed.' });
      continue;
    }
    const categoryLabel = resolveLabel(raw.label, `languages.${category}`);
    const children = raw.children;
    if (!isRecord(children)) {
      diagnostics.push({ key: `languages.${category}`, message: 'Official language category has no child declarations.' });
      continue;
    }
    for (const [id, child] of Object.entries(children)) visitLanguage(child, category, categoryLabel, [category, id], [categoryLabel]);
  }

  const currencies: Record<string, OfficialCurrency> = Object.create(null) as Record<string, OfficialCurrency>;
  for (const [id, raw] of Object.entries(metadata.config.currencies)) {
    if (!isRecord(raw) || typeof raw.conversion !== 'number' || !Number.isFinite(raw.conversion) || raw.conversion <= 0) throw new Error(`Official currency ${id} has an invalid conversion rate.`);
    const copperValue = 100 / raw.conversion;
    if (!Number.isSafeInteger(copperValue)) throw new Error(`Official currency ${id} cannot be represented in the character sheet copper unit.`);
    const currencyLabel = typeof raw.label === 'string' ? label(raw.label) : undefined;
    if (currencyLabel === undefined) diagnostics.push({ key: typeof raw.label === 'string' ? raw.label : `currencies.${id}`, message: `Official localization label is unresolved for currency ${id}.` });
    currencies[id] = Object.freeze({ ...(currencyLabel === undefined ? {} : { label: currencyLabel }), copperValue });
  }
  if (typeof metadata.config.defaultCurrency !== 'string' || currencies[metadata.config.defaultCurrency] === undefined) throw new Error('Official default currency does not identify a declared currency.');

  const packs: OfficialPack[] = metadata.system.packs.map((pack) => {
    if (!isRecord(pack) || typeof pack.name !== 'string' || !pack.name || typeof pack.type !== 'string' || !pack.type || typeof pack.path !== 'string' || !isSafePackPath(pack.path)) throw new Error('Official pack declaration is malformed or has an unsafe path.');
    return Object.freeze({ name: pack.name, path: pack.path, type: pack.type, ...(typeof pack.label === 'string' ? { label: pack.label } : {}) });
  });
  const snapshotCopy = Object.freeze({ ...snapshot });
  Object.freeze(currencies);
  return Object.freeze({ snapshot: snapshotCopy, skills: Object.freeze(skills), languages: Object.freeze(languages), currencies, defaultCurrency: metadata.config.defaultCurrency, packs: Object.freeze(packs), diagnostics: Object.freeze(diagnostics.map((entry) => Object.freeze(entry))), label });
}

function freezeLocalization(value: Record<string, unknown>): Readonly<Record<string, unknown>> {
  const copy: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, entry] of Object.entries(value)) copy[key] = isRecord(entry) ? freezeLocalization(entry) : entry;
  return Object.freeze(copy);
}

function isSafePackPath(path: string): boolean {
  return path.startsWith('packs/') && !path.startsWith('/') && !path.includes('\\') && !path.includes('\0') && path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}
