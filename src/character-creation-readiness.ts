import type { CharacterDocument } from './character-model';
import { ABILITIES, calculateAbilityScores, collectAbilityBonuses, isValidRolledBase, sumAbilityBonuses, validateAbilityScores, type Ability } from './ability-scores';
import type { CharacterSheetSources } from './character-sheet-model';
import type { BackgroundSourceSummary } from './character-sources';
import { languageSelectorKey, languageSelectorLabel, languageSelectorOptions, type FoundryLanguageOption } from './foundry-source-catalog';
import { isRecord } from './foundry-utils';
import { buildClassConfiguration, restoreClassConfiguration, validateClassConfiguration, type ClassAdvancementSelection, type ClassConfiguration } from './class-configuration';
import { buildSpeciesConfiguration, restoreSpeciesConfiguration, validateSpeciesConfiguration, type SpeciesConfiguration } from './species-configuration';
import { collectExpertiseProficiencies, getExpertisePool, validateExpertiseSelections } from './expertise-eligibility';
import { buildBackgroundAbilityConfiguration, validateBackgroundAbilitySelection } from './background-ability-configuration';
import { buildGrantedFeatConfiguration, restoreGrantedFeatConfiguration, validateGrantedFeatConfiguration } from './granted-feat-configuration';
import type { SourceSnapshot } from './source-tree';
import type { OfficialConfigurationContext } from './official-configuration';

