import type { ClassAdvancementSummary, ClassSourceSummary, FoundrySourceReference } from './character-sources';
import type { CharacterClassReference, CharacterFoundryReference } from './character-model';
import type { SourceSnapshot } from './source-tree';
import { isRecord } from './foundry-utils';
import type { SpellChoiceOption } from './spell-configuration';
import { projectClassLevelProgression } from './class-level-progression';
import { getLevelOneClassProgression } from './level-one-progression';
import { readFoundryAdvancement, readFoundryAdvancementChoices } from './foundry-advancement';

export interface ClassProgressionSelection { class: CharacterClassReference; targetLevel: number; subclass?: FoundrySourceReference; selections: ClassAdvancementSelection[]; }
export type ClassAdvancementSelection =
  | ({ advancementId: string; kind: 'trait'; selected: string[]; requiresChoice?: ChoiceRequirement } & PoolConstraints)
  | ({ advancementId: string; kind: 'expertise'; selected: string[]; mode: 'expertise'; requiresChoice?: ChoiceRequirement } & PoolConstraints)
  | ({ advancementId: string; kind: 'item'; selected: FoundrySourceReference[]; requiresChoice?: ChoiceRequirement } & PoolConstraints)
  | ({ advancementId: string; kind: 'ability-score'; assignments: Record<string, number>; feat?: FoundrySourceReference; requiresChoice?: ChoiceRequirement } & AsiConstraints)
  | { advancementId: string; kind: 'subclass'; selected?: FoundrySourceReference; options: FoundrySourceReference[]; requiresChoice?: ChoiceRequirement }
  | ({ advancementId: string; kind: 'spell'; selectionRole: 'cantrips-known' | 'known-spells' | 'spellbook'; selected: FoundrySourceReference[]; ability?: string; selectedAbility?: string; count?: number; level?: number; maxLevel?: number; spellLists?: string[]; abilityOptions?: string[]; options?: SpellChoiceOption[]; raw?: Record<string, unknown>; requiresChoice?: ChoiceRequirement } & PoolConstraints);
interface ChoiceRequirement { key: string; value: string; }
interface PoolConstraints { configuredPool?: string[]; }
interface AsiConstraints { points: number; cap?: number; locked?: string[]; fixed?: Record<string, number>; allowedAbilities?: string[]; recommendation?: Record<string, number>; featOptions?: FoundrySourceReference[]; }
export interface ClassConfiguration { class: CharacterClassReference; foundry: CharacterFoundryReference; targetLevel: number; summary: ClassSourceSummary; advancements: ClassAdvancementSummary[]; selections: ClassAdvancementSelection[]; choices: ClassAdvancementSelection[]; passiveSelections: ClassAdvancementSelection[]; diagnostics: string[]; }
export interface ClassConfigurationSource { class: CharacterClassReference; summary: ClassSourceSummary; configuration: ClassConfiguration; snapshot?: SourceSnapshot; }

