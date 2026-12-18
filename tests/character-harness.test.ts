import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openHarnessSources } from '../tools/character-harness-source';
import { choiceCount, classSourceGapOutcomeRows, classifyCharacterConsumerType, countChoiceCombinations, countChoiceSubsets, countChoiceSubsetsExact, enumerateBackgroundAbilityAssignments, enumerateChoiceSubsets, getUnresolvedClassProgressionDependencies, optionMatchesIdentity, planAbilityScoreSelections, planChoiceCartesian, renderHarnessSummary, selectSeedProfiles } from '../tools/character-harness';
import { enumerateExhaustiveTriples } from '../tools/character-harness-exhaustive';

const temporaryRoots: string[] = [];
afterEach(async () => { await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
async function temporaryVault(): Promise<string> { const root = await mkdtemp(join(tmpdir(), 'character-harness-')); temporaryRoots.push(root); return root; }

describe('bounded harness filters', () => {
  it('counts source-scheduled choices cumulatively while preserving spell-level groups', () => {
    const metamagic={type:'feat',choices:{'3':{count:2},'10':{count:1},'17':{count:1}}};
    expect(choiceCount(metamagic,2)).toBe(0);
    expect(choiceCount(metamagic,3)).toBe(2);
    expect(choiceCount(metamagic,10)).toBe(3);
    expect(choiceCount(metamagic,17)).toBe(4);
    const spellLevels={type:'spell',choices:{'1':{count:1},'5':{count:2}}};
    expect(choiceCount(spellLevels,1)).toBe(1);
    expect(choiceCount(spellLevels,5)).toBe(2);
  });
  it('backtracks earlier ASIs when a later source choice is restricted to otherwise capped abilities', () => {
    const choices=[
      {advancementId:'asi-4',kind:'ability-score' as const,points:2,cap:2},
      {advancementId:'asi-8',kind:'ability-score' as const,points:2,cap:2},
      {advancementId:'asi-12',kind:'ability-score' as const,points:2,cap:2},
      {advancementId:'asi-16',kind:'ability-score' as const,points:2,cap:2},
      {advancementId:'epic-boon-19',kind:'ability-score' as const,points:1,cap:1,allowedAbilities:['str','dex'],locked:['con','int','wis','cha']},
    ];
    const assignments=planAbilityScoreSelections({str:18,dex:18,con:14,int:10,wis:10,cha:10},undefined,{},choices.map(({advancementId},index)=>({id:advancementId,level:[4,8,12,16,19][index]!})),choices,19);
    expect(Object.keys(assignments['epic-boon-19']??{})).toEqual(['dex']);
    const scores:Record<string,number>={str:18,dex:18,con:14,int:10,wis:10,cha:10};
    for(const assignment of Object.values(assignments))for(const[ability,value]of Object.entries(assignment))scores[ability]=(scores[ability]??0)+value;
    expect(Object.values(scores).every((score)=>score<=20)).toBe(true);
  });
  it('renders a concise human-readable outcome and diagnostic summary', () => {
    const summary=renderHarnessSummary({runId:'run-1',runMode:'exhaustive',harnessVersion:'0.1.0',status:'failure',selectedFilters:{ruleset:'2014'},source:{snapshot:{systemVersion:'6.0.0'},sourceDirectory:'sources'},inventory:[{ruleset:'2024',family:'species',name:'Human',sourcePath:'packs/_source/origins24/species/human.yml',identifier:'human'}],coverageCount:2,coverageStatusCounts:{generated:1,unsupported:1},tupleCoverage:[{scenarioId:'2014-human-fighter-acolyte',ruleset:'2014',species:'packs/_source/races/human.yml',class:'packs/_source/classes/fighter.yml',background:'packs/_source/backgrounds/acolyte.yml',status:'generated'}],typeAudit:{type:'all',counts:{records:6,documentTypes:5,typesWithExtractedRecords:4,extractedRecords:3,notAuditedRecords:2,notApplicableRecords:1},coverage:{typeNamesWithExtraction:{covered:4,total:5,percent:80},recordsWithExtraction:{covered:3,total:6,percent:50}},sourceTypeCounts:{feat:{records:3,extracted:3,notAudited:0,notApplicable:0,failed:0},spell:{records:3,extracted:0,notAudited:2,notApplicable:1,failed:0}}},choicePlan:{ruleset:'2024',totalCombinations:4,dimensions:[{id:'class/choices/style',options:4,branchCount:3}],choices:{species:{sourcePath:'packs/_source/origins24/species/human.yml',choices:[{key:'skills',count:1,options:[1,2]}]}},plans:[{ruleset:'2024',scenarioId:'2024-human-bard-soldier',levels:[{level:3,prompts:[{options:[1,2,3]}]}]}]},scenarios:[{scenarioId:'sample',ruleset:'2014',status:'failure',levels:[{level:1,status:'ready'},{level:2,status:'unsupported'}],diagnostics:[{stage:'source-read',source:'packs/example.yml',message:'Unsupported field'}]},{scenarioId:'2024-human-bard-soldier--level-03-example',ruleset:'2024',status:'success',characterFile:'progression-sweep/2024/human/level-03/example.json',choiceSource:'College of Lore → Bonus Proficiencies',targetLevel:3,diagnostics:[]}]});
    expect(summary).toContain('| 2014 | 0 | 0 | 0 | 1 | 1 |');
    expect(summary).toContain('- generated: 1');
    expect(summary).toContain('## Failure categories');
    expect(summary).toContain('## Affected source options');
    expect(summary).toContain('**source-read**');
    expect(summary).toContain('packs/example.yml');
    expect(summary).toContain('## Level coverage');
    expect(summary).toContain('2014 · level 2');
    expect(summary).toContain('2024 · level 3');
    expect(summary).toContain('## Tuple outcomes');
    expect(summary).toContain('2014-human-fighter-acolyte');
    expect(summary).toContain('## Option coverage');
    expect(summary).toContain('## Choice coverage');
    expect(summary).toContain('## Source option inventory');
    expect(summary).toContain('packs/_source/origins24/species/human.yml');
    expect(summary).toContain('## Choice prompt inventory');
    expect(summary).toContain('| 2024 | species |');
    expect(summary).toContain('2024 · level 3 · College of Lore → Bonus Proficiencies');
    expect(summary).toContain('## Planned choice combinations');
    expect(summary).toContain('Total combinations: 4');
    expect(summary).toContain('## Planned progression choices');
    expect(summary).toContain('## Combination outcomes');
    expect(summary).toContain('2024-human-bard-soldier--level-03-example');
    expect(summary).toContain('## all source type audit');
    expect(summary).toContain('| Foundry type | Workflow scope | Consumer | Records | Extracted | Not audited | Not applicable | Failed |');
    expect(summary).toContain('| spell | unknown | Unclassified | 3 | 0 | 2 | 1 | 0 |');
  });
  it('classifies Foundry types against current character workflow consumers', () => {
    expect(classifyCharacterConsumerType('spell')).toMatchObject({ scope: 'direct', consumer: 'Spell selection and spell sheet projection' });
    expect(classifyCharacterConsumerType('subclass')).toMatchObject({ scope: 'dependency' });
    expect(classifyCharacterConsumerType('npc')).toMatchObject({ scope: 'not-modeled' });
  });
  it('surfaces unresolved class dependencies only when their source advancement is in range', () => {
    const summary={source:{sourcePath:'packs/_source/classes24/fighter/fighter.yml',pack:'dnd5e.classes24',type:'class',id:'fighter',name:'Fighter'},advancements:[{id:'fighting-style',type:'ItemChoice',level:1,dependencies:[{uuid:'Compendium.dnd5e.feats24.Item.missing',source:null,reason:'unresolved source UUID'},{uuid:'skills:acr',source:null,reason:'unresolved selector'}]},{id:'later-feature',type:'ItemChoice',level:5,dependencies:[{uuid:'Compendium.dnd5e.feats24.Item.later',source:null,reason:'unresolved source UUID'}]}]} as unknown as Parameters<typeof getUnresolvedClassProgressionDependencies>[0];
    expect(getUnresolvedClassProgressionDependencies(summary,3)).toEqual([{sourcePath:'packs/_source/classes24/fighter/fighter.yml',advancementId:'fighting-style',advancementLevel:1,uuid:'Compendium.dnd5e.feats24.Item.missing',reason:'unresolved source UUID'}]);
    expect(classSourceGapOutcomeRows('fighter-test','2024',3,getUnresolvedClassProgressionDependencies(summary,3))).toMatchObject([{status:'failure',outcome:'unsupported',targetLevel:3,diagnostics:[{stage:'level-3-source-dependency',source:'packs/_source/classes24/fighter/fighter.yml: fighting-style -> Compendium.dnd5e.feats24.Item.missing'}]}]);
    const report=renderHarnessSummary({runId:'source-gap',runMode:'progression-cartesian',harnessVersion:'0.1.0',status:'failure',selectedFilters:{},source:{snapshot:{},sourceDirectory:'sources'},scenarios:[],choicePlan:{plans:[{ruleset:'2024',scenarioId:'fighter-test',levels:[{level:3,totalCombinations:0,dimensions:[],sourceGaps:[{uuid:'missing'}],conditionalParentGaps:[]}]}]}});
    expect(report).toContain('| Ruleset | Tuple | Level | Choice dimensions | Combinations | Source gaps | Conditional gaps |');
    expect(report).toContain('| 2024 | `fighter-test` | 3 | 0 | 0 | 1 | 0 |');
  });
  it('counts Cartesian prompt choices and rejects unsafe estimates', () => {
    expect(countChoiceCombinations([{options:2},{options:3},{options:1}])).toBe(6);
    expect(countChoiceSubsets(18,2)).toBe(153);
    expect(countChoiceSubsets(4,4)).toBe(1);
    expect(countChoiceSubsetsExact(100,50)).toBe(100891344545564193334812497256n);
    expect(() => countChoiceSubsets(2,3)).toThrow(/Invalid choice subset/);
    expect([...enumerateChoiceSubsets(['a','b','c'],2)]).toEqual([['a','b'],['a','c'],['b','c']]);
    const assignments=[...enumerateBackgroundAbilityAssignments(['str','dex','con','int','wis','cha'])];
    expect(assignments).toHaveLength(50);
    expect(assignments.every((assignment)=>Object.values(assignment).reduce((sum,value)=>sum+value,0)===3&&Object.values(assignment).every((value)=>value<=2))).toBe(true);
    expect(countChoiceCombinations([])).toBe(1);
    expect(() => countChoiceCombinations([{options:Number.MAX_SAFE_INTEGER},{options:2}])).toThrow(/safe integer/);
  });
  it('filters cumulative ASI Cartesian branches that would exceed 20', () => {
    const base={scenarioId:'asi-test',ruleset:'2014',species:{choices:{}},class:{choices:{},abilitySelections:{} as Record<string,{assignments:Record<string,number>}>,spellAbilities:{}},background:{},abilityScores:{method:'standard-array',base:{str:19,dex:18,con:10,int:10,wis:10,cha:10},manual:{}}};
    const branches=( [['asi-one','str'],['asi-one','dex'],['asi-two','str'],['asi-two','dex']] as const).map(([advancement,ability])=>{const profile=structuredClone(base);profile.class.abilitySelections[advancement]={assignments:{[ability]:1}};return{profile,source:`${advancement}:${ability}`};});
    const plan=planChoiceCartesian(base as never,branches as never,0);
    const generated=Array.from(plan.branches as Generator<{profile:typeof base;source:string}>);
    expect(plan.totalCombinations).toBe(3);
    expect(generated).toHaveLength(3);
    const totals=generated.map(({profile})=>{const scores={...base.abilityScores.base};for(const selection of Object.values(profile.class.abilitySelections))for(const[ability,value]of Object.entries(selection.assignments))scores[ability as keyof typeof scores]+=value;return scores;});
    expect(totals.every((scores)=>Object.values(scores).every((score)=>score<=20))).toBe(true);
    expect(generated.some(({profile})=>profile.class.abilitySelections['asi-one']?.assignments.str===1&&profile.class.abilitySelections['asi-two']?.assignments.str===1)).toBe(false);
  });
  it('keeps conditional choice and spell-ability options attached to their exact parent option', () => {
    const base={scenarioId:'parent-test',ruleset:'2024',species:{sourcePath:'species.yml',choices:{}},class:{sourcePath:'class.yml',choices:{subclass:[],child:[]},abilitySelections:{},spellAbilities:{}},background:{sourcePath:'background.yml',languages:[]},equipment:{class:'',background:''},abilityScores:{method:'standard-array',base:{str:10,dex:10,con:10,int:10,wis:10,cha:10},manual:{}}} as Parameters<typeof planChoiceCartesian>[0];
    const candidates:Array<{parent:string;child:string;ability?:string}>=[
      {parent:'A',child:'a-one',ability:'wis'},
      {parent:'A',child:'a-two',ability:'cha'},
      {parent:'B',child:'b-one'},
    ];
    const branches=candidates.map(({parent,child,ability})=>{const profile=structuredClone(base);profile.class.choices.subclass=[parent];profile.class.choices.child=[child];if(ability){profile.class.spellAbilities??={};profile.class.spellAbilities.child=ability;}return{profile,source:`${parent}:${child}:${ability??'no-ability'}`};});
    const parentPath='class/choices/subclass';const childPath='class/choices/child';const abilityPath='class/spellAbilities/child';
    const plan=planChoiceCartesian(base,branches,0,false,{[childPath]:[{path:parentPath,value:'A'},{path:parentPath,value:'B'}],[abilityPath]:[{path:parentPath,value:'A'}]},{[parentPath]:1,[childPath]:1});
    const generated=Array.from(plan.branches as Generator<{profile:typeof base;source:string}>);
    expect(plan.totalCombinations).toBe(5);
    expect(generated).toHaveLength(5);
    expect(generated.every(({profile})=>profile.class.choices.subclass.length===1&&profile.class.choices.child.length===1)).toBe(true);
    expect(generated.filter(({profile})=>profile.class.choices.subclass[0]==='A')).toHaveLength(4);
    expect(generated.filter(({profile})=>profile.class.choices.subclass[0]==='B')).toMatchObject([{profile:{class:{choices:{child:['b-one']}}}}]);
    expect(generated.filter(({profile})=>profile.class.choices.subclass[0]==='B').every(({profile})=>profile.class.spellAbilities?.child===undefined)).toBe(true);
    const missingChildBranches=['A','B'].map((parent)=>{const profile=structuredClone(base);profile.class.choices.subclass=[parent];return{profile,source:`parent:${parent}`};});
    const missingChildPlan=planChoiceCartesian(base,missingChildBranches,0,false,{[childPath]:[{path:parentPath,value:'A'}]},{[parentPath]:1,[childPath]:1});
    expect(missingChildPlan.conditionalParentGaps).toHaveLength(1);
    expect(missingChildPlan.conditionalParentGaps[0]).toMatchObject({path:parentPath,selected:['A'],children:[childPath]});
    expect(Array.from(missingChildPlan.branches as Generator<{profile:typeof base}>)).toHaveLength(1);
    const asiBase=structuredClone(base);asiBase.abilityScores.base.str=20;
    const asiBranches=[{parent:'A',child:'a-one',ability:'str'},{parent:'A',child:'a-two',ability:'dex'},{parent:'B',child:'b-one'}].map(({parent,child,ability})=>{const profile=structuredClone(asiBase);profile.class.choices.subclass=[parent];profile.class.choices.child=[child];if(ability){profile.class.abilitySelections??={};profile.class.abilitySelections.conditional={assignments:{[ability]:1}};}return{profile,source:`${parent}:${child}:${ability??'no-asi'}`};});
    const asiPlan=planChoiceCartesian(asiBase,asiBranches,0,false,{[childPath]:[{path:parentPath,value:'A'},{path:parentPath,value:'B'}],['class/abilitySelections/conditional']:[{path:parentPath,value:'A'}]},{[parentPath]:1,[childPath]:1});
    const asiGenerated=Array.from(asiPlan.branches as Generator<{profile:typeof base}>);
    expect(asiGenerated).toHaveLength(3);
    expect(asiPlan.totalCombinations).toBe(3);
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
