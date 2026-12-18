import { describe, expect, it } from 'vitest';
import { parseConfigLiterals, parseOfficialMetadata } from '../src/source-metadata';

const system = JSON.stringify({
  id: 'dnd5e', version: '6.0.0', title: 'D&D 5e',
  packs: [{ name: 'classes', label: 'Classes', path: 'packs/classes.db', type: 'Item' }],
});
const localization = JSON.stringify({
  DND5E: { SkillAcr: 'Acrobatics', Languages: { Standard: 'Standard', Common: 'Common' } },
});
const config = `// Values are data; surrounding module code is intentionally irrelevant.
DND5E.skills = { acr: { label: 'Acrobatics', ability: 'dex' } };
DND5E.languages = { standard: { label: 'Standard', children: { common: 'Common' } } };
DND5E.currencies = { pp: { label: 'Platinum', conversion: 10 }, gp: { label: 'Gold', conversion: 1 } };
DND5E.defaultCurrency = 'gp';`;

describe('official source metadata', () => {
  it('validates system, localization, configuration literals, and license as untrusted data', () => {
    const result = parseOfficialMetadata({
      systemJson: system,
      localizationJson: localization,
      configSource: config,
      licenseText: 'Synthetic license notice.\n',
      sourceCommit: 'a'.repeat(40),
    });
    expect(result.system.version).toBe('6.0.0');
    expect(result.system.packs).toEqual([{ name: 'classes', label: 'Classes', path: 'packs/classes.db', type: 'Item' }]);
    expect(result.localization).toMatchObject({ DND5E: { SkillAcr: 'Acrobatics' } });
    expect(result.config.skills.acr).toEqual({ label: 'Acrobatics', ability: 'dex' });
    expect(result.config.languages).toMatchObject({ standard: { children: { common: 'Common' } } });
    expect(result.config.defaultCurrency).toBe('gp');
    expect(result.license.text).toBe('Synthetic license notice.\n');
    expect(result.provenance.commit).toBe('a'.repeat(40));
  });

  it('reports missing localization keys without inventing labels', () => {
    const result = parseOfficialMetadata({ systemJson: system, localizationJson: localization, configSource: config, licenseText: '', sourceCommit: 'a'.repeat(40), requiredLocalizationKeys: ['DND5E.SkillAcr', 'DND5E.Missing'] });
    expect(result.localizationDiagnostics).toEqual([{ key: 'DND5E.Missing', source: 'lang/en.json', message: 'Localization key is missing.' }]);
  });

  it('parses comments, braces inside strings, nesting, scalar values, and exact assignments', () => {
    const source = `/* { ignored } */ DND5E.skills = { acr: { label: 'brace } {', ability: 'dex' } };\nDND5E.languages = { standard: { children: { common: 'Common' } } };\nDND5E.currencies = { gp: { conversion: 1 } };\nDND5E.defaultCurrency = 'gp';`;
    expect(parseConfigLiterals(source)).toEqual({
      skills: { acr: { label: 'brace } {', ability: 'dex' } },
      languages: { standard: { children: { common: 'Common' } } },
      currencies: { gp: { conversion: 1 } },
      defaultCurrency: 'gp',
    });
  });

  it.each([
    ['import { x } from "x"; DND5E.skills = {};', 'import'],
    ['DND5E.skills = makeSkills();', 'call'],
    ['DND5E.skills = { ...base };', 'spread'],
    ['DND5E.skills = { [key]: "x" };', 'computed'],
    ['DND5E.skills = { x: `value ${call()}` };', 'template'],
    ['DND5E.skills.foo = "x";', 'mutation'],
    ['DND5E.skills = { x: other };', 'reference'],
    ['DND5E.skills = { x: "unterminated };', 'string'],
    ['DND5E.skills = { x: "x";', 'delimiter'],
    ['DND5E.other = {};', 'assignment'],
  ])('rejects unsupported config syntax (%s)', (source, _label) => {
    expect(() => parseConfigLiterals(source)).toThrow(/config\.mjs.*offset/i);
  });

  it.each([
    ['{"version":"6.0.0","packs":[]}', 'pack'],
    ['{"id":"dnd5e","version":"6.2.0","packs":[]}', 'version'],
    ['{"id":"dnd5e","version":"6.0.0","packs":[{"name":"x","path":"../x.db","type":"Item"}]}', 'path'],
  ])('rejects invalid system JSON and declarations (%s)', (json, _label) => {
    expect(() => parseOfficialMetadata({ systemJson: json, localizationJson: localization, configSource: config, licenseText: '', sourceCommit: 'a'.repeat(40) })).toThrow(/system\.json/i);
  });

  it('rejects malformed localization and invalid provenance', () => {
    expect(() => parseOfficialMetadata({ systemJson: system, localizationJson: '[]', configSource: config, licenseText: '', sourceCommit: 'bad' })).toThrow(/lang\/en\.json/i);
    expect(() => parseOfficialMetadata({ systemJson: system, localizationJson: localization, configSource: config, licenseText: '', sourceCommit: 'bad' })).toThrow(/commit/i);
  });
});