export function buildClassConfiguration(summary: ClassSourceSummary, snapshot: SourceSnapshot, targetLevel: number): ClassConfiguration {
  if (!Number.isInteger(targetLevel) || targetLevel < 1) throw new Error('Invalid class target level');
  const classRef = { sourcePath: summary.source.sourcePath, identifier: summary.source.identifier ?? '', id: summary.source.id };
  const advancements = summary.advancements.filter((a) => a.level <= targetLevel && (a.classRestriction === undefined || a.classRestriction === 'primary'));
  const selections = [...getLevelOneDerivedSpellChoices(summary, targetLevel), ...advancements.flatMap((advancement) => projectSelection(advancement, targetLevel, summary))];
  const progressionDiagnostics = projectClassLevelProgression(summary, targetLevel).diagnostics.filter((diagnostic) => !diagnostic.startsWith('Unable to resolve class preparation formula'));
  return { class: classRef, foundry: foundry(snapshot), targetLevel, summary, advancements, selections, choices: selections.filter((selection) => isInteractive(selection) && isClassSelectionAvailable(selection, selections)), passiveSelections: [], diagnostics: [...unresolvedDiagnostics(advancements, summary), ...advancements.flatMap((a) => { if (a.type !== 'ItemChoice' && a.type !== 'Trait') return []; if (a.type === 'Trait' && (!isRecord(a.raw.configuration) || !Array.isArray(a.raw.configuration.choices) || a.raw.configuration.choices.length === 0)) return []; const decoded = readFoundryAdvancement(a.raw, { sourcePath: summary.source.sourcePath, ruleset: summary.ruleset }); const choice = readFoundryAdvancementChoices(decoded); return choice.supported || a.type === 'Trait' && decoded.supported && !Array.isArray(decoded.configuration.choices) ? [] : [choice.diagnostic]; }), ...progressionDiagnostics] };
}
export function setClassSelection(configuration: ClassConfiguration, selection: ClassAdvancementSelection): ClassConfiguration {
  validateSelection(selection, configuration);
  const selectionIndex = configuration.selections.findIndex((entry) => entry.advancementId === selection.advancementId);
  const selections = [...configuration.selections];
  if (selectionIndex === -1) selections.push(clone(selection));
  else selections[selectionIndex] = clone(selection);
  const cleaned = selections.map((entry) => entry.requiresChoice !== undefined && !isClassSelectionAvailable(entry, selections) ? clearSelection(entry) : entry);
  return { ...configuration, selections: cleaned, choices: cleaned.filter((entry) => isInteractive(entry) && isClassSelectionAvailable(entry, cleaned)) };
}
export function mergeClassSelection(progression: ClassProgressionSelection, selection: ClassAdvancementSelection): ClassProgressionSelection {
  const selectionIndex = progression.selections.findIndex((entry) => entry.advancementId === selection.advancementId);
  const selections = [...progression.selections];
  if (selectionIndex === -1) selections.push(clone(selection));
  else selections[selectionIndex] = clone(selection);
  return {
    ...progression,
    selections,
  };
}
export function getLevelOneDerivedSpellChoices(summary: ClassSourceSummary, targetLevel = 1): ClassAdvancementSelection[] {
  const spellcasting = summary.spellcasting?.progression === undefined && targetLevel === 1
    ? getLevelOneClassProgression(summary).spellcasting
    : projectClassLevelProgression(summary, targetLevel).spellcasting;
  if (spellcasting === undefined) return [];
  const initial = getLevelOneClassProgression(summary).spellcasting;
  const sourceLists = summary.spellcasting?.spellLists;
  const classSpellLists = Array.isArray(sourceLists) ? sourceLists.filter((value): value is string => typeof value === 'string') : summary.source.identifier ? [summary.source.identifier.toLocaleLowerCase()] : [];
  if (classSpellLists.length === 0) return [];
  const ability = typeof summary.spellcasting?.ability === 'string' ? summary.spellcasting.ability : undefined;
  const options = (summary.spellOptions ?? []).filter((spell) => spell.type === 'spell').map((source): SpellChoiceOption => ({ value: `${source.pack}:${source.type}:${source.id}`, source, label: source.name, ...(isRecord(source) && typeof source.description === 'string' ? { description: source.description } : {}) }));
  const maximumSpellLevel = (spellcasting.spellSlots ?? []).reduce((maximum, slot) => Math.max(maximum, slot.level), 0);
  const configuredCount = (role: 'cantrips-known' | 'known-spells' | 'spellbook'): number | undefined => role === 'cantrips-known' ? spellcasting.cantripsKnown ?? initial?.cantripsKnown : role === 'known-spells' ? spellcasting.learnedSpells ?? initial?.learnedSpells : spellcasting.spellbookSpells ?? initial?.spellbookSpells;
  const hasStructuredCount = (role: 'cantrips-known' | 'known-spells' | 'spellbook'): boolean => {
    const identifiers = role === 'cantrips-known' ? ['cantrips-known'] : role === 'known-spells' ? ['spells-known'] : ['spells-in-spellbook'];
    if (summary.scales?.some((entry) => identifiers.includes(entry.identifier ?? ''))) return true;
    const field = role === 'cantrips-known' ? summary.spellcasting?.cantripsKnown : role === 'known-spells' ? summary.spellcasting?.learnedSpells : summary.spellcasting?.spellbookSpells;
    if (isRecord(field)) return true;
    return role === 'spellbook' && targetLevel > 1 && spellcasting.spellbookSpells !== undefined && spellcasting.spellbookSpells !== initial?.spellbookSpells;
  };
  const make = (selectionRole: 'cantrips-known' | 'known-spells' | 'spellbook', count: number, level: number): ClassAdvancementSelection => {
    const allowedLevel = level === 0 ? 0 : targetLevel > 1 && hasStructuredCount(selectionRole) ? -1 : level;
    return { advancementId: `derived:${summary.source.sourcePath}:${selectionRole}`, kind: 'spell', selectionRole, selected: [], count, level: allowedLevel, ...(allowedLevel === -1 ? { maxLevel: maximumSpellLevel } : {}), spellLists: [...classSpellLists], options: options.filter((option) => {
      const sourceLevel = spellNumber(option.source, 'level');
      const levelAllowed = allowedLevel === -1 ? sourceLevel !== undefined && sourceLevel > 0 && sourceLevel <= maximumSpellLevel : sourceLevel === allowedLevel;
      return levelAllowed && spellStrings(option.source, 'spellLists')?.some((list) => classSpellLists.some((allowed) => allowed.toLocaleLowerCase() === list.toLocaleLowerCase())) === true;
    }), ...(ability === undefined ? {} : { ability }) };
  };
  const result: ClassAdvancementSelection[] = [];
  const cantrips = configuredCount('cantrips-known');
  const spellbook = configuredCount('spellbook');
  const known = configuredCount('known-spells');
  if (cantrips !== undefined && cantrips > 0) result.push(make('cantrips-known', cantrips, 0));
  if (spellbook !== undefined && spellbook > 0) result.push(make('spellbook', spellbook, 1));
  else if (known !== undefined && known > 0) result.push(make('known-spells', known, 1));
  return result;
}

