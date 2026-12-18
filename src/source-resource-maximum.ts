import type { AbilityScoreResults } from './ability-scores';
import { calculateAbilityScores, collectAbilityBonuses, sumAbilityBonuses } from './ability-scores';
import type { BackgroundSourceSummary, ClassScaleValueSummary, ClassSourceSummary, SpeciesScaleValueSummary, SpeciesSourceSummary } from './character-sources';
import type { CharacterDocument } from './character-model';
import { resolveFeatureScaleLookup } from './feature-damage-resolver';
import { getEligibleClassScales } from './class-feature-eligibility';
import { proficiencyBonusForLevel } from './proficiency-bonus';
import { totalCharacterLevel } from './species-feature-eligibility';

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
  const formula = raw.trim().replace(/@([A-Za-z0-9_.-]+)/g, (reference, path: string) => {
    const value = resolveReference(path, context);
    return value === undefined ? reference : String(value);
  });
  if (/@[A-Za-z0-9_.-]+/.test(formula)) return { diagnostic: `Unsupported or unresolved resource maximum ${raw}.` };
  const value = evaluateNumericFormula(formula);
  return value === undefined || !Number.isFinite(value) ? { diagnostic: `Unsupported or unresolved resource maximum ${raw}.` } : { value };
}

/** Check whether a source maximum can be displayed as a supported deterministic formula before its actor context is available. */
export function isSupportedSourceResourceMaximumSyntax(raw: string | number | undefined): boolean {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0;
  if (typeof raw !== 'string' || raw.length === 0 || raw !== raw.trim()) return false;
  let invalidReference = false;
  const substituted = raw.replace(/@([A-Za-z0-9_.-]+)/g, (_match, path: string) => {
    if (path !== 'prof' && !/^abilities\.(str|dex|con|int|wis|cha)\.mod$/.test(path)
      && !/^classes\.[a-z0-9-]+\.levels$/i.test(path)
      && !/^item\.uses\.(value|max|spent)$/.test(path)
      && !/^scale\.[a-z0-9-]+\.[a-z0-9-]+$/i.test(path)) invalidReference = true;
    return '1';
  });
  if (invalidReference || substituted.includes('@')) return false;
  const value = evaluateNumericFormula(substituted);
  return value !== undefined && Number.isFinite(value);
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

function evaluateNumericFormula(formula: string): number | undefined {
  const tokens = formula.match(/\s*(?:\d+(?:\.\d+)?|[A-Za-z]+|\*\*|[()+\-*/%,])\s*/g);
  if (tokens === null || tokens.join('').trim() !== formula) return undefined;
  const values = tokens.map((token) => token.trim()).filter(Boolean);
  let index = 0;
  const expression = (minimumPrecedence = 0): number | undefined => {
    let left = primary();
    if (left === undefined) return undefined;
    while (index < values.length) {
      const operator = values[index]!;
      const precedence = operator === '+' || operator === '-' ? 1 : operator === '*' || operator === '/' || operator === '%' ? 2 : operator === '**' ? 3 : 0;
      if (precedence < minimumPrecedence || precedence === 0) break;
      index += 1;
      const right = expression(precedence + (operator === '**' ? 0 : 1));
      if (right === undefined || (operator === '/' || operator === '%') && right === 0) return undefined;
      left = operator === '+' ? left + right : operator === '-' ? left - right : operator === '*' ? left * right : operator === '/' ? left / right : operator === '%' ? left % right : left ** right;
      if (!Number.isFinite(left)) return undefined;
    }
    return left;
  };
  const primary = (): number | undefined => {
    const token = values[index++];
    if (token === undefined) return undefined;
    if (token === '+' || token === '-') { const value = primary(); return value === undefined ? undefined : token === '-' ? -value : value; }
    if (token === '(') { const value = expression(); if (values[index++] !== ')') return undefined; return value; }
    if (/^\d/.test(token)) return Number(token);
    const functions: Record<string, (...arguments_: number[]) => number> = {
      abs: Math.abs, ceil: Math.ceil, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round,
    };
    const fn = functions[token.toLowerCase()];
    if (fn === undefined || values[index++] !== '(') return undefined;
    const arguments_: number[] = [];
    while (index < values.length && values[index] !== ')') {
      const argument = expression();
      if (argument === undefined) return undefined;
      arguments_.push(argument);
      if (values[index] === ',') index += 1;
      else if (values[index] !== ')') return undefined;
    }
    if (arguments_.length === 0 || values[index++] !== ')') return undefined;
    const result = fn(...arguments_);
    return Number.isFinite(result) ? result : undefined;
  };
  const result = expression();
  return result !== undefined && index === values.length ? result : undefined;
}
