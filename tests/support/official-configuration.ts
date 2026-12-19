import { parseOfficialMetadata } from '../../src/source-metadata';
import { createOfficialConfigurationContext } from '../../src/official-configuration';

const commit = 'a'.repeat(40);
const snapshot = { owner: 'foundryvtt', repo: 'dnd5e', branch: 'synthetic', commit, systemVersion: '6.0.0' };
const skills = Object.fromEntries(Object.entries({ acr: 'Acrobatics', ani: 'Animal Handling', arc: 'Arcana', ath: 'Athletics', dec: 'Deception', his: 'History', ins: 'Insight', itm: 'Intimidation', inv: 'Investigation', med: 'Medicine', nat: 'Nature', prc: 'Perception', prf: 'Performance', per: 'Persuasion', rel: 'Religion', slt: 'Sleight of Hand', ste: 'Stealth', sur: 'Survival' }).map(([id, label]) => [id, { label: `TEST.${id}`, ability: ({ acr: 'dex', ani: 'wis', arc: 'int', ath: 'str', dec: 'cha', his: 'int', ins: 'wis', itm: 'cha', inv: 'int', med: 'wis', nat: 'int', prc: 'wis', prf: 'cha', per: 'cha', rel: 'int', slt: 'dex', ste: 'dex', sur: 'wis' } as Record<string, string>)[id], text: label }]));
const skillLocalization = Object.fromEntries(Object.entries(skills).map(([id, value]) => [`TEST.${id}`, value.text]));
const languageChildren = Object.fromEntries(Object.entries({ common: 'Common', draconic: 'Draconic', dwarvish: 'Dwarvish', elvish: 'Elvish', giant: 'Giant', gnomish: 'Gnomish', goblin: 'Goblin', halfling: 'Halfling', orc: 'Orc', sign: 'Common Sign' }).map(([id, label]) => [id, `TEST.lang.${id}`]));
const exoticChildren: Record<string, unknown> = Object.fromEntries(Object.entries({ aarakocra: 'Aarakocra', abyssal: 'Abyssal', cant: "Thieves' Cant", celestial: 'Celestial', deep: 'Deep Speech', druidic: 'Druidic', gith: 'Gith', gnoll: 'Gnoll', infernal: 'Infernal', sylvan: 'Sylvan', undercommon: 'Undercommon' }).map(([id, label]) => [id, `TEST.lang.${id}`]));
exoticChildren.primordial = { label: 'TEST.language.primordial', children: Object.fromEntries(Object.entries({ aquan: 'Aquan', auran: 'Auran', ignan: 'Ignan', terran: 'Terran' }).map(([id, label]) => [id, `TEST.lang.${id}`])) };
const languageLocalization = Object.fromEntries(Object.entries({ ...Object.fromEntries(Object.entries({ common: 'Common', draconic: 'Draconic', dwarvish: 'Dwarvish', elvish: 'Elvish', giant: 'Giant', gnomish: 'Gnomish', goblin: 'Goblin', halfling: 'Halfling', orc: 'Orc', sign: 'Common Sign', aarakocra: 'Aarakocra', abyssal: 'Abyssal', cant: "Thieves' Cant", celestial: 'Celestial', deep: 'Deep Speech', druidic: 'Druidic', gith: 'Gith', gnoll: 'Gnoll', infernal: 'Infernal', aquan: 'Aquan', auran: 'Auran', ignan: 'Ignan', terran: 'Terran', sylvan: 'Sylvan', undercommon: 'Undercommon' }).map(([id, label]) => [`TEST.lang.${id}`, label])), 'TEST.language.standard': 'Standard', 'TEST.language.exotic': 'Exotic', 'TEST.language.primordial': 'Primordial' }));
function createOfficialConfigurationFixture(sourceSnapshot = snapshot) {
const metadata = parseOfficialMetadata({
  systemJson: JSON.stringify({ id: 'dnd5e', version: sourceSnapshot.systemVersion, packs: ['classes', 'races', 'backgrounds', 'classes24', 'origins24'].map((name) => ({ name, path: `packs/${name}`, type: 'Item' })) }),
  localizationJson: JSON.stringify({ ...skillLocalization, ...languageLocalization, DND5E: { Platinum: 'Platinum', Gold: 'Gold', Electrum: 'Electrum', Silver: 'Silver', Copper: 'Copper' } }),
  configSource: `DND5E.skills = ${JSON.stringify(Object.fromEntries(Object.entries(skills).map(([id, value]) => [id, { label: `TEST.${id}`, ability: value.ability }])))}; DND5E.languages = ${JSON.stringify({ standard: { label: 'TEST.language.standard', children: Object.fromEntries(Object.entries(languageChildren).map(([id, label]) => [id, label])) }, exotic: { label: 'TEST.language.exotic', children: exoticChildren } })}; DND5E.currencies = { pp: { label: 'DND5E.Platinum', conversion: 0.1 }, gp: { label: 'DND5E.Gold', conversion: 1 }, ep: { label: 'DND5E.Electrum', conversion: 2 }, sp: { label: 'DND5E.Silver', conversion: 10 }, cp: { label: 'DND5E.Copper', conversion: 100 } }; DND5E.defaultCurrency = 'gp';`,
  licenseText: 'Synthetic fixture.', sourceCommit: sourceSnapshot.commit,
});
return createOfficialConfigurationContext(metadata, sourceSnapshot);
}

export const officialConfigurationFixture = createOfficialConfigurationFixture();
export { createOfficialConfigurationFixture };