export function validateClassConfiguration(configuration: ClassConfiguration, source: ClassConfigurationSource): string[] {
  const warnings = [...configuration.diagnostics];
  if (source.snapshot && !sameFoundry(configuration.foundry, source.snapshot)) warnings.push('Class source snapshot differs from current source');
  if (configuration.class.id !== source.class.id || configuration.class.sourcePath !== source.class.sourcePath) warnings.push('Class does not match source summary');
  if (!Number.isInteger(configuration.targetLevel) || configuration.targetLevel < 1) warnings.push('Invalid class target level');
  if (configuration.targetLevel !== source.configuration.targetLevel) warnings.push('Class target level differs from source configuration');
  for (const selection of configuration.selections) { try { validateSelection(selection, configuration); } catch (error) { warnings.push(error instanceof Error ? error.message : 'Invalid class selection'); } }
  return warnings;
}
export function restoreClassConfiguration(selection: ClassProgressionSelection, source: ClassConfigurationSource): ClassConfiguration {
  const generated = new Map(source.configuration.selections.map((entry) => [entry.advancementId, entry]));
  const saved = new Map(selection.selections.map((entry) => [entry.advancementId, entry]));
  const selections = source.configuration.selections.map((current) => {
    const persisted = saved.get(current.advancementId);
    if (persisted === undefined) return clone(current);
    if (current.kind !== 'spell' || persisted.kind !== 'spell' || !persisted.advancementId.startsWith('derived:')) return clone(persisted);
    const levelOne = getLevelOneDerivedSpellChoices(source.summary, 1).find((entry) => entry.advancementId === current.advancementId);
    const matchesMetadata = (expected: typeof current): boolean => persisted.selectionRole === expected.selectionRole
      && persisted.count === expected.count && persisted.level === expected.level && persisted.maxLevel === expected.maxLevel
      && sameStrings(persisted.spellLists, expected.spellLists);
    const isPreviousLevelOneMetadata = selection.targetLevel > 1 && levelOne?.kind === 'spell'
      && persisted.selectionRole === levelOne.selectionRole && persisted.level === levelOne.level && persisted.maxLevel === levelOne.maxLevel
      && (persisted.count === levelOne.count || persisted.count === current.count) && sameStrings(persisted.spellLists, levelOne.spellLists);
    if (!matchesMetadata(current) && !isPreviousLevelOneMetadata) {
      return { ...clone(persisted), options: [...(current.options ?? [])], abilityOptions: [...(current.abilityOptions ?? [])] };
    }
    return {
      ...clone(current),
      selected: structuredClone(persisted.selected).slice(0, current.count ?? Number.MAX_SAFE_INTEGER),
      ...(persisted.selectedAbility === undefined ? {} : { selectedAbility: persisted.selectedAbility }),
    };
  });
  const futureAdvancementIds = new Set(source.summary.advancements
    .filter((advancement) => advancement.level > selection.targetLevel)
    .map((advancement) => advancement.id));
  for (const persisted of selection.selections) {
    if (generated.has(persisted.advancementId)) continue;
    // Older drafts stored empty selections for choices scheduled at later levels.
    if (futureAdvancementIds.has(persisted.advancementId) && !hasClassSelectionValue(persisted)) continue;
    selections.push(clone(persisted));
  }
  const restored = { ...source.configuration, class: { ...selection.class }, targetLevel: selection.targetLevel, selections, choices: selections.filter(isInteractive) };
  const activeAdvancementIds = new Set(source.configuration.selections.map((entry) => entry.advancementId));
  const diagnostics = validateClassConfiguration(restored, source);
  if ((source.summary.diagnostics ?? []).some((diagnostic) => diagnostic.includes('extra cantrip') && diagnostic.includes('no structured Foundry advancement'))) {
    for (const persisted of selections) if (!generated.has(persisted.advancementId) && /cantrip/i.test(persisted.advancementId)) diagnostics.push(`Unsupported legacy class choice retained for inspection: ${persisted.advancementId}`);
  }
  return { ...restored, choices: selections.filter((entry) => isInteractive(entry) && activeAdvancementIds.has(entry.advancementId) && isClassSelectionAvailable(entry, selections)), diagnostics: [...new Set(diagnostics)] };
}
export function toClassProgressionSelection(configuration: ClassConfiguration): ClassProgressionSelection {
  const subclass = configuration.selections.find((e): e is Extract<ClassAdvancementSelection, { kind: 'subclass' }> => e.kind === 'subclass' && e.selected !== undefined)?.selected;
  return { class: { ...configuration.class }, targetLevel: configuration.targetLevel, ...(subclass ? { subclass: { ...subclass } } : {}), selections: configuration.selections.map(clone) };
}

