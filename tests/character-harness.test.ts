import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openHarnessSources } from '../tools/character-harness-source';
import { countChoiceCombinations, countChoiceSubsets, enumerateBackgroundAbilityAssignments, enumerateChoiceSubsets, optionMatchesIdentity, renderHarnessSummary, selectSeedProfiles } from '../tools/character-harness';
import { enumerateExhaustiveTriples } from '../tools/character-harness-exhaustive';

const temporaryRoots: string[] = [];
afterEach(async () => { await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
async function temporaryVault(): Promise<string> { const root = await mkdtemp(join(tmpdir(), 'character-harness-')); temporaryRoots.push(root); return root; }

describe('bounded harness filters', () => {
  it('renders a concise human-readable outcome and diagnostic summary', () => {
    const summary=renderHarnessSummary({runId:'run-1',runMode:'exhaustive',harnessVersion:'0.1.0',status:'failure',selectedFilters:{ruleset:'2014'},source:{snapshot:{systemVersion:'6.0.0'},sourceDirectory:'sources'},coverageCount:2,coverageStatusCounts:{generated:1,unsupported:1},tupleCoverage:[{scenarioId:'2014-human-fighter-acolyte',ruleset:'2014',species:'packs/_source/races/human.yml',class:'packs/_source/classes/fighter.yml',background:'packs/_source/backgrounds/acolyte.yml',status:'generated'}],scenarios:[{scenarioId:'sample',ruleset:'2014',status:'failure',levels:[{level:1,status:'ready'},{level:2,status:'unsupported'}],diagnostics:[{stage:'source-read',source:'packs/example.yml',message:'Unsupported field'}]}]});
    expect(summary).toContain('| 2014 | 0 | 1 | 1 |');
    expect(summary).toContain('- generated: 1');
    expect(summary).toContain('## Failure categories');
    expect(summary).toContain('## Affected source options');
    expect(summary).toContain('**source-read**');
    expect(summary).toContain('packs/example.yml');
    expect(summary).toContain('## Level coverage');
    expect(summary).toContain('2014 · level 2');
    expect(summary).toContain('## Tuple outcomes');
    expect(summary).toContain('2014-human-fighter-acolyte');
    expect(summary).toContain('## Option coverage');
  });
  it('counts Cartesian prompt choices and rejects unsafe estimates', () => {
    expect(countChoiceCombinations([{options:2},{options:3},{options:1}])).toBe(6);
    expect(countChoiceSubsets(18,2)).toBe(153);
    expect(countChoiceSubsets(4,4)).toBe(1);
    expect(() => countChoiceSubsets(2,3)).toThrow(/Invalid choice subset/);
    expect([...enumerateChoiceSubsets(['a','b','c'],2)]).toEqual([['a','b'],['a','c'],['b','c']]);
    const assignments=[...enumerateBackgroundAbilityAssignments(['str','dex','con','int','wis','cha'])];
    expect(assignments).toHaveLength(50);
    expect(assignments.every((assignment)=>Object.values(assignment).reduce((sum,value)=>sum+value,0)===3&&Object.values(assignment).every((value)=>value<=2))).toBe(true);
    expect(countChoiceCombinations([])).toBe(1);
    expect(() => countChoiceCombinations([{options:Number.MAX_SAFE_INTEGER},{options:2}])).toThrow(/safe integer/);
  });
  it('matches scenario identity and ruleset without inventing unmatched profiles', () => {
    const profiles = [{ scenarioId: 'seed-2014', ruleset: '2014' }, { scenarioId: 'seed-2024', ruleset: '2024' }] as never;
    expect(selectSeedProfiles(profiles, '2014').map((profile) => profile.scenarioId)).toEqual(['seed-2014']);
    expect(selectSeedProfiles(profiles, '2014', 'missing')).toEqual([]);
  });
  it('enumerates ruleset-specific exhaustive products in deterministic order', () => {
    const species = [{sourcePath:'s',id:'s1',identifier:'human',name:'Human'}];
    const classes = [{sourcePath:'c',id:'c1',identifier:'fighter',name:'Fighter',ruleset:'2014' as const}];
    const backgrounds = [{sourcePath:'b',id:'b1',identifier:'acolyte',name:'Acolyte'}];
    expect(enumerateExhaustiveTriples(['2014'],{'2014':{species,classes,backgrounds}})).toMatchObject([{scenarioId:'2014-human-fighter-acolyte',ruleset:'2014'}]);
    expect(enumerateExhaustiveTriples([],{})).toEqual([]);
  });
  it('filters a single manual-selection tuple without crossing rulesets', () => {
    const species = [{sourcePath:'s',id:'s1',identifier:'human',name:'Human'}];
    const classes = [{sourcePath:'c',id:'c1',identifier:'fighter',name:'Fighter',ruleset:'2014' as const}];
    const backgrounds = [{sourcePath:'b',id:'b1',identifier:'acolyte',name:'Acolyte'}];
    expect(enumerateExhaustiveTriples(['2014'],{'2014':{species,classes,backgrounds}},undefined,{species:'human',classPath:'fighter',background:'acolyte'})).toHaveLength(1);
    expect(enumerateExhaustiveTriples(['2024'],{'2014':{species,classes,backgrounds}},undefined,{species:'human',classPath:'fighter',background:'acolyte'})).toEqual([]);
  });
  it('allows any one manual-selection filter to expand the other tuple dimensions', () => {
    const species = [{sourcePath:'s1',id:'s1',identifier:'human',name:'Human'},{sourcePath:'s2',id:'s2',identifier:'elf',name:'Elf'}];
    const classes = [{sourcePath:'c1',id:'c1',identifier:'fighter',name:'Fighter',ruleset:'2014' as const},{sourcePath:'c2',id:'c2',identifier:'rogue',name:'Rogue',ruleset:'2014' as const}];
    const backgrounds = [{sourcePath:'b1',id:'b1',identifier:'acolyte',name:'Acolyte'},{sourcePath:'b2',id:'b2',identifier:'sage',name:'Sage'}];
    const families={'2014':{species,classes,backgrounds}};
    expect(enumerateExhaustiveTriples(['2014'],families,undefined,{species:'human'})).toHaveLength(4);
    expect(enumerateExhaustiveTriples(['2014'],families,undefined,{classPath:'fighter'})).toHaveLength(4);
    expect(enumerateExhaustiveTriples(['2014'],families,undefined,{background:'acolyte'})).toHaveLength(4);
  });
  it('matches inventory by exact stable identity fields', () => {
    const option = { sourcePath: 'packs/_source/races/human.yml', id: 'abc', identifier: 'human', name: 'Human' };
    expect(optionMatchesIdentity(option, option.sourcePath)).toBe(true);
    expect(optionMatchesIdentity(option, 'no-such-option')).toBe(false);
  });
});

describe('Test Vault source adapter', () => {
  it('fails clearly when the selected vault has no plugin source manifest', async () => {
    await expect(openHarnessSources(await temporaryVault())).rejects.toThrow(/Required Test Vault source manifest is missing/);
  });

  it('rejects malformed provenance metadata and never substitutes another source tree', async () => {
    const vault = await temporaryVault();
    const plugin = join(vault, '.obsidian/plugins/guided-character-sheet');
    await mkdir(join(plugin, 'sources'), { recursive: true });
    await writeFile(join(plugin, 'source-sync-manifest.json'), '{', 'utf8');
    await expect(openHarnessSources(vault)).rejects.toThrow(/Invalid Test Vault source manifest/);
  });
});
