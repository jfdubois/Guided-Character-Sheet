import { parse } from 'yaml';
import type { CharacterRuleset } from './character-model';
import { readFoundryActivities, readFoundryUsesDiagnostic, type FoundryActivitySummary, type FoundryDamagePartSummary, type FoundryUsesSummary } from './foundry-activity-summary';
import { normalizeFoundryDescription } from './foundry-description';
import type { OfficialConfigurationContext } from './official-configuration';

export interface FoundrySourceCatalogAdapter {
  exists(path: string): Promise<boolean>;
  list(path: string): Promise<string[]>;
  read(path: string): Promise<string>;
}

export interface FoundrySourceReference {
  sourcePath: string;
  pack: string;
  type: string;
  id: string;
  identifier?: string;
  name: string;
}

export interface FoundrySourceRecord extends FoundrySourceReference {
  raw: Record<string, unknown>;
}

export interface FoundryItemSummary extends FoundrySourceReference {
  ruleset: CharacterRuleset;
  itemType: string;
  category?: string;
  subcategory?: string;
  rarity?: string;
  magic: boolean;
  equippable: boolean;
  attunement?: 'optional' | 'required';
  armor?: { value: number; dex?: number };
  strength?: number;
  properties: string[];
  weight?: { value: number; units?: string };
  price?: { value: number; denomination: string };
  description?: string;
  damage?: FoundryDamagePartSummary;
  versatileDamage?: FoundryDamagePartSummary;
  range?: { value?: string | number; long?: string | number; reach?: number; units?: string };
  mastery?: string;
  magicalBonus?: number;
  activities?: FoundryActivitySummary[];
  activityDiagnostics?: string[];
  uses?: FoundryUsesSummary;
}

export interface FoundrySpellSummary extends FoundrySourceReference {
  ruleset: CharacterRuleset;
  level: number;
  school?: string;
  spellLists: string[];
  ritual: boolean;
  description?: string;
  activation?: { type: string; value?: number };
  duration?: { value?: string | number; units?: string; special?: string; concentration?: boolean };
  range?: { value?: string | number; units?: string; special?: string };
  properties?: string[];
  materials?: string;
  preparation?: string;
  activities?: FoundryActivitySummary[];
  activityDiagnostics?: string[];
  uses?: FoundryUsesSummary;
}

export interface FoundryLanguageOption {
  value: string;
  label: string;
}

export interface ItemSearchFilters {
  ruleset?: CharacterRuleset;
  itemType?: string;
  rarity?: string;
  magic?: boolean;
}

export interface SpellSearchFilters {
  ruleset: CharacterRuleset;
  level?: number;
  maxLevel?: number;
  spellLists?: string[];
  query?: string;
}

export interface ResolvedFoundryDependency {
  uuid: string;
  source: FoundrySourceReference | null;
  description?: string;
  reason?: string;
}

type SourceFamily = 'species' | 'class' | 'background';

// Foundry's pack declarations identify the pack; these subfolders are the
// narrow compatibility map for the 2014/2024 content layouts inside each pack.
const SOURCE_FAMILY_LAYOUTS: Record<SourceFamily, { pack: (ruleset: CharacterRuleset) => string; directory: (ruleset: CharacterRuleset) => string; type: string }> = {
  species: { pack: (ruleset) => ruleset === '2014' ? 'races' : 'origins24', directory: (ruleset) => ruleset === '2014' ? '' : 'species/', type: 'race' },
  class: { pack: (ruleset) => ruleset === '2014' ? 'classes' : 'classes24', directory: () => '', type: 'class' },
  background: { pack: (ruleset) => ruleset === '2014' ? 'backgrounds' : 'origins24', directory: (ruleset) => ruleset === '2014' ? '' : 'backgrounds/', type: 'background' },
};

const SPELL_LIST_REGISTRY_PATHS: Record<CharacterRuleset, string> = {
  '2014': 'packs/_source/rules/chapter-10-spellcasting.yml',
  '2024': 'packs/_source/content24/chapter-7/spells.yml',
};

export interface FoundrySourceCatalog {
  list(family: SourceFamily, ruleset: CharacterRuleset): Promise<FoundrySourceRecord[]>;
  listPack(pack: string, directory?: string): Promise<FoundrySourceRecord[]>;
  get(family: SourceFamily, ruleset: CharacterRuleset, sourcePath: string): Promise<FoundrySourceRecord | null>;
  getByUuid(uuid: string): Promise<FoundrySourceReference | null>;
  getRaw(sourcePath: string): Record<string, unknown> | undefined;
  getRawRecord(sourcePath: string): Promise<Record<string, unknown> | undefined>;
  indexPack(pack: string): Promise<void>;
  resolveDependencies(value: unknown, ruleset?: CharacterRuleset, scopedPack?: { pack: string; directory: string }): Promise<ResolvedFoundryDependency[]>;
  getItemSummary(ruleset: CharacterRuleset, sourcePath: string): Promise<FoundryItemSummary | null>;
  searchItems(query: string, filters?: ItemSearchFilters): Promise<FoundryItemSummary[]>;
  listSpells(ruleset: CharacterRuleset): Promise<FoundrySpellSummary[]>;
  searchSpells(filters: SpellSearchFilters): Promise<FoundrySpellSummary[]>;
  resolveSelector(selector: string, ruleset: CharacterRuleset): Promise<FoundryItemSummary[]>;
}

