import { describe, expect, it } from 'vitest';
import { normalizeSupportedEffectChange } from '../src/foundry-effect-compatibility';

describe('official Foundry Active Effect compatibility', () => {
  it.each(['6.0.0', '6.0.6'])('normalizes reviewed tuple shims for %s', (version) => {
    expect(normalizeSupportedEffectChange({ key: 'system.attributes.senses.darkvision', type: 'upgrade', value: 60 }, version)).toMatchObject({ supported: true, original: { key: 'system.attributes.senses.darkvision', type: 'upgrade', value: 60 }, normalized: { key: 'system.attributes.senses.ranges.darkvision', type: 'upgrade', value: 60 } });
    expect(normalizeSupportedEffectChange({ key: 'system.bonuses.rwak.attack', type: 'add', value: '+2' }, version)).toMatchObject({ supported: true, normalized: { key: 'system.rolls.attack.rwak.bonus', type: 'add', value: '+2' } });
    expect(normalizeSupportedEffectChange({ key: 'system.skills.arc.bonuses.check', type: 'add', value: '+1' }, version)).toMatchObject({ supported: true, normalized: { key: 'system.skills.arc.roll.bonus', type: 'add', value: '+1' } });
  });

  it('overrides the full initiative tuple and preserves the source key', () => {
    expect(normalizeSupportedEffectChange({ key: 'flags.dnd5e.initiativeAdv', type: 'upgrade', value: 5 }, '6.0.6')).toEqual({ supported: true, original: { key: 'flags.dnd5e.initiativeAdv', type: 'upgrade', value: 5 }, normalized: { key: 'system.attributes.init.roll.mode', type: 'add', value: 1 } });
  });

  it('rejects malformed tuples and unknown source versions', () => {
    expect(normalizeSupportedEffectChange({ key: 4 }, '6.0.0').supported).toBe(false);
    expect(normalizeSupportedEffectChange({ key: 'system.attributes.senses.darkvision', type: 'upgrade', value: 60 }, '6.1.0')).toMatchObject({ supported: false, diagnostic: expect.stringContaining('6.1.0') });
  });
});
