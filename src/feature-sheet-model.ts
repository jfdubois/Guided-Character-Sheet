import type { CharacterDocument } from './character-model';
import type { BackgroundFeatureSummary, BackgroundSourceSummary, ClassFeatureSummary, ClassSourceSummary, GrantedFeatSourceSummary, SpeciesFeatureSummary, SpeciesSourceSummary } from './character-sources';
import type { FoundrySourceReference } from './foundry-source-catalog';
import type { FoundryActivitySummary, FoundryUsesSummary } from './foundry-activity-summary';
import type { CharacterResource } from './mutable-character-state';
import type { SheetValue } from './character-sheet-model';
import { resolveFeatureDamagePart, resolveFeatureScaleLookup } from './feature-damage-resolver';
import { resolveSourceResourceMaximum, sourceResourceMaximumContext } from './source-resource-maximum';
import { mutableRecoveryProfiles, mutableResetForRecovery } from './resource-period';
import { getEligibleSpeciesFeatures, totalCharacterLevel } from './species-feature-eligibility';
import { getEligibleClassFeatures, getEligibleClassScales } from './class-feature-eligibility';

export type FeatureSheetCategory = 'class' | 'species' | 'background' | 'feats';

export interface FeatureSheetResource {
  /** Stable mutable-state key; actions may project the same resource read-only. */
  key: string;
  current: SheetValue<number>;
  maximum: SheetValue<number | string>;
  reset: SheetValue<string>;
  state?: CharacterResource;
}

export interface FeatureSheetEntry {
  key: string;
  name: string;
  category: FeatureSheetCategory;
  level?: number;
  source: SheetValue<FoundrySourceReference>;
  origins: string[];
  description: SheetValue<string>;
  activities: FeatureSheetActivity[];
  resource?: FeatureSheetResource;
  diagnostics: string[];
}

export type FeatureSheetActivity = FoundryActivitySummary & { resource?: FeatureSheetResource; resolvedDamage?: string };

export interface FeatureSheetGroup {
  category: FeatureSheetCategory;
  label: string;
  entries: FeatureSheetEntry[];
}

export interface FeatureSheetProjection {
  groups: FeatureSheetGroup[];
  warnings: string[];
}

export interface FeatureSheetSources {
  class?: ClassSourceSummary;
  species?: SpeciesSourceSummary;
  background?: BackgroundSourceSummary;
  selectedFeatSummaries?: ReadonlyMap<string, GrantedFeatSourceSummary | null>;
}

/** Stable key for a feature-level mutable resource. */
export function featureResourceKey(sourcePath: string): string { return `feature:${sourcePath}`; }
/** Stable key for an activity-level mutable resource. */
export function featureActivityResourceKey(sourcePath: string, activityId: string): string { return `feature:${sourcePath}:activity:${activityId}`; }