export function languageSelectorOptions(selector: string): FoundryLanguageOption[];
export function languageSelectorOptions(selector: string, configuration: OfficialConfigurationContext): FoundryLanguageOption[];
export function languageSelectorOptions(selector: string, configuration?: OfficialConfigurationContext): FoundryLanguageOption[] {
  if (configuration === undefined) return [];
  const parts = selector.toLocaleLowerCase().split(':');
  if (parts[0] !== 'languages') return [];
  const languages = configuration.languages.filter((language) => language.selectable && language.label !== undefined);
  const candidates = parts.length === 2 && parts[1] === '*' ? languages
    : parts.length === 3 && parts[2] === '*' ? languages.filter((language) => language.category.toLocaleLowerCase() === parts[1])
      : parts.length >= 3 ? languages.filter((language) => `${language.category}:${language.path.slice(1).join(':')}`.toLocaleLowerCase() === parts.slice(1).join(':'))
        : parts.length === 2 ? languages.filter((language) => language.path.at(-1)?.toLocaleLowerCase() === parts[1]) : [];
  return candidates.map((language) => ({ value: `languages:${language.category}:${language.path.slice(1).join(':')}`, label: localizedLanguageLabel(language) }));
}

export function canonicalizeLanguageSelector(selector: string): string | null;
export function canonicalizeLanguageSelector(selector: string, configuration: OfficialConfigurationContext): string | null;
export function canonicalizeLanguageSelector(selector: string, configuration?: OfficialConfigurationContext): string | null {
  if (configuration === undefined) return null;
  const parts = selector.toLowerCase().split(':');
  if (parts[0] !== 'languages' || parts.some((part) => part.length === 0 || part === '*')) return null;
  const candidates = configuration.languages.filter((candidate) => candidate.selectable && candidate.label !== undefined);
  const categories = new Set(candidates.map((candidate) => candidate.category.toLocaleLowerCase()));
  const found = parts.length === 2
    ? candidates.filter((candidate) => candidate.path.at(-1)?.toLocaleLowerCase() === parts[1])
    : categories.has(parts[1]!)
      ? candidates.filter((candidate) => candidate.category.toLocaleLowerCase() === parts[1] && candidate.path.slice(1).join(':').toLocaleLowerCase() === parts.slice(2).join(':'))
      : candidates.filter((candidate) => candidate.path.slice(1).join(':').toLocaleLowerCase() === parts.slice(1).join(':'));
  if (found.length !== 1) return null;
  const language = found[0]!;
  return `languages:${language.category}:${language.path.slice(1).join(':')}`;
}

export function languageSelectorKey(selector: string): string;
export function languageSelectorKey(selector: string, configuration: OfficialConfigurationContext): string;
export function languageSelectorKey(selector: string, configuration?: OfficialConfigurationContext): string {
  if (configuration === undefined) return selector.toLowerCase().split(':').slice(selector.startsWith('languages:') ? (selector.split(':')[1] === 'standard' || selector.split(':')[1] === 'exotic' ? 2 : 1) : 0).join(':');
  const value = (canonicalizeLanguageSelector(selector, configuration) ?? selector).toLowerCase().split(':');
  if (value[0] !== 'languages') return value.join(':');
  if (value[1] === 'standard' || value[1] === 'exotic') return value.slice(2).join(':');
  return value.slice(1).join(':');
}

export function languageSelectorLabel(selector: string): string | undefined;
export function languageSelectorLabel(selector: string, configuration: OfficialConfigurationContext): string | undefined;
export function languageSelectorLabel(selector: string, configuration?: OfficialConfigurationContext): string | undefined {
  if (configuration === undefined) return undefined;
  const canonical = canonicalizeLanguageSelector(selector, configuration);
  if (canonical === null) return undefined;
  const [, category, ...identifier] = canonical.split(':');
  const language = configuration.languages.find((entry) => entry.category === category && entry.path.slice(1).join(':') === identifier.join(':'));
  return language === undefined ? undefined : localizedLanguageLabel(language);
}

function localizedLanguageLabel(language: OfficialConfigurationContext['languages'][number]): string {
  const parentLabel = language.path.length > 2 ? language.pathLabels.at(-2) : undefined;
  return parentLabel === undefined ? language.label! : `${parentLabel} (${language.label})`;
}

function languageSummary(option: FoundryLanguageOption, ruleset: CharacterRuleset): FoundryItemSummary {
  const identifier = option.value.split(':').at(-1) ?? option.value;
  const category = option.value.split(':')[1];
  return { sourcePath: 'module/config.mjs', pack: 'dnd5e', type: 'language', id: option.value, identifier, name: option.label, ruleset, itemType: 'language', category, magic: false, equippable: false, properties: [] };
}

