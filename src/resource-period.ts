import type { FoundryUsesSummary } from './foundry-activity-summary';
import { isSupportedSourceResourceMaximumSyntax } from './source-resource-maximum';

export type MutableReset = 'none' | 'short-rest' | 'long-rest';
export interface MutableRecoveryProfile {
  /** Known rest periods are normalized; other Foundry periods are preserved verbatim. */
  period: string;
  type: string;
  formula?: string;
}

/** Normalize only recovery periods supported by the pinned Foundry source. */
export function mutableResetForPeriod(period: string): MutableReset | undefined {
  if (period === 'sr' || period === 'shortRest' || period === 'short-rest') return 'short-rest';
  if (period === 'lr' || period === 'longRest' || period === 'long-rest') return 'long-rest';
  if (period === 'none') return 'none';
  return undefined;
}

export function mutableResetForRecovery(recovery: Array<{ period: string }>): MutableReset | undefined {
  if (recovery.length === 0) return 'none';
  const values = recovery.map((entry) => mutableResetForPeriod(entry.period));
  return values.some((value) => value === undefined) ? undefined : values.find((value) => value !== 'none') ?? 'none';
}

/** Return a rest reset only when source uses can represent a mutable resource. */
export function recoverableResetForUses(uses: FoundryUsesSummary | undefined): Exclude<MutableReset, 'none'> | undefined {
  if (uses === undefined || !isSupportedSourceResourceMaximumSyntax(uses.maximum)) return undefined;
  const reset = mutableResetForRecovery(uses.recovery);
  return reset === 'short-rest' || reset === 'long-rest' ? reset : undefined;
}

/** Preserve supported Foundry recovery profiles without evaluating arbitrary formulas. */
export function mutableRecoveryProfiles(uses: FoundryUsesSummary | undefined): MutableRecoveryProfile[] {
  if (uses === undefined) return [];
  return uses.recovery.flatMap((entry): MutableRecoveryProfile[] => {
    const normalized = mutableResetForPeriod(entry.period);
    const period = normalized === 'short-rest' || normalized === 'long-rest' ? normalized : entry.period;
    const type = entry.type ?? 'recoverAll';
    return [{ period, type: type === 'recoverAll' ? 'recover-all' : type === 'loseAll' ? 'lose-all' : type, ...(typeof entry.formula === 'string' ? { formula: entry.formula } : {}) }];
  });
}

/** Reject recovery instructions the current rest controls cannot apply. */
export function unsupportedRecoveryProfile(uses: FoundryUsesSummary): string | undefined {
  for (const entry of uses.recovery) {
    if (mutableResetForPeriod(entry.period) === undefined) return `unsupported recovery period ${entry.period}`;
    const type = entry.type ?? 'recoverAll';
    if (type === 'recoverAll' || type === 'loseAll') continue;
    if (type === 'formula' && typeof entry.formula === 'string' && /^[1-9]\d*$/.test(entry.formula)) continue;
    return `unsupported recovery profile ${JSON.stringify(entry)}`;
  }
  return undefined;
}