function projectSelection(a: ClassAdvancementSummary, targetLevel: number, summary: ClassSourceSummary): ClassAdvancementSelection[] { const c = record(a.raw.configuration); const deps = a.dependencies.flatMap((d) => d.source ? [d.source] : []); const decoded = readFoundryAdvancement(a.raw, { sourcePath: summary.source.sourcePath, ruleset: summary.ruleset, ...(a.requiresChoice ? { parentChoice: a.requiresChoice } : {}) }); const choiceRead = readFoundryAdvancementChoices(decoded); const groups = choiceRead.supported ? choiceRead.groups : []; const pool = [...new Set(groups.flatMap((group) => group.pool))]; const activeGroups = groups.filter((group) => group.level <= targetLevel); const count = c.type === 'spell' ? activeGroups.at(-1)?.count ?? 0 : activeGroups.reduce((total, group) => total + group.count, 0); const gated = a.requiresChoice === undefined ? {} : { requiresChoice: a.requiresChoice }; if (a.type === 'AbilityScoreImprovement') return [{ advancementId: a.id, kind: 'ability-score', assignments: {}, points: number(c.points) ?? 2, cap: number(c.cap), locked: strings(c.locked), fixed: recordNumbers(c.fixed), recommendation: recordNumbers(c.recommendation), featOptions: deps.filter((d) => d.type.includes('feat')), ...gated }]; if (a.type === 'Subclass') return [{ advancementId: a.id, kind: 'subclass', options: deps, ...gated }]; if (a.type === 'ItemChoice' && c.type === 'spell' && choiceRead.supported && count > 0) { const options = deps.filter((source) => source.type === 'spell').map((source): SpellChoiceOption => ({ value: `${source.pack}:${source.type}:${source.id}`, source, label: source.name })); return [{ advancementId: a.id, kind: 'spell', selectionRole: a.spellLevel === 0 ? 'cantrips-known' : 'known-spells', selected: [], count, ...(a.spellLevel === undefined ? {} : { level: a.spellLevel }), spellLists: [...(a.spellLists ?? [])], abilityOptions: [...(a.abilityOptions ?? [])], options, raw: a.raw, configuredPool: pool, ...gated, ...(typeof c.ability === 'string' ? { ability: c.ability } : {}) }]; } if (a.type === 'ItemChoice' && choiceRead.supported && count > 0) return [{ advancementId: a.id, kind: 'item', selected: [], configuredPool: pool, ...gated }]; if (a.type === 'Trait' && choiceRead.supported && pool.length > 0) return [choiceRead.mode === 'expertise' ? { advancementId: a.id, kind: 'expertise', mode: 'expertise', selected: [], configuredPool: pool, ...gated } : { advancementId: a.id, kind: 'trait', selected: [], configuredPool: pool, ...gated }]; return []; }
function validateSelection(s: ClassAdvancementSelection, config: ClassConfiguration): void {
  const a = config.advancements.find((entry) => entry.id === s.advancementId);
  if (!a) {
    if (s.kind === 'spell') {
      const derived = getLevelOneDerivedSpellChoices(config.summary, config.targetLevel).find((choice) => choice.advancementId === s.advancementId);
      if (derived?.kind === 'spell') { validateDerivedSpellSelection(s, derived, config.summary); return; }
    }
    throw new Error(`Unknown class advancement: ${s.advancementId}`);
  }
  if (JSON.stringify(s.requiresChoice) !== JSON.stringify(a.requiresChoice)) throw new Error(`Invalid class choice requirement: ${s.advancementId}`);
  if (s.requiresChoice !== undefined && !isClassSelectionAvailable(s, config.selections)) {
    if (hasClassSelectionValue(s)) throw new Error(`Class choice is not available until its required parent selection is active: ${s.advancementId}`);
    return;
  }
  const decoded = readFoundryAdvancement(a.raw, { sourcePath: config.summary.source.sourcePath, ruleset: config.summary.ruleset });
  const choice = readFoundryAdvancementChoices(decoded);
  if (s.kind === 'spell') { validateSpellSelection(s, a, config.targetLevel, choice); return; }
  if (s.kind === 'ability-score') { validateAsi(s); return; }
  if (s.kind === 'subclass') {
    if (s.selected && !s.options.some((option) => option.id === s.selected?.id)) throw new Error(`Invalid subclass selection: ${s.advancementId}`);
    return;
  }
  if (!choice.supported) throw new Error(choice.diagnostic);
  const groups = choice.groups.filter((group) => group.level <= config.targetLevel);
  const configured = [...new Set(choice.groups.flatMap((group) => group.pool))];
  const values = s.kind === 'item' ? s.selected.map((value) => value.id) : s.selected;
  if ((choice.mode === 'expertise') !== (s.kind === 'expertise')) throw new Error(`Invalid expertise configuration: ${s.advancementId}`);
  if (new Set(values).size !== values.length) throw new Error(`Duplicate class selection: ${s.advancementId}`);
  if (values.length > groups.reduce((total, group) => total + group.count, 0)) throw new Error(`Invalid class selection cardinality: ${s.advancementId}`);
  if (decoded.supported && decoded.type === 'Trait' && groups.some((group) => values.filter((value) => group.pool.some((candidate) => samePoolValue(candidate, value))).length > group.count)) throw new Error(`Invalid class selection cardinality: ${s.advancementId}`);
  if (values.some((value) => !configured.some((candidate) => samePoolValue(candidate, value)))) throw new Error(`Invalid class selection value: ${s.advancementId}`);
  if (s.kind === 'item' && values.some((value) => !a.dependencies.some((dependency) => dependency.source?.id === value))) throw new Error(`Unresolved class selection value: ${s.advancementId}`);
  if (s.kind === 'expertise') {
    const proficiency = new Set([...(config.summary.proficiencies?.skills ?? []), ...config.selections.filter((entry) => entry.kind === 'trait').flatMap((entry) => entry.selected)]);
    if (values.some((value) => !proficiency.has(value))) throw new Error(`Class expertise requires proficiency: ${s.advancementId}`);
  }
}
function hasClassSelectionValue(selection: ClassAdvancementSelection): boolean {
  if (selection.kind === 'spell') return selection.selected.length > 0 || selection.selectedAbility !== undefined;
  if (selection.kind === 'trait' || selection.kind === 'expertise' || selection.kind === 'item') return selection.selected.length > 0;
  if (selection.kind === 'subclass') return selection.selected !== undefined;
  return Object.keys(selection.assignments).length > 0 || selection.feat !== undefined;
}
function validateDerivedSpellSelection(selection: Extract<ClassAdvancementSelection, { kind: 'spell' }>, generated: Extract<ClassAdvancementSelection, { kind: 'spell' }>, summary: ClassSourceSummary): void {
  if (selection.selectionRole !== generated.selectionRole || selection.count !== generated.count || selection.level !== generated.level || selection.maxLevel !== generated.maxLevel || !sameStrings(selection.spellLists, generated.spellLists)) throw new Error(`Invalid class advancement metadata: ${selection.advancementId}`);
  const options = summary.spellOptions ?? [];
  if (new Set(selection.selected.map((value) => `${value.sourcePath}:${value.pack}:${value.type}:${value.id}`)).size !== selection.selected.length || selection.count !== undefined && selection.selected.length > selection.count) throw new Error(`Invalid class selection cardinality: ${selection.advancementId}`);
  for (const value of selection.selected) {
    const option = options.find((candidate) => candidate.sourcePath === value.sourcePath && candidate.pack === value.pack && candidate.type === value.type && candidate.id === value.id);
    if (option === undefined) throw new Error(`Invalid class selection value: ${selection.advancementId}`);
    const optionLevel = spellNumber(option, 'level');
    if (selection.level !== undefined && selection.level >= 0 && optionLevel !== selection.level) throw new Error(`Invalid class spell level: ${selection.advancementId}`);
    if (selection.maxLevel !== undefined && (optionLevel === undefined || optionLevel <= 0 || optionLevel > selection.maxLevel)) throw new Error(`Invalid class spell level: ${selection.advancementId}`);
    const requiredLists = (selection.spellLists ?? []).map((list) => list.toLocaleLowerCase());
    const sourceLists = (spellStrings(option, 'spellLists') ?? []).map((list) => list.toLocaleLowerCase());
    if (requiredLists.length > 0 && !sourceLists.some((list) => requiredLists.includes(list))) throw new Error(`Invalid class spell list: ${selection.advancementId}`);
  }
}