export function createFoundrySourceCatalog(adapter: FoundrySourceCatalogAdapter, sourceRoot: string, configuration?: OfficialConfigurationContext): FoundrySourceCatalog {
  const root = sourceRoot.replace(/\/$/, '');
  const recordsByPath = new Map<string, FoundrySourceRecord>();
  const recordsByUuid = new Map<string, FoundrySourceReference>();
  const listed = new Map<string, FoundrySourceRecord[]>();
  const indexedPacks = new Set<string>();
  const itemSummaries = new Map<string, FoundryItemSummary>();
  const indexedItemScopes = new Set<string>();
  const itemIndexPromises = new Map<string, Promise<void>>();
  const spellSummaries = new Map<string, FoundrySpellSummary>();
  const indexedSpellPacks = new Set<string>();
  const spellIndexPromises = new Map<string, Promise<void>>();
  const spellListMembership = new Map<string, Set<string>>();
  const indexedSpellListRegistries = new Set<CharacterRuleset>();
  const spellListRegistryPromises = new Map<CharacterRuleset, Promise<void>>();

  async function readRecord(path: string, expectedType?: string, ruleset?: CharacterRuleset): Promise<FoundrySourceRecord> {
    const sourcePath = relativePath(root, path);
    if (sourcePath === undefined) throw new Error(`Invalid source path: ${path}`);
    let value: unknown;
    try { value = parse(await adapter.read(path)); } catch (error) { throw new Error(`Invalid source record ${sourcePath}: ${error instanceof Error ? error.message : String(error)}`); }
    if (!isRecord(value) || typeof value.type !== 'string' || typeof value.name !== 'string' || value.name.trim().length === 0 || typeof value._id !== 'string' || value._id.trim().length === 0 || !isRecord(value.system)) throw new Error(`Invalid source record ${sourcePath}`);
    if (expectedType !== undefined && value.type !== expectedType) throw new Error(`Invalid source record ${sourcePath}`);
    const system = value.system;
    if (ruleset !== undefined && isRecord(system.source) && system.source.rules !== undefined && String(system.source.rules) !== ruleset) throw new Error(`Source record does not match ruleset ${sourcePath}`);
    const pack = sourcePath.startsWith('packs/_source/') ? sourcePath.slice('packs/_source/'.length).split('/')[0] : '';
    const reference: FoundrySourceReference = {
      sourcePath,
      pack: `dnd5e.${pack}`,
      type: value.type,
      id: value._id,
      ...(isRecord(system) && typeof system.identifier === 'string' ? { identifier: system.identifier } : {}),
      name: value.name,
    };
    const record: FoundrySourceRecord = { ...reference, raw: value };
    recordsByPath.set(sourcePath, record);
    recordsByUuid.set(`Compendium.${reference.pack}.Item.${reference.id}`, reference);
    recordsByUuid.set(`Compendium.${reference.pack}.${reference.id}`, reference);
    return record;
  }

  async function list(family: SourceFamily, ruleset: CharacterRuleset): Promise<FoundrySourceRecord[]> {
    if (ruleset !== '2014' && ruleset !== '2024') throw new Error('Invalid character ruleset');
    const key = `${family}:${ruleset}`;
    const cached = listed.get(key);
    if (cached) return cached;
    if (!(await adapter.exists(root))) throw new Error('Source files are not available. Download the Foundry sources first.');
    const definition = familyDefinition(family, ruleset, configuration);
    const paths = (await adapter.list(root)).filter((path) => isFamilyPath(root, path, family, ruleset, configuration)).sort();
    const result: FoundrySourceRecord[] = [];
    for (const path of paths) {
      try { result.push(await readRecord(path, definition.type, ruleset)); } catch (error) {
        if (error instanceof Error && error.message === `Source record does not match ruleset ${relativePath(root, path)}`) continue;
        if (family === 'class' && error instanceof Error && error.message === `Invalid source record ${relativePath(root, path)}`) continue;
        throw error;
      }
    }
    const sorted = result.sort((left, right) => left.name.localeCompare(right.name));
    listed.set(key, sorted);
    return sorted;
  }

  async function indexPack(pack: string, directory?: string): Promise<void> {
    const indexKey = directory === undefined ? pack : `${pack}/${directory}`;
    if (indexedPacks.has(pack) || indexedPacks.has(indexKey)) return;
    const packRoot = `${root}/packs/_source/${pack}`;
    if (!(await adapter.exists(root))) throw new Error('Source files are not available. Download the Foundry sources first.');
    if (!(await adapter.exists(packRoot))) { indexedPacks.add(indexKey); return; }
    if (directory !== undefined && (directory.startsWith('/') || directory.split('/').some((part) => part.length === 0 || part === '.' || part === '..' || part.includes('\\')))) throw new Error(`Invalid source pack directory: ${directory}`);
    const scanRoot = directory === undefined ? packRoot : `${packRoot}/${directory}`;
    if (!(await adapter.exists(scanRoot))) { indexedPacks.add(indexKey); return; }
    const paths = (await adapter.list(scanRoot)).filter((candidate) => {
      const relative = relativePath(root, candidate);
      return relative !== undefined && relative.startsWith('packs/_source/') && relative.endsWith('.yml') && !relative.split('/').includes('_folder.yml');
    }).sort();
    await Promise.all(paths.map(async (path) => { try { await readRecord(path); } catch { /* malformed dependency records remain unresolved */ } }));
    indexedPacks.add(indexKey);
  }

  return {
    list,
    async listPack(pack, directory) {
      await indexPack(pack, directory);
      const prefix = directory === undefined ? undefined : `packs/_source/${pack}/${directory}/`;
      return [...recordsByPath.values()].filter((record) => record.pack === `dnd5e.${pack}` && (prefix === undefined || record.sourcePath.startsWith(prefix)));
    },
    async get(family, ruleset, sourcePath) {
      const record = recordsByPath.get(sourcePath);
      if (record) return record.type === familyDefinition(family, ruleset, configuration).type && isRulesetRecord(record.raw, ruleset) ? record : null;
      await list(family, ruleset);
      return recordsByPath.get(sourcePath) ?? null;
    },
    async getByUuid(uuid) {
      const parsed = parseUuid(uuid);
      if (!parsed) return null;
      await indexPack(parsed.pack);
      return recordsByUuid.get(`Compendium.dnd5e.${parsed.pack}.Item.${parsed.id}`) ?? recordsByUuid.get(`Compendium.dnd5e.${parsed.pack}.${parsed.id}`) ?? null;
    },
    getRaw(sourcePath) { return recordsByPath.get(sourcePath)?.raw; },
    async getRawRecord(sourcePath) {
      const cached = recordsByPath.get(sourcePath);
      if (cached) return cached.raw;
      if (!sourcePath.startsWith('packs/_source/') || !sourcePath.endsWith('.yml') || sourcePath.split('/').includes('..')) return undefined;
      const fullPath = `${root}/${sourcePath}`;
      if (!(await adapter.exists(fullPath))) return undefined;
      let raw: unknown;
      try { raw = parse(await adapter.read(fullPath)); } catch (error) { throw new Error(`Invalid source record ${sourcePath}: ${error instanceof Error ? error.message : String(error)}`); }
      if (!isRecord(raw)) throw new Error(`Invalid source record ${sourcePath}`);
      return raw;
    },
    indexPack,
    async resolveDependencies(value, ruleset, scopedPack) {
      const uuids = collectUuids(value);
      const result: ResolvedFoundryDependency[] = [];
      for (const uuid of uuids) {
        const parsed = parseUuid(uuid);
        if (uuid === 'tool:*' && ruleset !== undefined) {
          await indexItemPack(ruleset === '2014' ? 'items' : 'equipment24', ruleset, ['tools', 'tool']);
          const tools = [...itemSummaries.values()].filter((item) => item.ruleset === ruleset && item.itemType === 'tool' && !item.magic);
          for (const item of tools) result.push({ uuid, source: item, ...(item.description === undefined ? {} : { description: item.description }) });
          continue;
        }
        if (parsed) await indexPack(parsed.pack, scopedPack?.pack === parsed.pack ? scopedPack.directory : undefined);
        let source = parsed ? recordsByUuid.get(`Compendium.dnd5e.${parsed.pack}.Item.${parsed.id}`) ?? recordsByUuid.get(`Compendium.dnd5e.${parsed.pack}.${parsed.id}`) ?? null : null;
        if (parsed && source === null && scopedPack?.pack === parsed.pack) {
          await indexPack(parsed.pack);
          source = recordsByUuid.get(`Compendium.dnd5e.${parsed.pack}.Item.${parsed.id}`) ?? recordsByUuid.get(`Compendium.dnd5e.${parsed.pack}.${parsed.id}`) ?? null;
        }
        const raw = source === null ? undefined : recordsByPath.get(source.sourcePath)?.raw;
        const system = raw && isRecord(raw.system) ? raw.system : undefined;
        const description = system && isRecord(system.description) && typeof system.description.value === 'string' ? toPlainText(system.description.value) : undefined;
        result.push({ uuid, source, ...(description === undefined ? {} : { description }), ...(source ? {} : { reason: parsed ? 'unresolved source UUID' : isSelector(uuid) ? 'unresolved selector' : 'malformed source UUID' }) });
      }
      return result;
    },
    async getItemSummary(ruleset, sourcePath) {
      const pack = sourcePath.startsWith('packs/_source/items/') ? 'items'
        : sourcePath.startsWith('packs/_source/equipment24/') ? 'equipment24'
          : undefined;
      if (pack === undefined || ruleset === '2014' && pack !== 'items' || !sourcePath.endsWith('.yml') || sourcePath.split('/').includes('..') || sourcePath.split('/').includes('_folder.yml')) return null;
      const key = `${ruleset}:${sourcePath}`;
      const cached = itemSummaries.get(key);
      if (cached !== undefined) return cached;
      const fullPath = `${root}/${sourcePath}`;
      if (!(await adapter.exists(fullPath))) return null;
      const record = await readRecord(fullPath);
      const system = isRecord(record.raw.system) ? record.raw.system : {};
      const sourceRules = isRecord(system.source) && (String(system.source.rules) === '2014' || String(system.source.rules) === '2024') ? String(system.source.rules) as CharacterRuleset : undefined;
      const itemRuleset = sourceRules ?? (pack === 'equipment24' ? '2024' : '2014');
      if (itemRuleset !== ruleset && !(ruleset === '2024' && itemRuleset === '2014' && pack === 'items')) return null;
      const summary = toItemSummary(record, itemRuleset);
      itemSummaries.set(key, summary);
      return summary;
    },
    async searchItems(query, filters = {}) {
      const packs = filters.ruleset === '2014' ? ['items'] : ['items', 'equipment24'];
      for (const pack of packs) await indexItemPack(pack, filters.ruleset === '2024' && pack === 'items' ? undefined : filters.ruleset);
      const normalizedQuery = query.trim().toLocaleLowerCase();
      const items = [...new Map([...itemSummaries.values()].map((item) => [item.sourcePath, item])).values()];
      const currentEquipment = new Set(items.filter((item) => item.ruleset === '2024' && item.pack === 'dnd5e.equipment24').map(itemSearchIdentity));
      return items
        .filter((item) => filters.ruleset === undefined || item.ruleset === filters.ruleset || filters.ruleset === '2024' && item.ruleset === '2014' && item.pack === 'dnd5e.items')
        // Keep legacy-only items available without offering superseded equipment twice.
        .filter((item) => filters.ruleset !== '2024' || item.ruleset !== '2014' || !currentEquipment.has(itemSearchIdentity(item)))
        .filter((item) => filters.itemType === undefined || item.itemType === filters.itemType)
        .filter((item) => filters.rarity === undefined || item.rarity === filters.rarity)
        .filter((item) => filters.magic === undefined || item.magic === filters.magic)
        .map((item) => ({ item, score: fuzzyScore(item, normalizedQuery) }))
        .filter(({ score }) => score >= 0)
        .sort((left, right) => right.score - left.score || left.item.name.localeCompare(right.item.name))
        .map(({ item }) => item);
    },
    async listSpells(ruleset) {
      await indexSpellPack(ruleset);
      return [...spellSummaries.values()]
        .filter((spell) => spell.ruleset === ruleset)
        .sort((left, right) => left.name.localeCompare(right.name));
    },
    async searchSpells(filters) {
      const spells = await this.listSpells(filters.ruleset);
      const normalizedQuery = filters.query?.trim().toLocaleLowerCase() ?? '';
      const allowedLists = new Set((filters.spellLists ?? []).map((list) => normalizeSpellList(list)));
      return spells
        .filter((spell) => filters.level === undefined || spell.level === filters.level)
        .filter((spell) => filters.maxLevel === undefined || spell.level <= filters.maxLevel)
        .filter((spell) => allowedLists.size === 0 || spell.spellLists.some((list) => allowedLists.has(list)))
        .map((spell) => ({ spell, score: fuzzyScore(spell, normalizedQuery) }))
        .filter(({ score }) => score >= 0)
        .sort((left, right) => right.score - left.score || left.spell.name.localeCompare(right.spell.name))
        .map(({ spell }) => spell);
    },
    async resolveSelector(selector, ruleset) {
      const normalized = selector.toLocaleLowerCase().replace(/^tools:/, 'tool:');
      if (normalized.startsWith('languages:')) return (configuration === undefined ? [] : languageSelectorOptions(normalized, configuration)).map((option) => languageSummary(option, ruleset));
      const scope = normalized.startsWith('weapon:') ? ['weapons', 'weapon'] : normalized.startsWith('armor:') ? ['armor'] : normalized.startsWith('tool:') ? ['tools', 'tool'] : normalized.startsWith('focus:') ? ['spellcasting-focus', 'spellcasting-focuses'] : undefined;
      const packs = ruleset === '2014' ? ['items'] : ['equipment24'];
      for (const pack of packs) await indexItemPack(pack, ruleset, scope);
      const items = [...itemSummaries.values()].filter((item) => item.ruleset === ruleset);
      const startingItems = items.filter((item) => !item.magic);
      if (normalized === 'tool:*') return startingItems.filter((item) => item.itemType === 'tool');
      if (normalized.startsWith('tool:')) {
        const category = normalized.split(':')[1];
        return startingItems.filter((item) => item.itemType === 'tool' && (category === '*' || item.category?.includes(category) === true || item.identifier?.toLocaleLowerCase().includes(category) === true));
      }
      if (normalized === 'weapon:*') return startingItems.filter((item) => item.itemType === 'weapon');
      if (normalized.startsWith('weapon:')) {
        const category = normalized.split(':')[1];
        return startingItems.filter((item) => item.itemType === 'weapon' && (category === '*' || item.category?.includes(category) === true));
      }
      if (normalized === 'focus:*' || normalized.startsWith('focus:')) {
        const category = normalized.split(':')[1];
        return startingItems.filter((item) => (item.itemType === 'equipment' || item.itemType === 'loot') && item.category?.includes('focus') === true && (category === '*' || item.category?.includes(category) === true));
      }
      if (normalized.startsWith('armor:')) {
        const category = normalized.split(':')[1];
        const aliases: Record<string, string[]> = { lgt: ['light'], med: ['medium'], hvy: ['heavy'], shl: ['shield'] };
        const categories = aliases[category] ?? [category];
        return startingItems.filter((item) => item.itemType === 'equipment' && item.category !== undefined && (category === '*' || categories.some((value) => item.category?.includes(value) === true)));
      }
      return [];
    },
  };

  async function indexSpellPack(ruleset: CharacterRuleset): Promise<void> {
    const pack = ruleset === '2014' ? 'spells' : 'spells24';
    if (indexedSpellPacks.has(pack)) return;
    const pending = spellIndexPromises.get(pack);
    if (pending) return pending;
    const operation = (async (): Promise<void> => {
      await indexSpellListRegistry(ruleset);
      const packRoot = `${root}/packs/_source/${pack}`;
      if (!(await adapter.exists(root))) throw new Error('Source files are not available. Download the Foundry sources first.');
      if (!(await adapter.exists(packRoot))) {
        indexedSpellPacks.add(pack);
        return;
      }
      const paths = (await adapter.list(packRoot)).filter((candidate) => {
        const relative = relativePath(root, candidate);
        return relative !== undefined && relative.endsWith('.yml') && !relative.split('/').includes('_folder.yml');
      }).sort();
      for (const path of paths) {
        const record = await readRecord(path);
        if (record.type !== 'spell') continue;
        const summary = normalizeSpell(record, ruleset);
        if (summary) {
          const registryLists = spellListMembership.get(`${ruleset}:${record.pack}:${record.id}`) ?? new Set<string>();
          spellSummaries.set(`${ruleset}:${record.sourcePath}`, { ...summary, spellLists: [...new Set([...summary.spellLists, ...registryLists])].sort() });
        }
      }
      indexedSpellPacks.add(pack);
    })();
    spellIndexPromises.set(pack, operation);
    try {
      await operation;
    } finally {
      if (!indexedSpellPacks.has(pack) && spellIndexPromises.get(pack) === operation) spellIndexPromises.delete(pack);
    }
  }

  async function indexSpellListRegistry(ruleset: CharacterRuleset): Promise<void> {
    if (indexedSpellListRegistries.has(ruleset)) return;
    const pending = spellListRegistryPromises.get(ruleset);
    if (pending) return pending;
    const operation = (async (): Promise<void> => {
      const sourcePath = SPELL_LIST_REGISTRY_PATHS[ruleset];
      const path = `${root}/${sourcePath}`;
      if (!(await adapter.exists(path))) {
        indexedSpellListRegistries.add(ruleset);
        return;
      }
      let value: unknown;
      try {
        value = parse(await adapter.read(path));
      } catch (error) {
        throw new Error(`Invalid spell list registry ${sourcePath}: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (!isRecord(value) || !Array.isArray(value.pages)) throw new Error(`Invalid spell list registry ${sourcePath}`);
      for (const page of value.pages) {
        if (!isRecord(page) || page.type !== 'spells' || !isRecord(page.system)) continue;
        const system = page.system;
        if (typeof system.type === 'string' && system.type !== 'class') continue;
        const identifier = typeof system.identifier === 'string' && system.identifier.trim().length > 0
          ? normalizeSpellList(system.identifier)
          : spellListIdentifier(typeof page.name === 'string' ? page.name : '');
        if (identifier === undefined) continue;
        const uuids = Array.isArray(system.spells) ? system.spells.filter((uuid): uuid is string => typeof uuid === 'string') : [];
        for (const uuid of uuids) {
          const parsed = parseUuid(uuid);
          if (!parsed || parsed.pack !== (ruleset === '2014' ? 'spells' : 'spells24')) continue;
          const key = `${ruleset}:dnd5e.${parsed.pack}:${parsed.id}`;
          const lists = spellListMembership.get(key) ?? new Set<string>();
          lists.add(identifier);
          spellListMembership.set(key, lists);
        }
      }
      indexedSpellListRegistries.add(ruleset);
    })();
    spellListRegistryPromises.set(ruleset, operation);
    try {
      await operation;
    } finally {
      if (!indexedSpellListRegistries.has(ruleset) && spellListRegistryPromises.get(ruleset) === operation) spellListRegistryPromises.delete(ruleset);
    }
  }

  async function indexItemPack(pack: string, ruleset?: CharacterRuleset, scopes?: string[]): Promise<void> {
    const scopeKey = scopes?.join('|') ?? '*';
    const cacheKey = `${pack}:${ruleset ?? '*'}:${scopeKey}`;
    if (indexedItemScopes.has(cacheKey)) return;
    const pending = itemIndexPromises.get(cacheKey);
    if (pending) return pending;
    const operation = (async (): Promise<void> => {
    const packRoot = `${root}/packs/_source/${pack}`;
    if (!(await adapter.exists(packRoot))) return;
    const paths = (await adapter.list(packRoot)).filter((candidate) => candidate.endsWith('.yml') && !candidate.split('/').includes('_folder.yml') && (scopes === undefined || scopes.some((scope) => candidate.includes(`/${scope}/`) || candidate.endsWith(`/${scope}.yml`))));
    await Promise.all(paths.map(async (path) => { try {
        const record = await readRecord(path);
        const system = isRecord(record.raw.system) ? record.raw.system : {};
        const sourceRules = isRecord(system.source) && (String(system.source.rules) === '2014' || String(system.source.rules) === '2024') ? String(system.source.rules) as CharacterRuleset : undefined;
        const itemRuleset = sourceRules ?? (pack === 'equipment24' ? '2024' : '2014');
        if (ruleset !== undefined && itemRuleset !== ruleset) return;
        itemSummaries.set(`${itemRuleset}:${record.sourcePath}`, toItemSummary(record, itemRuleset));
      } catch { /* malformed item records remain unavailable */ } }));
    indexedItemScopes.add(cacheKey);
    })();
    itemIndexPromises.set(cacheKey, operation);
    await operation;
  }
}

function itemPathCategory(parts: string[]): string | undefined {
  const marker = parts.findIndex((part) => part === 'tools' || part === 'weapons' || part === 'armor' || part === 'spellcasting-focus' || part === 'spellcasting-focuses');
  if (marker >= 0 && (parts[marker] === 'spellcasting-focus' || parts[marker] === 'spellcasting-focuses')) return 'focus';
  return marker >= 0 && parts[marker + 1] !== undefined && parts[marker + 1] !== '_folder.yml' ? parts[marker + 1] : undefined;
}

function readWeaponDamage(data: unknown): FoundryDamagePartSummary | undefined {
  if (!isRecord(data)) return undefined;
  const custom = isRecord(data.custom) && data.custom.enabled === true ? data.custom : undefined;
  if (typeof data.number !== 'number' && typeof data.denomination !== 'number' && !Array.isArray(data.types) && !custom) return undefined;
  return {
    ...(typeof data.number === 'number' ? { number: data.number } : {}),
    ...(typeof data.denomination === 'number' ? { denomination: data.denomination } : {}),
    ...(typeof data.bonus === 'string' ? { bonus: data.bonus } : {}),
    types: Array.isArray(data.types) ? data.types.filter((value): value is string => typeof value === 'string') : [],
    ...(custom ? { customFormula: typeof custom.formula === 'string' ? custom.formula : '' } : {}),
  };
}

function resolveVersatileDamage(base: FoundryDamagePartSummary, variant: FoundryDamagePartSummary | undefined): FoundryDamagePartSummary {
  // Foundry's attack-data.mjs inherits the base count and type and steps up an unset die size.
  const dieSteps = [4, 6, 8, 10, 12, 20, 100]; // CONFIG.DND5E.dieSteps
  const steppedDie = base.denomination === undefined ? undefined : dieSteps[Math.min(dieSteps.indexOf(base.denomination) + 1, dieSteps.length - 1)];
  return { ...variant, number: variant?.number || base.number, denomination: variant?.denomination || steppedDie, types: base.types };
}

const ROLL_ONLY_WEAPON_DESCRIPTION = /^(?:\[\[\/(?:attack|damage) (?:format=)?extended\]\]\.? ?)+$/i;

function toItemSummary(record: FoundrySourceRecord, ruleset: CharacterRuleset): FoundryItemSummary {
  const system = isRecord(record.raw.system) ? record.raw.system : {};
  const pathCategory = itemPathCategory(record.sourcePath.split('/'));
  const category = pathCategory === 'focus'
    ? pathCategory
    : isRecord(system.type) && typeof system.type.value === 'string'
      ? system.type.value
      : pathCategory;
  const subcategory = isRecord(system.type) && typeof system.type.baseItem === 'string' ? system.type.baseItem : undefined;
  const rarity = typeof system.rarity === 'string' && system.rarity.trim().length > 0 ? system.rarity : undefined;
  const weight = isRecord(system.weight) && typeof system.weight.value === 'number'
    ? { value: system.weight.value, ...(typeof system.weight.units === 'string' ? { units: system.weight.units } : {}) }
    : undefined;
  const price = isRecord(system.price) && typeof system.price.value === 'number' && typeof system.price.denomination === 'string'
    ? { value: system.price.value, denomination: system.price.denomination }
    : undefined;
  const description = isRecord(system.description) && typeof system.description.value === 'string' ? toPlainText(system.description.value) : undefined;
  // Foundry expands these commands into roll cards. Actions already show the weapon's attack and damage facts.
  const rollOnlyDescription = record.type === 'weapon' && description !== undefined && ROLL_ONLY_WEAPON_DESCRIPTION.test(description);
  // These pinned dnd5e item models mix in EquippableItemTemplate. The boolean
  // is source state, not a universal capability flag (e.g. on loot records).
  const equippable = ['weapon', 'equipment', 'tool', 'container', 'consumable'].includes(record.type)
    && typeof system.equipped === 'boolean';
  const attunement = system.attunement === 'required' || system.attunement === 'optional' ? system.attunement : undefined;
  const armor = isRecord(system.armor) && typeof system.armor.value === 'number'
    ? { value: system.armor.value, ...(typeof system.armor.dex === 'number' ? { dex: system.armor.dex } : {}) }
    : undefined;
  const strength = typeof system.strength === 'number' ? system.strength : undefined;
  const properties = Array.isArray(system.properties) ? system.properties.filter((value): value is string => typeof value === 'string') : [];
  const damageData = isRecord(system.damage) ? system.damage : undefined;
  const damage = readWeaponDamage(damageData?.base);
  const versatileDamage = damage !== undefined && properties.includes('ver')
    ? resolveVersatileDamage(damage, readWeaponDamage(damageData?.versatile))
    : undefined;
  const rangeRaw = isRecord(system.range) ? system.range : undefined;
  const range = rangeRaw && (rangeRaw.value !== undefined || rangeRaw.long !== undefined || typeof rangeRaw.reach === 'number' || typeof rangeRaw.units === 'string')
    ? {
      ...(typeof rangeRaw.value === 'string' || typeof rangeRaw.value === 'number' ? { value: rangeRaw.value } : {}),
      ...(typeof rangeRaw.long === 'string' || typeof rangeRaw.long === 'number' ? { long: rangeRaw.long } : {}),
      ...(typeof rangeRaw.reach === 'number' ? { reach: rangeRaw.reach } : {}),
      ...(typeof rangeRaw.units === 'string' ? { units: rangeRaw.units } : {}),
    } : undefined;
  const activities = readFoundryActivities(system);
  const uses = readFoundryUsesDiagnostic(system);
  const { raw: _raw, ...reference } = record;
  return {
    ...reference,
    ruleset,
    itemType: record.type,
    ...(category === undefined ? {} : { category }),
    ...(subcategory === undefined ? {} : { subcategory }),
    ...(rarity === undefined ? {} : { rarity }),
    magic: rarity !== undefined,
    equippable,
    ...(attunement === undefined ? {} : { attunement }),
    ...(armor === undefined ? {} : { armor }),
    ...(strength === undefined ? {} : { strength }),
    properties,
    ...(weight === undefined ? {} : { weight }),
    ...(price === undefined ? {} : { price }),
    ...(description === undefined || rollOnlyDescription ? {} : { description }),
    ...(damage === undefined ? {} : { damage }), ...(versatileDamage === undefined ? {} : { versatileDamage }), ...(range === undefined ? {} : { range }),
    ...(typeof system.mastery === 'string' ? { mastery: system.mastery } : {}), ...(typeof system.magicalBonus === 'number' ? { magicalBonus: system.magicalBonus } : {}),
    ...(activities.activities.length > 0 ? { activities: activities.activities } : {}), ...(activities.diagnostics.length > 0 || uses.diagnostics.length > 0 ? { activityDiagnostics: [...activities.diagnostics, ...uses.diagnostics] } : {}),
    ...(uses.uses ? { uses: uses.uses } : {}),
  };
}

function itemSearchIdentity(item: FoundryItemSummary): string {
  const identifier = item.identifier?.trim().toLocaleLowerCase();
  const identity = identifier ? ['identifier', identifier] : ['name', item.itemType, item.name.trim().toLocaleLowerCase()];
  return JSON.stringify([...identity, item.magic, item.magicalBonus ?? 0]);
}

function familyDefinition(family: SourceFamily, ruleset: CharacterRuleset, configuration?: OfficialConfigurationContext): { prefix: string; pack: string; type: string } {
  const layout = SOURCE_FAMILY_LAYOUTS[family];
  const packName = layout.pack(ruleset);
  const declaredPack = configuration?.packs.find((pack) => pack.name === packName && pack.type === 'Item');
  if (configuration !== undefined && declaredPack === undefined) throw new Error(`Official source metadata does not declare the ${packName} item pack required for ${family}.`);
  const pathRoot = declaredPack?.path ?? `packs/${packName}`;
  return { prefix: `packs/_source/${pathRoot.slice('packs/'.length)}/${layout.directory(ruleset)}`, pack: `dnd5e.${packName}`, type: layout.type };
}

function isFamilyPath(root: string, path: string, family: SourceFamily, ruleset: CharacterRuleset, configuration?: OfficialConfigurationContext): boolean {
  const relative = relativePath(root, path);
  if (!relative) return false;
  const prefix = familyDefinition(family, ruleset, configuration).prefix;
  if (!relative.startsWith(prefix) || !relative.endsWith('.yml')) return false;
  const candidate = relative.slice(prefix.length);
  const parts = candidate.split('/');
  if (parts.at(-1) === '_folder.yml' || parts.some((part) => part.endsWith('-features'))) return false;
  if (family === 'species') return parts.length > 0 && parts.length <= (ruleset === '2014' ? 2 : 1);
  if (family === 'class') return ruleset === '2014' ? parts.length === 1 : parts.length === 2 && parts[0] === parts[1].slice(0, -4);
  return parts.length === 1;
}

function relativePath(root: string, path: string): string | undefined {
  const prefix = `${root}/`;
  if (!path.startsWith(prefix)) return undefined;
  const relative = path.slice(prefix.length);
  return relative && !relative.startsWith('/') && !relative.includes('\\') && !relative.split('/').includes('..') && !relative.split('/').includes('') ? relative : undefined;
}

function isRulesetRecord(value: Record<string, unknown>, ruleset: CharacterRuleset): boolean {
  return isRecord(value.system) && isRecord(value.system.source) && String(value.system.source.rules) === ruleset;
}

function normalizeSpell(record: FoundrySourceRecord, ruleset: CharacterRuleset): FoundrySpellSummary | null {
  const system = record.raw.system;
  if (!isRecord(system)) throw new Error(`Invalid spell record ${record.sourcePath}`);
  const sourceRules = isRecord(system.source) && system.source.rules !== undefined ? String(system.source.rules) : undefined;
  if (sourceRules !== '2014' && sourceRules !== '2024') throw new Error(`Invalid spell record ${record.sourcePath}`);
  if (sourceRules !== ruleset) return null;
  if (typeof system.level !== 'number' || !Number.isInteger(system.level) || system.level < 0 || system.level > 9) {
    throw new Error(`Invalid spell record ${record.sourcePath}`);
  }
  const properties = Array.isArray(system.properties) ? system.properties.filter((property): property is string => typeof property === 'string') : [];
  const description = isRecord(system.description) && typeof system.description.value === 'string' ? toPlainText(system.description.value) : undefined;
  const spellLists = readSpellLists(system.spellLists ?? (isRecord(system.source) ? system.source.spellLists : undefined));
  const school = typeof system.school === 'string' && system.school.trim().length > 0 ? system.school : undefined;
  const activities = readFoundryActivities(system);
  const uses = readFoundryUsesDiagnostic(system);
  const activationRaw = isRecord(system.activation) ? system.activation : undefined;
  const activation = activationRaw && typeof activationRaw.type === 'string' ? { type: activationRaw.type, ...(typeof activationRaw.value === 'number' ? { value: activationRaw.value } : {}) } : undefined;
  const durationRaw = isRecord(system.duration) ? system.duration : undefined;
  const duration = durationRaw ? { ...(typeof durationRaw.value === 'string' || typeof durationRaw.value === 'number' ? { value: durationRaw.value } : {}), ...(typeof durationRaw.units === 'string' ? { units: durationRaw.units } : {}), ...(typeof durationRaw.special === 'string' ? { special: durationRaw.special } : {}), ...(typeof durationRaw.concentration === 'boolean' ? { concentration: durationRaw.concentration } : {}) } : undefined;
  const rangeRaw = isRecord(system.range) ? system.range : undefined;
  const range = rangeRaw ? { ...(typeof rangeRaw.value === 'string' || typeof rangeRaw.value === 'number' ? { value: rangeRaw.value } : {}), ...(typeof rangeRaw.units === 'string' ? { units: rangeRaw.units } : {}), ...(typeof rangeRaw.special === 'string' ? { special: rangeRaw.special } : {}) } : undefined;
  const materials = isRecord(system.materials) && typeof system.materials.value === 'string' ? system.materials.value : undefined;
  const preparation = isRecord(system.preparation) && typeof system.preparation.mode === 'string' ? system.preparation.mode : undefined;
  return {
    sourcePath: record.sourcePath,
    pack: record.pack,
    type: record.type,
    id: record.id,
    ...(record.identifier === undefined ? {} : { identifier: record.identifier }),
    name: record.name,
    ruleset,
    level: system.level,
    ...(school === undefined ? {} : { school }),
    spellLists,
    ritual: properties.includes('ritual') || system.ritual === true,
    properties,
    ...(description === undefined ? {} : { description }),
    ...(activation ? { activation } : {}), ...(duration ? { duration } : {}), ...(range ? { range } : {}), ...(materials ? { materials } : {}), ...(preparation ? { preparation } : {}), activities: activities.activities, activityDiagnostics: [...activities.diagnostics, ...uses.diagnostics], ...(uses.uses ? { uses: uses.uses } : {}),
  };
}

function readSpellLists(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0).map(normalizeSpellList))];
}

function normalizeSpellList(value: string): string {
  const normalized = value.trim().toLocaleLowerCase();
  return normalized.startsWith('class:') ? normalized.slice('class:'.length) : normalized;
}

function spellListIdentifier(name: string): string | undefined {
  const match = name.trim().match(/^(.+?)\s+Spell(?: List|s)$/i);
  return match === null ? undefined : normalizeSpellList(match[1]);
}

function collectUuids(value: unknown, key?: string): string[] {
  if (key === 'list') return [];
  if (typeof value === 'string' && (key === 'uuid' || key === 'uuids' || key === 'pool' || key === 'grants' || key === 'choices' || value.startsWith('Compendium.') || isSelector(value))) return [value];
  if (Array.isArray(value)) return value.flatMap((item) => collectUuids(item, key));
  if (isRecord(value)) return Object.entries(value).flatMap(([itemKey, item]) => collectUuids(item, itemKey));
  return [];
}

function parseUuid(uuid: string): { pack: string; id: string } | null {
  const parts = uuid.split('.');
  if ((parts.length !== 4 && parts.length !== 5) || parts[0] !== 'Compendium' || parts[1] !== 'dnd5e') return null;
  const pack = parts[2];
  const id = parts.length === 5 ? parts[4] : parts[3];
  if (!/^[A-Za-z0-9_-]+$/.test(pack) || !/^[A-Za-z0-9_-]+$/.test(id) || parts.length === 5 && parts[3] !== 'Item') return null;
  return { pack, id };
}

function isSelector(value: string): boolean { return /^[A-Za-z][A-Za-z0-9_-]*(?::[^:]+)+$/.test(value); }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }

function toPlainText(value: string): string {
  return normalizeFoundryDescription(value);
}

function fuzzyScore(item: Pick<FoundrySourceReference, 'name'>, query: string): number {
  if (query.length === 0) return 0;
  const name = item.name.toLocaleLowerCase();
  if (name === query) return 1000;
  if (name.startsWith(query)) return 800 - name.length;
  if (name.includes(query)) return 600 - name.length;
  let position = 0;
  for (const character of query) {
    position = name.indexOf(character, position);
    if (position < 0) return -1;
    position += 1;
  }
  return 300 - name.length;
}
