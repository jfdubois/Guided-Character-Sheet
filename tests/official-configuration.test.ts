import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseOfficialMetadata } from '../src/source-metadata';
import { createOfficialConfigurationContext } from '../src/official-configuration';

const commit = 'a'.repeat(40);
function metadata(overrides: { skills?: unknown; languages?: unknown; currencies?: unknown; localization?: unknown; packs?: unknown; sourceCommit?: string; version?: string } = {}) {
  const config = `DND5E.skills = ${JSON.stringify(overrides.skills ?? { acr: { label: 'DND5E.SkillAcr', ability: 'dex' }, arc: { label: 'Acrobatics', ability: 'int' } })}; DND5E.languages = ${JSON.stringify(overrides.languages ?? { standard: { label: 'DND5E.Standard', children: { common: 'DND5E.Common' } }, primordial: { label: 'DND5E.Primordial', children: { aquan: 'DND5E.Aquan' } } })}; DND5E.currencies = ${JSON.stringify(overrides.currencies ?? { pp: { label: 'Platinum', conversion: 0.1 }, gp: { label: 'Gold', conversion: 1 }, ep: { label: 'Electrum', conversion: 2 }, sp: { label: 'Silver', conversion: 10 }, cp: { label: 'Copper', conversion: 100 } })}; DND5E.defaultCurrency = 'gp';`;
  const system = JSON.stringify({ id: 'dnd5e', version: overrides.version ?? '6.0.0', packs: overrides.packs ?? [{ name: 'classes', path: 'packs/classes', type: 'Item' }] });
  return parseOfficialMetadata({ systemJson: system, localizationJson: JSON.stringify(overrides.localization ?? { DND5E: { SkillAcr: 'Acrobatics', Standard: 'Standard', Common: 'Common', Primordial: 'Primordial', Aquan: 'Aquan' }, Acrobatics: 'Flat wins', Platinum: 'Platinum', Gold: 'Gold', Electrum: 'Electrum', Silver: 'Silver', Copper: 'Copper' }), configSource: config, licenseText: 'Synthetic license.', sourceCommit: overrides.sourceCommit ?? commit });
}
const snapshot = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', commit, systemVersion: '6.0.0' };

describe('official configuration context', () => {
  it('normalizes official skill labels, language hierarchy, currency units, and pack declarations', () => {
    const context = createOfficialConfigurationContext(metadata(), snapshot);
    expect(context.skills).toEqual([{ id: 'acr', label: 'Acrobatics', ability: 'dex' }, { id: 'arc', label: 'Flat wins', ability: 'int' }]);
    expect(context.languages.map(({ id, category, path }) => ({ id, category, path }))).toEqual([
      { id: 'common', category: 'standard', path: ['standard', 'common'] },
      { id: 'aquan', category: 'primordial', path: ['primordial', 'aquan'] },
    ]);
    expect(context.currencies).toEqual({ pp: { label: 'Platinum', copperValue: 1000 }, gp: { label: 'Gold', copperValue: 100 }, ep: { label: 'Electrum', copperValue: 50 }, sp: { label: 'Silver', copperValue: 10 }, cp: { label: 'Copper', copperValue: 1 } });
    expect(context.packs).toEqual([{ name: 'classes', path: 'packs/classes', type: 'Item' }]);
    expect(context.snapshot).toEqual(snapshot);
  });

  it('diagnoses unresolved localization, malformed config, and unknown language values without guessing labels', () => {
    const context = createOfficialConfigurationContext(metadata({ skills: { xyz: { label: 'DND5E.Missing', ability: 'str' } } }), snapshot);
    expect(context.skills[0]?.label).toBeUndefined();
    expect(context.diagnostics).toContainEqual(expect.objectContaining({ key: 'DND5E.Missing' }));
    expect(() => createOfficialConfigurationContext(metadata({ currencies: { gp: { conversion: 0 } } }), snapshot)).toThrow(/currency/i);
    expect(() => createOfficialConfigurationContext(metadata({ packs: [{ name: 'bad', path: '../escape', type: 'Item' }] }), snapshot)).toThrow(/pack/i);
  });

  it('resolves a dotted localization parent key with nested children', () => {
    const context = createOfficialConfigurationContext(metadata({
      languages: { standard: { label: 'DND5E.Standard', children: { common: 'DND5E.Language.Language.Common' } } },
      localization: { DND5E: { SkillAcr: 'Acrobatics', Standard: 'Standard', Primordial: 'Primordial', Aquan: 'Aquan', Gold: 'Gold', Platinum: 'Platinum', Electrum: 'Electrum', Silver: 'Silver', Copper: 'Copper' }, 'DND5E.Language': { Language: { Common: 'Common' } } },
    }), snapshot);
    expect(context.languages[0]?.label).toBe('Common');
    expect(context.label('DND5E.Language.Language.Common')).toBe('Common');
  });

  it('requires matching snapshot provenance and exposes immutable values', () => {
    expect(() => createOfficialConfigurationContext(metadata(), { ...snapshot, commit: 'b'.repeat(40) })).toThrow(/provenance/i);
    const sourceMetadata = metadata();
    const context = createOfficialConfigurationContext(sourceMetadata, snapshot);
    expect(() => { (context.skills as unknown as Array<unknown>).push({}); }).toThrow();
    expect(() => { (context.currencies.gp as { copperValue: number }).copperValue = 1; }).toThrow();
    (sourceMetadata.localization.DND5E as Record<string, unknown>).SkillAcr = 'mutated';
    expect(context.label('DND5E.SkillAcr')).toBe('Acrobatics');
  });

  it('normalizes the installed source snapshot without embedding its records in tests', () => {
    const path = resolve(process.cwd(), 'TEST-Vault/.obsidian/plugins/guided-character-sheet/source-sync-manifest.json');
    if (!existsSync(path)) return;
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { snapshot: typeof snapshot; metadata: ReturnType<typeof metadata> };
    const context = createOfficialConfigurationContext(manifest.metadata, manifest.snapshot);
    expect(context.snapshot).toMatchObject({ commit: '28f35531021bb07609c79c4cbbb9b7e7c2744bf9', systemVersion: '6.0.6' });
    expect(context.skills.length).toBeGreaterThan(0);
    expect(context.packs.length).toBeGreaterThan(0);
  });
});