export function projectFeatureSheet(document: CharacterDocument, sources: FeatureSheetSources): FeatureSheetProjection {
  const warnings: string[] = [];
  const groups: FeatureSheetGroup[] = [
    { category: 'class', label: 'Class features', entries: [] },
    { category: 'species', label: 'Species traits', entries: [] },
    { category: 'background', label: 'Background features', entries: [] },
    { category: 'feats', label: 'Feats', entries: [] },
  ];
  const entries = new Map<string, FeatureSheetEntry>();
  const classProgression = document.classProgressions?.find((progression) => progression.class.sourcePath === sources.class?.source.sourcePath);
  const resourceContext = sourceResourceMaximumContext(document, sources);
  const eligibleClassAdvancementIds = new Set((sources.class?.advancements ?? [])
    .filter((advancement) => classProgression !== undefined && advancement.level <= classProgression.targetLevel && (advancement.classRestriction === undefined || advancement.classRestriction === 'primary'))
    .map((advancement) => advancement.id));
  const eligibleClassFeatures = getEligibleClassFeatures(document, sources.class);
  const eligibleClassScales = getEligibleClassScales(document, sources.class);
  const resolveFeatureDescription = (category: FeatureSheetCategory, description: string | undefined): string | undefined => {
    if (description === undefined || category !== 'class') return description;
    const context = {
      classIdentifier: classProgression?.class.identifier ?? '',
      targetLevel: classProgression?.targetLevel ?? 0,
      scales: eligibleClassScales,
    };
    return description.replace(/\[\[lookup\s+(@scale\.[^.\s]+\.[^.\s]+)\]\]/g, (token, reference: string) => {
      const value = resolveFeatureScaleLookup(reference, context).value;
      if (value === undefined) return token;
      if (value.type === 'number' || value.type === 'cr') return String(value.value);
      if (value.type === 'dice') return `${value.number === null ? '' : value.number}d${value.faces}${value.modifiers.join('')}`;
      return `${value.value} ${value.units}`;
    });
  };
  const projectActivities = (activities: FoundryActivitySummary[] | undefined, sourcePath: string, category: FeatureSheetCategory): { activities: FeatureSheetActivity[]; diagnostics: string[] } => {
    const diagnostics: string[] = [];
    const projected = (activities ?? []).map((activity) => {
      const resolutions = (activity.damage ?? []).filter((part) => part.customFormula !== undefined).map((part) => resolveFeatureDamagePart({
        ...part,
        types: category === 'species' && scaleOwner(part.customFormula!) === sources.species?.source.identifier
          ? speciesDamageTypes(document, part.types)
          : part.types,
      }, {
        classIdentifier: classProgression?.class.identifier ?? '',
        targetLevel: scaleOwner(part.customFormula!) === sources.species?.source.identifier ? totalCharacterLevel(document) ?? 0 : classProgression?.targetLevel ?? 0,
        scales: eligibleClassScales,
        speciesIdentifier: sources.species?.source.identifier,
        speciesScales: sources.species?.scales ?? [],
      }));
      diagnostics.push(...resolutions.flatMap((resolution) => resolution.diagnostic === undefined ? [] : [resolution.diagnostic]));
      const resolvedDamage = resolutions.flatMap((resolution) => resolution.damage === undefined ? [] : [resolution.damage]).join(', ');
      return {
        ...activity,
        ...(resolvedDamage.length === 0 ? {} : { resolvedDamage }),
        resource: activity.uses === undefined ? undefined : projectResource(document, featureActivityResourceKey(sourcePath, activity.id), activity.uses, resourceContext),
      };
    });
    return { activities: projected, diagnostics };
  };
  const add = (category: FeatureSheetCategory, source: FoundrySourceReference, details: FeatureDetails, origin: string, featureLevel?: number): void => {
    const key = sourceKey(source);
    const existing = entries.get(key);
    if (existing !== undefined) {
      if (!existing.origins.includes(origin)) existing.origins.push(origin);
      const description = resolveFeatureDescription(category, details.description);
      if (description !== undefined && existing.description.kind === 'missing') existing.description = available(description);
      else if (details.descriptionUnavailableReason !== undefined && existing.description.kind === 'missing') existing.description = missing(details.descriptionUnavailableReason);
      if (details.activities !== undefined && existing.activities.length === 0) {
        const projected = projectActivities(details.activities, source.sourcePath, category);
        existing.activities = projected.activities;
        existing.diagnostics.push(...projected.diagnostics);
      }
      return;
    }
    const projected = projectActivities(details.activities, source.sourcePath, category);
    const description = resolveFeatureDescription(category, details.description);
    const entry: FeatureSheetEntry = {
      key, name: source.name, category, ...(featureLevel === undefined ? {} : { level: featureLevel }), source: available(source), origins: [origin],
      description: description === undefined ? missing(details.descriptionUnavailableReason ?? 'Feature description is unavailable.') : available(description),
      activities: projected.activities, resource: projectResource(document, featureResourceKey(source.sourcePath), details.uses, resourceContext), diagnostics: [...(details.activityDiagnostics ?? []), ...projected.diagnostics],
    };
    entries.set(key, entry);
    groups.find((group) => group.category === category)!.entries.push(entry);
  };

  if (sources.class === undefined) warnings.push('Class feature source is unavailable.');
  else for (const feature of eligibleClassFeatures) add('class', feature.source, feature, 'Class', feature.level);
  if (sources.species === undefined) warnings.push('Species feature source is unavailable.');
  else {
    for (const feature of getEligibleSpeciesFeatures(document, sources.species)) {
      warnings.push(...(feature.effectDiagnostics ?? []));
      add('species', feature.source, feature, 'Species', feature.level);
    }
  }
  if (sources.background === undefined) warnings.push('Background feature source is unavailable.');
  else {
    for (const feature of sources.background.features ?? []) add('background', feature.source, feature, 'Background');
    const grantedFeats = sources.background.grantedFeats ?? (sources.background.grantedFeat === undefined ? [] : [sources.background.grantedFeat]);
    for (const feat of grantedFeats) add('feats', feat.source, { description: feat.description }, 'Background');
    if (grantedFeats.length === 0 && sources.background.feat !== undefined) add('feats', sources.background.feat, {}, 'Background');
  }
  if (sources.background === undefined && document.backgroundChoices?.grantedFeat !== undefined) {
    const savedFeat = document.backgroundChoices.grantedFeat.feat;
    add('feats', savedFeat, { descriptionUnavailableReason: 'Feat source is unavailable.' }, 'Background');
  }
  for (const selection of classProgression?.selections ?? []) {
    if (!eligibleClassAdvancementIds.has(selection.advancementId)) continue;
    if (selection.kind === 'ability-score' && selection.feat !== undefined) addSelectedFeat(selection.feat, 'Class');
    if (selection.kind === 'item') for (const selected of selection.selected) if (selected.type === 'feat') addSelectedFeat(selected, 'Class');
  }
  groups.forEach((group) => group.entries.sort((left, right) => left.source.kind === 'available' && right.source.kind === 'available' ? left.source.value.sourcePath.localeCompare(right.source.value.sourcePath) || left.name.localeCompare(right.name) : left.name.localeCompare(right.name)));
  return { groups, warnings };

  function addSelectedFeat(source: FoundrySourceReference, origin: string): void {
    const summary = sources.selectedFeatSummaries?.get(sourceKey(source));
    add('feats', summary?.source ?? source, { description: summary?.description, ...(summary === null ? { descriptionUnavailableReason: 'Feat source is unavailable.' } : {}) }, origin);
  }
}

