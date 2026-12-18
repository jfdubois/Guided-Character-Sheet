import type { CharacterDocument } from './character-model';
import type { BackgroundSourceSummary, ClassSourceSummary, SpeciesSourceSummary } from './character-sources';
import { getEligibleClassFeatures } from './class-feature-eligibility';
import { getEligibleSpeciesFeatures } from './species-feature-eligibility';
import type { CharacterResource } from './mutable-character-state';
import { mutableRecoveryProfiles, mutableResetForRecovery, unsupportedRecoveryProfile } from './resource-period';
import { resolveSourceResourceMaximum, sourceResourceMaximumContext } from './source-resource-maximum';
import type { FoundryUsesSummary } from './foundry-activity-summary';

/** Rebuild source-backed limited feature resources for the effective class level. */
export function projectLevelResources(document: CharacterDocument, classSummary: ClassSourceSummary, species: SpeciesSourceSummary, background: BackgroundSourceSummary): { resources: CharacterResource[]; diagnostics: string[] } {
  const progression = document.classProgressions?.find((entry) => entry.class.sourcePath === classSummary.source.sourcePath);
  if (progression === undefined) return { resources: [], diagnostics: [`Class progression ${classSummary.source.sourcePath} is unavailable for resource projection.`] };
  const context = sourceResourceMaximumContext(document, { class: classSummary, species, background });
  const resources = new Map<string, CharacterResource>();
  const diagnostics: string[] = [];
  const add = (key: string, uses: FoundryUsesSummary | undefined): void => {
    if (uses?.maximum === undefined) return;
    const recoveryError = unsupportedRecoveryProfile(uses);
    if (recoveryError !== undefined) { diagnostics.push(`${key}: ${recoveryError}.`); return; }
    const resolved = resolveSourceResourceMaximum(uses.maximum, context);
    const maximum = resolved.value;
    if (maximum === undefined || !Number.isInteger(maximum) || maximum < 0) { diagnostics.push(`${key}: ${resolved.diagnostic ?? 'source maximum must resolve to a non-negative integer.'}`); return; }
    if (maximum === 0) return;
    const reset = mutableResetForRecovery(uses.recovery) ?? 'none';
    const recovery = mutableRecoveryProfiles(uses);
    resources.set(key, { key, current: maximum, maximum, reset, ...(recovery.length === 0 ? {} : { recovery }) });
  };
  const feature = (sourcePath: string, uses: FoundryUsesSummary | undefined, activities: Array<{ id: string; uses?: FoundryUsesSummary }> | undefined): void => {
    add(`feature:${sourcePath}`, uses);
    for (const activity of activities ?? []) if (activity.uses !== undefined && activity.uses.recovery.length > 0) add(`feature:${sourcePath}:activity:${activity.id}`, activity.uses);
  };
  for (const entry of getEligibleClassFeatures(document, classSummary)) feature(entry.source.sourcePath, entry.uses, entry.activities);
  for (const entry of getEligibleSpeciesFeatures(document, species)) feature(entry.source.sourcePath, entry.uses, entry.activities);
  for (const entry of background.features) feature(entry.source.sourcePath, entry.uses, entry.activities);
  return { resources: [...resources.values()], diagnostics };
}