function sameStrings(left: string[] | undefined, right: string[] | undefined): boolean { if (left === undefined || right === undefined || left.length !== right.length) return left === right; return left.every((value, index) => value === right[index]); }
function validateSpellSelection(selection: Extract<ClassAdvancementSelection, { kind: 'spell' }>, advancement: ClassAdvancementSummary, targetLevel: number, choice: ReturnType<typeof readFoundryAdvancementChoices>): void { const options = selection.options ?? advancement.dependencies.flatMap((dependency): SpellChoiceOption[] => dependency.source?.type === 'spell' ? [{ value: `${dependency.source.pack}:${dependency.source.type}:${dependency.source.id}`, source: dependency.source, label: dependency.source.name }] : []); if (!choice.supported) throw new Error(choice.diagnostic); const groups = choice.groups.filter((group) => group.level <= targetLevel); const count = groups.at(-1)?.count ?? 0; const configured = [...new Set(choice.groups.flatMap((group) => group.pool))]; const selected = selection.selected; if (new Set(selected.map((value) => `${value.sourcePath}:${value.pack}:${value.type}:${value.id}`)).size !== selected.length || selected.length > count) throw new Error(`Invalid class selection cardinality: ${advancement.id}`); for (const value of selected) { const option = options.find((candidate) => candidate.source.sourcePath === value.sourcePath && candidate.source.pack === value.pack && candidate.source.type === value.type && candidate.source.id === value.id); if (option === undefined || configured.length > 0 && !configured.some((candidate) => samePoolValue(candidate, value.id))) throw new Error(`Invalid class selection value: ${advancement.id}`); const sourceLevel = spellNumber(option?.source, 'level'); const sourceLists = spellStrings(option?.source, 'spellLists'); if (selection.level !== undefined && sourceLevel !== undefined && sourceLevel !== selection.level) throw new Error(`Invalid class spell level: ${advancement.id}`); if ((selection.spellLists ?? advancement.spellLists ?? []).length > 0 && sourceLists !== undefined && !sourceLists.some((list) => (selection.spellLists ?? advancement.spellLists ?? []).includes(list))) throw new Error(`Invalid class spell list: ${advancement.id}`); } const ability = selection.selectedAbility ?? selection.ability; const abilities = selection.abilityOptions ?? advancement.abilityOptions ?? []; if (ability !== undefined && abilities.length > 0 && !abilities.includes(ability)) throw new Error(`Invalid class spellcasting ability: ${advancement.id}`); }
function validateAsi(s: Extract<ClassAdvancementSelection, { kind: 'ability-score' }>): void { const keys = new Set(s.allowedAbilities ?? ['str','dex','con','int','wis','cha']); const locked = new Set(s.locked ?? []); let total = 0; for (const [key, value] of Object.entries(s.assignments)) { if (!keys.has(key)) throw new Error(`Unrecognized ability: ${key}`); if (locked.has(key)) throw new Error(`Locked ability: ${key}`); if (!Number.isInteger(value) || value < 0) throw new Error(`Invalid ASI assignment: ${key}`); if (s.cap !== undefined && value > s.cap) throw new Error(`ASI assignment exceeds cap: ${key}`); total += value; } if (total !== s.points) throw new Error(`Invalid ability-score point total: ${s.advancementId}`); if (s.feat && s.featOptions?.length && !s.featOptions.some((f) => f.id === s.feat!.id)) throw new Error(`Invalid ASI feat: ${s.advancementId}`); }
function samePoolValue(left: string, right: string): boolean {
  const normalizedLeft = poolValueId(left);
  const normalizedRight = poolValueId(right);
  if (normalizedLeft.endsWith(':*')) return normalizedRight.startsWith(normalizedLeft.slice(0, -1));
  if (normalizedRight.endsWith(':*')) return normalizedLeft.startsWith(normalizedRight.slice(0, -1));
  return normalizedLeft === normalizedRight;
}
function poolValueId(value: string): string { return value.startsWith('Compendium.') ? value.split('.').at(-1) ?? value : value; }
function spellNumber(source: FoundrySourceReference | undefined, key: string): number | undefined { if (source === undefined || !isRecord(source)) return undefined; return number(source[key]); }
function spellStrings(source: FoundrySourceReference | undefined, key: string): string[] | undefined { if (source === undefined || !isRecord(source) || !Array.isArray(source[key])) return undefined; return source[key].filter((value): value is string => typeof value === 'string'); }
function isClassSelectionAvailable(selection: ClassAdvancementSelection, selections: ClassAdvancementSelection[]): boolean {
  if (selection.requiresChoice === undefined) return true;
  const parent = selections.find((candidate) => candidate.advancementId === selection.requiresChoice?.key.replace(/^class:/, ''));
  if (parent === undefined) return false;
  const required = selection.requiresChoice.value;
  const requiredId = required.startsWith('Compendium.') ? required.split('.').at(-1) : required;
  const matches = (value: FoundrySourceReference): boolean => `Compendium.${value.pack}.Item.${value.id}` === required || `Compendium.${value.pack}.${value.id}` === required || !required.startsWith('Compendium.') && value.id === required;
  if (parent.kind === 'item' || parent.kind === 'spell') return parent.selected.some(matches);
  if (parent.kind === 'subclass') return parent.selected !== undefined && matches(parent.selected);
  if (parent.kind === 'ability-score') return parent.feat !== undefined && matches(parent.feat);
  if (parent.kind === 'trait' || parent.kind === 'expertise') return parent.selected.some((value) => value === required || value === requiredId);
  return false;
}
function clearSelection(selection: ClassAdvancementSelection): ClassAdvancementSelection { if (selection.kind === 'trait' || selection.kind === 'expertise') return { ...selection, selected: [] }; if (selection.kind === 'item' || selection.kind === 'spell') return { ...selection, selected: [] }; if (selection.kind === 'subclass') return { ...selection, selected: undefined }; return { ...selection, assignments: {}, feat: undefined }; }
function isInteractive(s: ClassAdvancementSelection): boolean { return s.kind === 'trait' || s.kind === 'expertise' || s.kind === 'item' || s.kind === 'spell' || s.kind === 'subclass' || s.kind === 'ability-score'; }
function unresolvedDiagnostics(as: ClassAdvancementSummary[], summary: ClassSourceSummary): string[] { return as.flatMap((a) => a.dependencies.filter((d) => !d.source && d.reason !== 'unresolved selector').map((d) => `Unresolved class dependency at ${summary.source.sourcePath}: ${a.id} -> ${d.uuid}`)).concat(as.filter((a) => !['HitPoints', 'Trait', 'ItemGrant', 'ScaleValue', 'ItemChoice', 'Subclass', 'AbilityScoreImprovement'].includes(a.type)).map((a) => `Unsupported class advancement at ${summary.source.sourcePath}: ${a.id} (${a.type})`)); }
function foundry(s: SourceSnapshot): CharacterFoundryReference { return { systemVersion: s.systemVersion, sourceBranch: s.branch, sourceCommit: s.commit }; }
function sameFoundry(f: CharacterFoundryReference, s: SourceSnapshot): boolean { return f.systemVersion === s.systemVersion && f.sourceBranch === s.branch && f.sourceCommit === s.commit; }
function clone<T extends ClassAdvancementSelection>(s: T): T { return structuredClone(s); }
function record(v: unknown): Record<string, unknown> { return isRecord(v) ? v : {}; }
function number(v: unknown): number | undefined { return typeof v === 'number' && Number.isFinite(v) ? v : undefined; }
function strings(v: unknown): string[] | undefined { return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined; }
function recordNumbers(v: unknown): Record<string, number> | undefined { const r = record(v); const entries = Object.entries(r).filter((e): e is [string, number] => typeof e[1] === 'number'); return entries.length ? Object.fromEntries(entries) : undefined; }