interface FeatureDetails { description?: string; descriptionUnavailableReason?: string; activities?: FoundryActivitySummary[]; activityDiagnostics?: string[]; uses?: FoundryUsesSummary; }

function speciesDamageTypes(document: CharacterDocument, inherited: string[]): string[] {
  const selected = document.speciesConfiguration?.choices.flatMap((choice) => choice.selected).find((value) => value.startsWith('dr:'))?.slice(3);
  if (selected === undefined) return inherited;
  const matching = inherited.filter((type) => type.toLowerCase() === selected.toLowerCase());
  return matching.length === 0 ? inherited : matching;
}

function scaleOwner(formula: string): string | undefined {
  return /^@scale\.([^\.\s]+)\./.exec(formula)?.[1];
}

function projectResource(document: CharacterDocument, key: string, uses: FoundryUsesSummary | undefined, context: ReturnType<typeof sourceResourceMaximumContext>): FeatureSheetResource | undefined {
  if (uses?.maximum === undefined) return undefined;
  const resource = document.mutable?.resources.find((candidate) => candidate.key === key);
  const resolved = resolveSourceResourceMaximum(uses.maximum, context);
  if (resolved.value === 0) return undefined;
  const sourceMaximum = resolved.value !== undefined && Number.isInteger(resolved.value) && resolved.value >= 0
    ? available(resolved.value)
    : missing<number | string>(resolved.diagnostic ?? 'Source resource maximum must be a non-negative integer.');
  const maximum = resource !== undefined
    ? available(resource.maximum)
    : sourceMaximum;
  const initialState = resource ?? (sourceMaximum.kind === 'available' && typeof sourceMaximum.value === 'number'
    ? { key, current: sourceMaximum.value, maximum: sourceMaximum.value, reset: mutableResetForRecovery(uses.recovery) ?? 'none', ...(mutableRecoveryProfiles(uses).length === 0 ? {} : { recovery: mutableRecoveryProfiles(uses) }) }
    : undefined);
  return {
    key,
    current: initialState === undefined ? missing('Current resource value is unavailable.') : available(initialState.current),
    maximum,
    reset: recoverySummary(uses),
    ...(initialState === undefined ? {} : { state: initialState }),
  };
}

function recoverySummary(uses: FoundryUsesSummary): SheetValue<string> {
  if (uses.recovery.length === 0) return missing('Recovery period is not specified by the source.');
  return available(uses.recovery.map(({ period }) => ({ sr: 'Short rest', shortRest: 'Short rest', lr: 'Long rest', longRest: 'Long rest', dawn: 'Dawn', recharge: 'Recharge' } as Record<string, string>)[period] ?? period.replace(/([A-Z])/g, ' $1').replace(/-/g, ' ').replace(/^./, (letter) => letter.toLocaleUpperCase())).join(', '));
}

function sourceKey(source: FoundrySourceReference): string { return `${source.sourcePath}:${source.pack}:${source.type}:${source.id}`; }
function available<T>(value: T): SheetValue<T> { return { kind: 'available', value }; }
function missing<T>(reason: string): SheetValue<T> { return { kind: 'missing', reason }; }

export type { ClassFeatureSummary, SpeciesFeatureSummary, BackgroundFeatureSummary };
