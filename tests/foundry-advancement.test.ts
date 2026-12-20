import { describe, expect, it } from 'vitest';
import { readFoundryAdvancement } from '../src/foundry-advancement';

const provenance = { sourcePath: 'packs/_source/classes/test.yml', ruleset: '2024' as const, parentChoice: { key: 'class:grant', value: 'Compendium.dnd5e.classfeatures.Item.feature' } };

describe('Foundry advancement reader', () => {
  it('normalizes legacy and canonical ItemChoice pool and count encodings', () => {
    const old = readFoundryAdvancement({ _id: 'choice', type: 'ItemChoice', level: 1, configuration: { choices: { 1: 2, 5: 1 }, pool: ['Compendium.dnd5e.feats.Item.a'] } }, provenance);
    const current = readFoundryAdvancement({ _id: 'choice', type: 'ItemChoice', level: 1, configuration: { choices: { 1: { count: 2 }, 5: { count: 1 } }, pool: [{ uuid: 'Compendium.dnd5e.feats.Item.a', sort: 0 }] } }, provenance);
    expect(old).toMatchObject({ supported: true, id: 'choice', provenance, configuration: { choices: { 1: { count: 2 }, 5: { count: 1 } }, pool: [{ uuid: 'Compendium.dnd5e.feats.Item.a' }] } });
    expect(old.supported && current.supported ? old.configuration.choices : undefined).toEqual(current.supported ? current.configuration.choices : undefined);
    expect(old.supported && current.supported ? (old.configuration.pool as Array<{ uuid: string }>).map((item) => item.uuid) : undefined).toEqual(current.supported ? (current.configuration.pool as Array<{ uuid: string }>).map((item) => item.uuid) : undefined);
  });

  it('reads string and object ItemGrant UUIDs and preserves raw identity', () => {
    for (const items of [['Compendium.dnd5e.feats.Item.a'], [{ uuid: 'Compendium.dnd5e.feats.Item.a', optional: false }]]) {
      const result = readFoundryAdvancement({ _id: 'grant', type: 'ItemGrant', level: 2, classRestriction: 'primary', configuration: { items } }, provenance);
      expect(result).toMatchObject({ supported: true, id: 'grant', level: 2, classRestriction: 'primary', raw: { _id: 'grant' }, provenance });
    }
  });

  it('preserves Trait mode and choice fields and migrates ScaleValue numeric alias', () => {
    expect(readFoundryAdvancement({ _id: 'trait', type: 'Trait', configuration: { mode: 'expertise', grants: ['skills:arc'], choices: [{ count: 1, pool: ['skills:arc'] }] } }, provenance)).toMatchObject({ supported: true, configuration: { mode: 'expertise' } });
    expect(readFoundryAdvancement({ _id: 'scale', type: 'ScaleValue', level: 3, configuration: { identifier: 'rage', type: 'numeric', scale: { 1: { value: 2 }, 3: { value: 3 } } } }, provenance)).toMatchObject({ supported: true, configuration: { type: 'number' }, level: 3 });
  });

  it.each([
    [{ _id: 'bad-level', type: 'ItemGrant', level: -1, configuration: {} }, 'bad-level'],
    [{ _id: 'bad-count', type: 'ItemChoice', configuration: { choices: { 1: { count: -1 } } } }, 'bad-count'],
    [{ _id: 'bad-pool', type: 'ItemChoice', configuration: { pool: [7] } }, 'bad-pool'],
    [{ _id: 'bad-uuid', type: 'ItemGrant', configuration: { items: [{ uuid: '' }] } }, 'bad-uuid'],
    [{ _id: 'unknown', type: 'FutureChoice', configuration: {} }, 'unsupported type'],
  ])('reports malformed or unknown records with source identity', (raw, expected) => {
    const result = readFoundryAdvancement(raw, provenance);
    expect(result.supported).toBe(false);
    if (!result.supported) expect(result.diagnostic).toContain(expected);
    if (!result.supported) expect(result.diagnostic).toContain(provenance.sourcePath);
  });
});
