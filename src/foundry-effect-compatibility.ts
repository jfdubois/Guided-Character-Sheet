export interface EffectChangeTuple { key: string; type: unknown; value: unknown; }
export type EffectNormalization =
  | { supported: true; original: EffectChangeTuple; normalized: EffectChangeTuple }
  | { supported: false; original?: EffectChangeTuple; diagnostic: string };

const SUPPORTED_VERSIONS = new Set(['6.0.0', '6.0.6']);
const FIXED_SHIMS: Readonly<Record<string, string>> = {
  'system.attributes.senses.darkvision': 'system.attributes.senses.ranges.darkvision',
  'system.bonuses.rwak.attack': 'system.rolls.attack.rwak.bonus',
};

/** Narrow copy of the consumed official ActiveEffect5e shims; never loads upstream code.
 * 6.0.0: external/foundryvtt/dnd5e/module/documents/active-effect.mjs @ 7df9c03977619338725b607eae2fe4efda664028
 * 6.0.6: https://github.com/foundryvtt/dnd5e/blob/28f35531021bb07609c79c4cbbb9b7e7c2744bf9/module/documents/active-effect.mjs
 */
export function normalizeSupportedEffectChange(change: unknown, systemVersion: string): EffectNormalization {
  if (typeof systemVersion !== 'string' || !SUPPORTED_VERSIONS.has(systemVersion)) return { supported: false, diagnostic: `Unsupported dnd5e system version for Active Effect compatibility: ${String(systemVersion)}.` };
  if (typeof change !== 'object' || change === null || Array.isArray(change) || typeof (change as Record<string, unknown>).key !== 'string') return { supported: false, diagnostic: 'Malformed Active Effect change tuple.' };
  const record = change as Record<string, unknown>;
  const original: EffectChangeTuple = { key: record.key as string, type: record.type, value: record.value };
  const path = FIXED_SHIMS[original.key];
  if (path !== undefined) return { supported: true, original, normalized: { ...original, key: path } };
  if (original.key === 'flags.dnd5e.initiativeAdv') return { supported: true, original, normalized: { key: 'system.attributes.init.roll.mode', type: 'add', value: 1 } };
  const skill = /^system\.skills\.(\w+)\.bonuses\.check$/.exec(original.key);
  if (skill !== null) return { supported: true, original, normalized: { ...original, key: `system.skills.${skill[1]}.roll.bonus` } };
  return { supported: true, original, normalized: original };
}