function abilityLabel(ability: Ability | string): string { return ({ str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' } as const)[ability as Ability] ?? ability; }
function selectorLabel(value: string, official?: OfficialConfigurationContext): string { const [kind, code] = value.split(':', 2); if (kind === 'languages') return official === undefined ? value : languageSelectorLabel(value, official) ?? value; if (kind === 'skills') return official?.skills.find((skill) => skill.id === code)?.label ?? value; if (kind === 'weapon' && value.split(':').length > 2) { const weapon = value.split(':').at(-1)!.replace(/[-_]/g, ' '); return weapon.toLocaleLowerCase() === 'handcrossbow' ? 'Hand Crossbow' : humanizeTraitLabel(weapon); } const labels: Record<string, Record<string, string>> = { armor: { lgt: 'Light armor', med: 'Medium armor', hvy: 'Heavy armor', shl: 'Shields' }, weapon: { sim: 'Simple weapons', mar: 'Martial weapons' }, tool: { art: "Calligrapher's supplies", thief: "Thieves' tools" }, saves: { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' } }; return kind === 'saves' && labels[kind]?.[code] ? `${labels[kind][code]} saving throws` : labels[kind]?.[code] ?? (kind === 'weapon' ? humanizeTraitLabel(code.replace(/[-_]/g, ' ')) : value); }
function humanizeTraitLabel(value: string): string { return value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase()); }
function getCurrentLevelSavedLanguageChoices(document: CharacterDocument, sources: CharacterSheetSources): string[] { const targetLevel = document.classProgressions?.[0]?.targetLevel ?? 1; const selected: string[] = []; for (const choice of document.speciesConfiguration?.choices ?? []) { const advancement = sources.species?.advancements.find((entry) => entry.id === choice.source.id); if (advancement !== undefined && advancement.level <= targetLevel) selected.push(...choice.selected); } for (const progression of document.classProgressions ?? []) for (const selection of progression.selections) { const advancement = sources.class?.advancements.find((entry) => entry.id === selection.advancementId); if (advancement === undefined || advancement.level > targetLevel || advancement.classRestriction !== undefined && advancement.classRestriction !== 'primary') continue; if ((selection.kind === 'trait' || selection.kind === 'expertise') && Array.isArray(selection.selected)) selected.push(...selection.selected); } return selected; }

export function getBackgroundLanguageOptions(summary: Pick<BackgroundSourceSummary, 'languages' | 'languageChoices'>, official?: OfficialConfigurationContext): FoundryLanguageOption[] {
  if (official === undefined) return [];
  const fixed = new Set(summary.languages.map((language) => languageSelectorKey(language, official))); fixed.add('common');
  const seen = new Set<string>();
  return summary.languageChoices.flatMap((choice) => choice.pool.flatMap((pool) => languageSelectorOptions(pool, official))).filter((option) => { const key = languageSelectorKey(option.value, official); if (fixed.has(key) || seen.has(key)) return false; seen.add(key); return true; });
}

export function validateCharacterCreationReadiness(document: CharacterDocument, sources: CharacterSheetSources): string[] {
  const errors: string[] = [];
  if (sources.configuration === undefined) errors.push('Official Foundry source metadata is unavailable. Repair the source installation before creating the character.');
  if (document.ruleset === null) errors.push('Choose a ruleset before creating the character.');
  if (document.origin === undefined) errors.push('Choose a species before creating the character.');
  if (document.classProgressions?.length !== 1) errors.push('Choose exactly one class before creating the character.');
  if (document.background === undefined) errors.push('Choose a background before creating the character.');
  if (document.abilityScores === undefined) errors.push(document.abilityScoreDraft?.method === 'dice-rolling' ? 'Enter all six rolled scores between 3 and 18 before creating the character.' : document.abilityScoreDraft?.method === 'point-buy' ? 'Spend exactly 27 points on Point Buy before creating the character.' : document.abilityScoreDraft === undefined ? 'Assign ability scores before creating the character.' : 'Complete all six Standard Array assignments before creating the character.');
  else if (document.abilityScores.method === 'dice-rolling') for (const ability of ABILITIES) if (!isValidRolledBase(document.abilityScores.base[ability])) errors.push(`Rolled ${abilityLabel(ability)} base score must be between 3 and 18.`);
  if (document.inventory === undefined) errors.push('Choose starting equipment before creating the character.');
  if (sources.species === undefined) errors.push('Species source is unavailable.'); if (sources.class === undefined) errors.push('Class source is unavailable.'); if (sources.background === undefined) errors.push('Background source is unavailable.');
  if (errors.length > 0 || document.ruleset === null || document.abilityScores === undefined) return errors;
  const snapshot: SourceSnapshot = { owner: 'foundryvtt', repo: 'dnd5e', branch: document.foundry.sourceBranch, commit: document.foundry.sourceCommit, systemVersion: document.foundry.systemVersion };
  let restoredSpeciesConfiguration: SpeciesConfiguration | undefined;
  let restoredClassConfiguration: ClassConfiguration | undefined;
  if (sources.species !== undefined && document.origin !== undefined) {
    const summary = { ...sources.species, source: { ...sources.species.source, identifier: sources.species.source.identifier ?? document.origin.identifier } };
    const built = buildSpeciesConfiguration(summary, snapshot, 1, sources.configuration);
    const source = { origin: document.origin, summary, grants: built.grants, choices: built.choices, spellChoices: built.spellChoices };
    const restored = document.speciesConfiguration === undefined ? built : restoreSpeciesConfiguration(document.speciesConfiguration, source);
    restoredSpeciesConfiguration = restored;
    errors.push(...validateSpeciesConfiguration(restored, { ...source, snapshot }));
  }
  if (sources.class !== undefined && document.classProgressions?.length === 1) {
    const progression = document.classProgressions[0];
    try {
      const built = buildClassConfiguration(sources.class, snapshot, progression.targetLevel);
      const restored = restoreClassConfiguration(progression, { class: progression.class, summary: sources.class, configuration: built, snapshot });
      restoredClassConfiguration = restored;
      errors.push(...validateClassConfiguration(restored, { class: progression.class, summary: sources.class, configuration: built, snapshot }));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'Unable to validate class configuration.');
    }
    const expertiseProficiencies = restoredClassConfiguration === undefined
      ? []
      : collectExpertiseProficiencies({ classSummary: sources.class, classConfiguration: restoredClassConfiguration, background: sources.background, speciesSummary: sources.species, speciesConfiguration: restoredSpeciesConfiguration });
    const expertiseAdvancements = sources.class.advancements.filter((advancement) => {
      const configuration = isRecord(advancement.raw.configuration) ? advancement.raw.configuration : undefined;
      return advancement.type === 'Trait' && advancement.level <= progression.targetLevel && (advancement.classRestriction === undefined || advancement.classRestriction === 'primary') && configuration?.mode === 'expertise';
    });
    for (const advancement of expertiseAdvancements) {
      const configuration = isRecord(advancement.raw.configuration) ? advancement.raw.configuration : undefined;
      const expected = configuration === undefined ? undefined : typeof configuration.choices === 'number' ? configuration.choices : Array.isArray(configuration.choices) && isRecord(configuration.choices[0]) && typeof configuration.choices[0].count === 'number' ? configuration.choices[0].count : isRecord(configuration.choices) && isRecord(configuration.choices['1']) && typeof configuration.choices['1'].count === 'number' ? configuration.choices['1'].count : undefined;
      const selection = (restoredClassConfiguration?.selections ?? progression.selections).find((candidate): candidate is Extract<ClassAdvancementSelection, { kind: 'expertise' }> => candidate.kind === 'expertise' && candidate.advancementId === advancement.id);
      if (selection === undefined) {
        if (expected !== undefined) errors.push(`Choose exactly ${expected} expertise skill${expected === 1 ? '' : 's'}.`);
        continue;
      }
      if (expected !== undefined && selection.selected.length !== expected) errors.push(`Choose exactly ${expected} expertise skill${expected === 1 ? '' : 's'}.`);
      errors.push(...validateExpertiseSelections(selection.selected, getExpertisePool(advancement), expertiseProficiencies, (value) => selectorLabel(value, sources.configuration)));
    }
  }
  if (document.ruleset === '2024' && sources.background !== undefined) {
    const progression = document.classProgressions?.[0];
    const preBackground = calculateAbilityScores(document.abilityScores, sumAbilityBonuses(collectAbilityBonuses(sources.species!, sources.class!, progression, undefined)));
    const preBackgroundScores = Object.fromEntries(ABILITIES.map((ability) => [ability, preBackground[ability].final])) as Record<Ability, number>;
    const ability = buildBackgroundAbilityConfiguration(sources.background); if (ability.kind === 'choice') { if (document.backgroundChoices?.abilityScores === undefined) errors.push('Choose a background ability allocation before creating the character.'); else errors.push(...validateBackgroundAbilitySelection(ability, document.backgroundChoices.abilityScores, preBackgroundScores)); } else if (ability.kind === 'unsupported') errors.push(ability.reason);
    const feat = buildGrantedFeatConfiguration(sources.background.grantedFeat); if (feat.kind === 'unsupported') errors.push(feat.reason); else if (feat.kind === 'choice') errors.push(...validateGrantedFeatConfiguration(restoreGrantedFeatConfiguration(feat, document.backgroundChoices?.grantedFeat)));
  }
  if (sources.background !== undefined) {
    const required = sources.background.languageChoices.reduce((total, choice) => total + choice.count, 0);
    const allowed = new Set(getBackgroundLanguageOptions(sources.background, sources.configuration).map((option) => languageSelectorKey(option.value, sources.configuration!)));
    const fixed = new Set(sources.background.languages.map((value) => languageSelectorKey(value, sources.configuration!))); fixed.add('common');
    const selected = document.backgroundChoices?.languages ?? [];
    const keys = selected.map((value) => languageSelectorKey(value, sources.configuration!));
    if (keys.length !== required) errors.push(`Choose exactly ${required} background language${required === 1 ? '' : 's'}.`);
    if (new Set(keys).size !== keys.length) errors.push('Background languages must be unique.');
    if (keys.some((key) => fixed.has(key) || !allowed.has(key))) errors.push('Saved background language selection is not allowed by the current source.');
  }
  const known = new Set<string>([
    ...(sources.class?.proficiencies?.languages ?? []),
    ...(sources.background?.languages ?? []),
  ].map((value) => languageSelectorKey(value, sources.configuration!)));
  known.add('common');
  const targetLevel = document.classProgressions?.[0]?.targetLevel ?? 1;
  for (const advancement of sources.species?.advancements ?? []) if (advancement.level <= targetLevel) {
    const configured = advancement.raw.configuration;
    if (isRecord(configured) && Array.isArray(configured.grants)) for (const value of configured.grants) if (typeof value === 'string' && value.startsWith('languages:')) known.add(languageSelectorKey(value, sources.configuration!));
  }
  let duplicateLanguage = false;
  const addSelectedLanguage = (value: string): void => {
    if (!value.startsWith('languages:')) return;
    const key = languageSelectorKey(value, sources.configuration!);
    if (known.has(key)) duplicateLanguage = true;
    known.add(key);
  };
  for (const value of getCurrentLevelSavedLanguageChoices(document, sources)) addSelectedLanguage(value);
  for (const value of document.backgroundChoices?.languages ?? []) addSelectedLanguage(value);
  if (duplicateLanguage) errors.push('Language choices must be unique across species, class, and background.');
  errors.push(...validateAbilityScores(document.abilityScores)); return [...new Set(errors)];
}
