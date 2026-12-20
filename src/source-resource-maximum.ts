import type { AbilityScoreResults } from './ability-scores';
import { calculateAbilityScores, collectAbilityBonuses, sumAbilityBonuses } from './ability-scores';
import type { BackgroundSourceSummary, ClassScaleValueSummary, ClassSourceSummary, SpeciesScaleValueSummary, SpeciesSourceSummary } from './character-sources';
import type { CharacterDocument } from './character-model';
import { resolveFeatureScaleLookup } from './feature-damage-resolver';
import { getEligibleClassScales } from './class-feature-eligibility';
import { proficiencyBonusForLevel } from './proficiency-bonus';
import { totalCharacterLevel } from './species-feature-eligibility';
import { evaluateDeterministicFormula, isDeterministicFormulaSyntax } from './foundry-deterministic-formula';

export interface SourceResourceMaximumContext {
  classIdentifier?: string;
  classLevel?: number;
  proficiencyBonus?: number;
  abilities?: AbilityScoreResults;
  classScales?: ClassScaleValueSummary[];
  speciesIdentifier?: string;
  speciesScales?: SpeciesScaleValueSummary[];
  itemUses?: { current: number; maximum: number };
}

export function sourceResourceMaximumContext(document: CharacterDocument, sources: { class?: ClassSourceSummary; species?: SpeciesSourceSummary; background?: BackgroundSourceSummary }): SourceResourceMaximumContext {
  const classSummary = sources.class;
  const species = sources.species;
  const background = sources.background;
  const progression = document.classProgressions?.find((entry) => entry.class.sourcePath === classSummary?.source.sourcePath);
  const characterLevel = totalCharacterLevel(document);
  const abilities = document.abilityScores !== undefined && classSummary !== undefined && species !== undefined && background !== undefined
    ? calculateAbilityScores(document.abilityScores, sumAbilityBonuses(collectAbilityBonuses(species, classSummary, progression, background, document.backgroundChoices?.abilityScores)))
    : undefined;
  const proficiencyBonus = characterLevel === undefined ? undefined : proficiencyBonusForLevel(characterLevel);
  return {
    ...(classSummary === undefined ? {} : { classIdentifier: classSummary.source.identifier }),
    ...(progression === undefined ? {} : { classLevel: progression.targetLevel }),
    ...(proficiencyBonus === undefined ? {} : { proficiencyBonus }),
    ...(abilities === undefined ? {} : { abilities }),
    classScales: getEligibleClassScales(document, classSummary),
    ...(species === undefined ? {} : { speciesIdentifier: species.source.identifier, speciesScales: species.scales ?? [] }),
  };
}

/** Resolve Foundry's deterministic numeric uses.max formulas without executing source text. */
export function resolveSourceResourceMaximum(raw: string | number | undefined, context: SourceResourceMaximumContext): { value?: number; diagnostic?: string } {
  if (typeof raw === 'number') return Number.isFinite(raw) ? { value: raw } : { diagnostic: 'Resource maximum is not finite.' };
  if (raw === undefined || raw.trim().length === 0) return { diagnostic: 'Resource maximum is empty.' };
  const result = evaluateDeterministicFormula(raw.trim(), (path) => isAllowedReference(path) ? resolveReference(path, context) : undefined);
  return result.value === undefined ? { diagnostic: `Unsupported or unresolved resource maximum ${raw}.` } : { value: result.value };
}

/** Check whether a source maximum can be displayed as a supported deterministic formula before its actor context is available. */
export function isSupportedSourceResourceMaximumSyntax(raw: string | number | undefined): boolean {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0;
  if (typeof raw !== 'string' || raw.length === 0 || raw !== raw.trim()) return false;
  return isDeterministicFormulaSyntax(raw, isAllowedReference);
}

function isAllowedReference(path: string): boolean {
  return path === 'prof' || /^abilities\.(str|dex|con|int|wis|cha)\.mod$/.test(path)
    || /^classes\.[a-z0-9-]+\.levels$/i.test(path)
    || /^item\.uses\.(value|max|spent)$/.test(path)
    || /^scale\.[a-z0-9-]+\.[a-z0-9-]+$/i.test(path);
}

function resolveReference(path: string, context: SourceResourceMaximumContext): number | undefined {
  if (path === 'prof') return context.proficiencyBonus;
  const ability = /^abilities\.(str|dex|con|int|wis|cha)\.mod$/.exec(path)?.[1] as keyof NonNullable<SourceResourceMaximumContext['abilities']> | undefined;
  if (ability !== undefined) return context.abilities?.[ability].modifier;
  const classLevel = /^classes\.([a-z0-9-]+)\.levels$/i.exec(path);
  if (classLevel !== null) return classLevel[1] === context.classIdentifier ? context.classLevel : undefined;
  if (path === 'item.uses.value') return context.itemUses?.current;
  if (path === 'item.uses.max') return context.itemUses?.maximum;
  if (path === 'item.uses.spent') return context.itemUses === undefined ? undefined : context.itemUses.maximum - context.itemUses.current;
  const scale = resolveFeatureScaleLookup(`@${path}`, {
    classIdentifier: context.classIdentifier,
    targetLevel: context.classLevel ?? 0,
    scales: context.classScales,
    speciesIdentifier: context.speciesIdentifier,
    speciesScales: context.speciesScales,
  }).value;
  return scale?.type === 'number' ? scale.value : undefined;
}
