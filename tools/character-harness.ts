import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { parseCharacterDocument, createCharacterDocument, withAbilityScores, withBackground, withBackgroundAbilityScores, withBackgroundEquipment, withBackgroundGrantedFeat, withBackgroundLanguages, withClassEquipment, withClassProgression, withOrigin, withRuleset, withSpeciesConfiguration, withInventory } from '../src/character-model';
import { buildClassConfiguration, setClassSelection, toClassProgressionSelection, type ClassAdvancementSelection } from '../src/class-configuration';
import { buildSpeciesConfiguration, getAvailableSpeciesSpellChoices, setSpeciesChoice, setSpeciesSize, setSpeciesSpellChoice, setSpeciesSpellcastingAbility } from '../src/species-configuration';
import { buildBackgroundAbilityConfiguration, createBackgroundAbilitySelection } from '../src/background-ability-configuration';
import { flattenSelectedEquipment, emptyInventory, replaceInventorySource, type EquipmentSelection } from '../src/inventory';
import { resolveStartingEquipmentItems, type EquipmentPackageNode, type EquipmentPackageSummary } from '../src/equipment';
import type { CharacterSourceOption, ClassSourceOption, ClassSourceSummary } from '../src/character-sources';
import { enumerateExhaustiveTriples, type ExhaustiveTriple } from './character-harness-exhaustive';
import { buildGrantedFeatConfiguration, getAvailableGrantedFeatSpellChoices, setGrantedFeatSpellChoice, setGrantedFeatSpellcastingAbility, toGrantedFeatSelection } from '../src/granted-feat-configuration';
import { languageSelectorKey, languageSelectorOptions } from '../src/foundry-source-catalog';
import { getBackgroundLanguageOptions, validateCharacterCreationReadiness } from '../src/character-creation-readiness';
import { openHarnessSources } from './character-harness-source';
import type { CharacterRuleset } from '../src/character-model';
import { projectClassLevelProgression, trimClassProgression } from '../src/class-level-progression';

interface SeedProfile { scenarioId: string; ruleset: CharacterRuleset; species: { sourcePath: string; choices: Record<string,string[]>; spellChoices?: Record<string,string[]>; spellAbilities?: Record<string,string>; featAdvancementId?: string; featId?: string; size?: string }; class: { sourcePath: string; choices: Record<string,string[]> }; background: { sourcePath: string; languages: string[]; abilityScores?: Record<string,number>; grantedFeatChoices?:Record<string,string[]>; grantedFeatAbilities?:Record<string,string> }; abilityScores: { method: 'standard-array'; base: Record<string,number>; manual: Record<string,number> }; equipment: { class: string; background: string }; }
interface ManifestScenario { scenarioId: string; ruleset: CharacterRuleset; status: 'success'|'failure'; characterFile?: string; diagnostics: Array<{stage:string;source?:string;message:string}>; }

export function selectSeedProfiles(profiles: SeedProfile[], ruleset?: string, scenario?: string): SeedProfile[] { return profiles.filter((profile) => (ruleset === undefined || profile.ruleset === ruleset) && (scenario === undefined || profile.scenarioId === scenario)); }
export function optionMatchesIdentity(option: Pick<CharacterSourceOption, 'sourcePath'|'id'|'identifier'|'name'>, identity: string): boolean { const normalized = identity.toLocaleLowerCase(); return [option.sourcePath, option.id, option.identifier, option.name].some((value) => value.toLocaleLowerCase() === normalized); }

export async function runHarness(args: { vault: string; output: string; mode?: string; ruleset?: string; scenario?: string; option?: string; dryRun?: boolean; species?:string; classPath?:string; background?:string }): Promise<number> {
  const runId = `run-${new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)}`;
  const outputRoot = resolve(args.output || '.planning/output', runId);
  const repoRoot = process.cwd();
  const allowedOutput = resolve(repoRoot, '.planning/output');
  const outputRel = relative(allowedOutput, outputRoot);
  if (outputRel.startsWith('..') || isAbsolute(outputRel)) throw new Error(`Output must remain under ${allowedOutput}`);
  const vault = resolve(args.vault || 'TEST-Vault');
  const mode = args.mode ?? 'seed';
  const selectedFilters = { ...(args.ruleset ? { ruleset: args.ruleset } : {}), ...(args.scenario ? { scenario: args.scenario } : {}), ...(args.option ? { option: args.option } : {}), ...(args.species?{species:args.species}:{}), ...(args.classPath?{class:args.classPath}:{}), ...(args.background?{background:args.background}:{}) };
  const profiles = JSON.parse(await readFile(resolve(repoRoot, 'tools/character-harness-seeds.json'),'utf8')).profiles as SeedProfile[];
  const harnessVersion = (JSON.parse(await readFile(resolve(repoRoot, 'package.json'),'utf8')) as { version: string }).version;
  await mkdir(outputRoot, { recursive: true });
  let runtime: Awaited<ReturnType<typeof openHarnessSources>> | undefined;
  let sourceError: string | undefined;
  try { runtime = await openHarnessSources(vault); } catch (error) { sourceError = error instanceof Error ? error.message : String(error); }
  const scenarios: ManifestScenario[] = [];
  let inventory: unknown;
  const runDiagnostics: Array<{stage:string;source:string;message:string}> = [];
  if (!['seed','bounded','inventory','exhaustive','progression'].includes(mode)) runDiagnostics.push({stage:'arguments',source:'--mode',message:`Unsupported run mode: ${mode}`});
  if (runtime === undefined) runDiagnostics.push({stage:'source-init',source:'.obsidian/plugins/guided-character-sheet/source-sync-manifest.json',message:sourceError??'Test Vault source unavailable'});
  if (mode !== 'inventory' && args.option !== undefined && mode !== 'exhaustive') runDiagnostics.push({stage:'arguments',source:'--option',message:'--option is only supported in inventory mode.'});
  if (args.ruleset !== undefined && args.ruleset !== '2014' && args.ruleset !== '2024') runDiagnostics.push({stage:'arguments',source:'--ruleset',message:`Unsupported ruleset: ${args.ruleset}`});
  if (runtime !== undefined && mode === 'inventory' && runDiagnostics.length === 0) {
    const entries: Array<{ruleset:CharacterRuleset;family:'species'|'class'|'background';option:CharacterSourceOption}> = [];
    for (const ruleset of (args.ruleset ? [args.ruleset as CharacterRuleset] : ['2014','2024'] as CharacterRuleset[])) {
      const [speciesOptions,classOptions,backgroundOptions]=await Promise.all([runtime.reader.listOrigins(ruleset),runtime.reader.listClasses(ruleset),runtime.reader.listBackgrounds(ruleset)]);
      entries.push(...speciesOptions.map((option)=>({ruleset,family:'species' as const,option})),...classOptions.map((option)=>({ruleset,family:'class' as const,option})),...backgroundOptions.map((option)=>({ruleset,family:'background' as const,option})));
    }
    const filtered=entries.filter((entry)=>args.option===undefined||optionMatchesIdentity(entry.option,args.option));
    if(args.option!==undefined&&filtered.length===0)runDiagnostics.push({stage:'inventory-filter',source:args.option,message:'No supported source option matched the requested identity.'});
    inventory=filtered.map(({ruleset,family,option})=>({ruleset,family,sourcePath:option.sourcePath,id:option.id,identifier:option.identifier,name:option.name})).sort((a,b)=>a.ruleset.localeCompare(b.ruleset)||a.family.localeCompare(b.family)||a.sourcePath.localeCompare(b.sourcePath)||a.identifier.localeCompare(b.identifier));
    if(runDiagnostics.length===0)await writeFile(join(outputRoot,'inventory.json'),`${JSON.stringify(inventory,null,2)}\n`,'utf8');
  }
  let coverage: Array<{scenarioId:string;ruleset:CharacterRuleset;species:string;class:string;background:string;status:'planned'|'generated'|'unsupported'|'failed'}>|undefined;
  if(runtime!==undefined&&mode==='exhaustive'&&args.dryRun===true&&runDiagnostics.length===0){
    const selectedRulesets=(args.ruleset?[args.ruleset as CharacterRuleset]:['2014','2024'] as CharacterRuleset[]);
    const families={} as Record<CharacterRuleset,{species:CharacterSourceOption[];classes:ClassSourceOption[];backgrounds:CharacterSourceOption[]}>;
    for(const ruleset of selectedRulesets){const [species,classes,backgrounds]=await Promise.all([runtime.reader.listOrigins(ruleset),runtime.reader.listClasses(ruleset),runtime.reader.listBackgrounds(ruleset)]);families[ruleset]={species,classes,backgrounds};}
    const triples=enumerateExhaustiveTriples(selectedRulesets,families,args.option,{species:args.species,classPath:args.classPath,background:args.background});
    if(args.option!==undefined&&triples.length===0)runDiagnostics.push({stage:'matrix-filter',source:args.option,message:'No exhaustive scenario included the requested option identity.'});
    coverage=triples.map((entry)=>({scenarioId:entry.scenarioId,ruleset:entry.ruleset,species:entry.species.sourcePath,class:entry.class.sourcePath,background:entry.background.sourcePath,status:'planned'}));
    if(runDiagnostics.length===0)await writeFile(join(outputRoot,'coverage.json'),`${JSON.stringify(coverage,null,2)}\n`,'utf8');
  }
  const selectedProfiles=mode==='inventory'||mode==='exhaustive'||mode==='progression'&&args.scenario===undefined?[]:selectSeedProfiles(profiles,args.ruleset,args.scenario);
  if((mode==='seed'||mode==='bounded'||mode==='progression'&&args.scenario!==undefined)&&runDiagnostics.length===0&&selectedProfiles.length===0)runDiagnostics.push({stage:'profile-filter',source:args.scenario??args.ruleset??'filters',message:'No seed profile matched the requested selection.'});
  if(mode==='progression'&&runtime!==undefined&&runDiagnostics.length===0){
    for(const profile of selectedProfiles){
      const record:ManifestScenario={scenarioId:profile.scenarioId,ruleset:profile.ruleset,status:'failure',diagnostics:[]};
      try{
        const seedDocument=await replayScenario(profile,runtime);
        const summary=await runtime.index.getClassSummary(profile.ruleset,profile.class.sourcePath);
        const speciesSummary=await runtime.index.getSpeciesSummary(profile.ruleset,profile.species.sourcePath);
        const backgroundSummary=await runtime.index.getBackgroundSummary(profile.ruleset,profile.background.sourcePath);
        const abilityModifiers=Object.fromEntries(Object.entries(profile.abilityScores.base).map(([ability,value])=>[ability,Math.floor((value+(profile.background.abilityScores?.[ability]??0)-10)/2)])) as Partial<Record<'str'|'dex'|'con'|'int'|'wis'|'cha',number>>;
        const levels=buildProgressionLevels(summary,abilityModifiers).map((entry)=>{const progression=seedDocument.classProgressions?.[0];if(!progression)return{...entry,documentProjection:'unavailable' as const,readinessDiagnostics:['Seed character has no saved class progression.'],projectedDocument:undefined};try{const projectedProgression=trimClassProgression(progression,summary,entry.level);const projected=parseCharacterDocument({...structuredClone(seedDocument),classProgressions:[projectedProgression]});const readinessDiagnostics=validateCharacterCreationReadiness(projected,{species:speciesSummary,class:summary,background:backgroundSummary,warnings:[]});return{...entry,documentProjection:'parsed' as const,readinessDiagnostics,projectedDocument:projected};}catch(error){return{...entry,documentProjection:'invalid' as const,readinessDiagnostics:[error instanceof Error?error.message:String(error)],projectedDocument:undefined};}});
        record.characterFile=`progression/${profile.scenarioId}/levels.json`;
        const target=resolve(outputRoot,record.characterFile);await mkdir(resolve(outputRoot,`progression/${profile.scenarioId}`),{recursive:true});
        await writeFile(target,`${JSON.stringify({scenarioId:profile.scenarioId,ruleset:profile.ruleset,classSourcePath:profile.class.sourcePath,sourceSnapshot:runtime.snapshot,projectionOnly:true,characterJsonGenerated:false,levels:levels.map(({projectedDocument,...level})=>level),levelDocuments:levels.filter((entry)=>entry.projectedDocument!==undefined).map((entry)=>({level:entry.level,file:`levels/level-${String(entry.level).padStart(2,'0')}.json`,readinessDiagnostics:entry.readinessDiagnostics}))},null,2)}\n`,'utf8');
        for(const entry of levels){if(entry.projectedDocument===undefined)continue;const levelDirectory=resolve(outputRoot,`progression/${profile.scenarioId}/levels`);await mkdir(levelDirectory,{recursive:true});await writeFile(resolve(levelDirectory,`level-${String(entry.level).padStart(2,'0')}.json`),`${JSON.stringify({projectionOnly:true,characterJsonGenerated:false,readinessDiagnostics:entry.readinessDiagnostics,document:entry.projectedDocument},null,2)}\n`,'utf8');}
        record.status=levels.every((entry)=>entry.status==='projected'&&entry.documentProjection==='parsed'&&entry.readinessDiagnostics.length===0)?'success':'failure';
        if(record.status==='failure')record.diagnostics.push(...levels.flatMap((entry)=>[...entry.diagnostics.map((message)=>({stage:`level-${entry.level}-projection`,source:profile.class.sourcePath,message})),...entry.readinessDiagnostics.map((message)=>({stage:`level-${entry.level}-readiness`,source:profile.class.sourcePath,message}))]));
      }catch(error){record.diagnostics.push({stage:'progression-audit',source:profile.class.sourcePath,message:error instanceof Error?error.message:String(error)});}
      scenarios.push(record);
    }
    if(args.scenario===undefined){
      const rulesets=args.ruleset?[args.ruleset as CharacterRuleset]:['2014','2024'] as CharacterRuleset[];
      for(const ruleset of rulesets){
        const classes=await runtime.reader.listClasses(ruleset);
        for(const option of classes){
          const record:ManifestScenario={scenarioId:`${ruleset}-${option.identifier??option.id}-progression`,ruleset,status:'failure',diagnostics:[]};
          try{
            const summary=await runtime.index.getClassSummary(ruleset,option.sourcePath);
            const levels=buildProgressionLevels(summary,{str:2,dex:2,con:2,int:2,wis:2,cha:2});
            record.characterFile=`progression/${ruleset}/${option.identifier??option.id}.json`;
            const directory=resolve(outputRoot,`progression/${ruleset}`);await mkdir(directory,{recursive:true});
            await writeFile(resolve(directory,`${option.identifier??option.id}.json`),`${JSON.stringify({ruleset,class:{sourcePath:option.sourcePath,id:option.id,identifier:option.identifier??null,name:option.name},sourceSnapshot:runtime.snapshot,projectionOnly:true,characterJsonGenerated:false,abilityModifiersAssumed:{str:2,dex:2,con:2,int:2,wis:2,cha:2},levels},null,2)}\n`,'utf8');
            record.status=levels.every((entry)=>entry.status==='projected')?'success':'failure';
            if(record.status==='failure')record.diagnostics.push(...levels.filter((entry)=>entry.status==='unsupported').flatMap((entry)=>entry.diagnostics.map((message)=>({stage:`level-${entry.level}`,source:option.sourcePath,message}))));
          }catch(error){record.diagnostics.push({stage:'progression-audit',source:option.sourcePath,message:error instanceof Error?error.message:String(error)});}
          scenarios.push(record);
        }
      }
    }
  }
  for (const profile of runDiagnostics.length>0||mode==='progression'?[]:selectedProfiles) {
    const record: ManifestScenario = { scenarioId: profile.scenarioId, ruleset: profile.ruleset, status: 'failure', diagnostics: [] };
    try {
      record.characterFile = `${profile.ruleset}/${profile.scenarioId}.json`;
      await mkdir(resolve(outputRoot,profile.ruleset),{recursive:true});
      if (runtime === undefined) throw new Error(sourceError ?? 'Test Vault source runtime is unavailable');
      const document = await replayScenario(profile, runtime);
      const target = resolve(outputRoot, record.characterFile);
      if (!target.startsWith(`${outputRoot}/`)) throw new Error('Unsafe character output path');
      await writeFile(target, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
      record.status = 'success';
    } catch (error) {
      delete record.characterFile;
      record.diagnostics.push({ stage: 'scenario-replay', source: [profile.species.sourcePath, profile.class.sourcePath, profile.background.sourcePath].join(', '), message: error instanceof Error ? error.message : String(error) });
    }
    scenarios.push(record);
  }
  if(mode==='exhaustive'&&args.dryRun!==true&&runtime!==undefined&&runDiagnostics.length===0){
    const selectedRulesets=(args.ruleset?[args.ruleset as CharacterRuleset]:['2014','2024'] as CharacterRuleset[]);
    const families={} as Record<CharacterRuleset,{species:CharacterSourceOption[];classes:ClassSourceOption[];backgrounds:CharacterSourceOption[]}>;
    for(const ruleset of selectedRulesets){const [species,classes,backgrounds]=await Promise.all([runtime.reader.listOrigins(ruleset),runtime.reader.listClasses(ruleset),runtime.reader.listBackgrounds(ruleset)]);families[ruleset]={species,classes,backgrounds};}
    const triples=enumerateExhaustiveTriples(selectedRulesets,families,args.option,{species:args.species,classPath:args.classPath,background:args.background});
    if(args.option!==undefined&&triples.length===0)runDiagnostics.push({stage:'matrix-filter',source:args.option,message:'No exhaustive scenario included the requested option identity.'});
    coverage=[];
    for(const triple of triples){
      const row={scenarioId:triple.scenarioId,ruleset:triple.ruleset,species:triple.species.sourcePath,class:triple.class.sourcePath,background:triple.background.sourcePath,status:'planned' as const};
      try{const profile=await createCandidateProfile(triple,runtime);const document=await replayScenario(profile,runtime);const file=`${triple.ruleset}/${triple.scenarioId}.json`;await mkdir(resolve(outputRoot,triple.ruleset),{recursive:true});await writeFile(resolve(outputRoot,file),`${JSON.stringify(document,null,2)}\n`,'utf8');scenarios.push({scenarioId:triple.scenarioId,ruleset:triple.ruleset,status:'success',characterFile:file,diagnostics:[]});coverage.push({...row,status:'generated'});}
      catch(error){const message=error instanceof Error?error.message:String(error);const status=message.toLocaleLowerCase().includes('unsupported')||message.toLocaleLowerCase().includes('invalid class selection cardinality')||message.toLocaleLowerCase().includes('invalid spell choice value')||message.toLocaleLowerCase().includes('choice \"')?'unsupported':'failed';scenarios.push({scenarioId:triple.scenarioId,ruleset:triple.ruleset,status:'failure',diagnostics:[{stage:status==='unsupported'?'choice-support':'scenario-replay',source:`${triple.species.sourcePath}; ${triple.class.sourcePath}; ${triple.background.sourcePath}`,message}]});coverage.push({...row,status});}
    }
    await writeFile(join(outputRoot,'coverage.json'),`${JSON.stringify(coverage,null,2)}\n`,'utf8');
  }
  if(runDiagnostics.length>0)scenarios.push(...(selectedProfiles.length?selectedProfiles:[{scenarioId:'selection-failure',ruleset:(args.ruleset==='2024'?'2024':'2014') as CharacterRuleset}]).map((profile)=>({scenarioId:profile.scenarioId,ruleset:profile.ruleset,status:'failure' as const,diagnostics:runDiagnostics})));
  const manifest = { runId, timestamp: new Date().toISOString(), runMode: mode, harnessVersion, selectedFilters, ...(coverage===undefined?{}:{coverageFile:'coverage.json',coverageCount:coverage.length,coverageStatusCounts:args.dryRun?{planned:coverage.length}:{generated:coverage.filter((entry)=>entry.status==='generated').length,failed:coverage.filter((entry)=>entry.status==='failed').length,unsupported:coverage.filter((entry)=>entry.status==='unsupported').length}}), selectedProfiles: selectedProfiles.map((profile) => profile.scenarioId), ...(inventory===undefined?{}:{inventoryFile:'inventory.json',inventoryCount:Array.isArray(inventory)?inventory.length:0}), source: { snapshot: runtime?.snapshot ?? null, sourceDirectory: runtime === undefined ? '.obsidian/plugins/guided-character-sheet/sources' : relative(vault, runtime.sourceRoot).split(requireSeparator()).join('/') }, scenarios, status: scenarios.every((s) => s.status === 'success') ? 'success' : 'failure' };
  await writeFile(join(outputRoot,'manifest.json'), `${JSON.stringify(manifest,null,2)}\n`, 'utf8');
  console.log(`Character harness ${manifest.status}: ${outputRoot}`);
  for (const scenario of scenarios) for (const diagnostic of scenario.diagnostics) console.error(`${scenario.scenarioId} [${diagnostic.stage}] ${diagnostic.source}: ${diagnostic.message}`);
  return manifest.status === 'success' ? 0 : 1;
}

async function replayScenario(profile: SeedProfile, runtime: Awaited<ReturnType<typeof openHarnessSources>>) {
  const snapshot=runtime.snapshot;
  let document=createCharacterDocument(profile.scenarioId,snapshot);
  document=withRuleset(document,profile.ruleset);
  const species=(await runtime.index.listSpecies(profile.ruleset)).find((entry)=>entry.sourcePath===profile.species.sourcePath);
  if(!species) throw new Error(`Species source not found: ${profile.species.sourcePath}`);
  document=withOrigin(document,{sourcePath:species.sourcePath,identifier:species.identifier??'',id:species.id});
  const speciesSummary=await runtime.index.getSpeciesSummary(profile.ruleset,species.sourcePath);
  let speciesConfig=buildSpeciesConfiguration(speciesSummary,snapshot,1);
  for(const [key,values] of Object.entries(profile.species.choices)){const choice=speciesConfig.choices.find((entry)=>entry.key===key||entry.source.id===key);if(!choice)throw new Error(`Missing species choice ${key} at ${species.sourcePath}; available: ${speciesConfig.choices.map((entry)=>entry.key).join(', ')}`);speciesConfig=setSpeciesChoice(speciesConfig,choice.key,values);}
  if(profile.species.size&&speciesConfig.size&&speciesConfig.size.options.length>1) speciesConfig=setSpeciesSize(speciesConfig,profile.species.size);
  for(const [key,values] of Object.entries(profile.species.spellChoices??{})){const available=getAvailableSpeciesSpellChoices(speciesConfig);const choice=available.find((entry)=>entry.key===key);if(!choice)throw new Error(`Species spell choice unavailable: ${key}`);speciesConfig=setSpeciesSpellChoice(speciesConfig,key,values);const ability=profile.species.spellAbilities?.[key];if(ability)speciesConfig=setSpeciesSpellcastingAbility(speciesConfig,key,ability); }
  if(profile.species.featAdvancementId){const choice=speciesConfig.choices.find((entry)=>entry.source.id===profile.species.featAdvancementId);if(!choice)throw new Error(`Missing species feat choice ${profile.species.featAdvancementId}`);const option=choice.options.find((entry)=>entry.source.id===profile.species.featId);if(!option)throw new Error(`Species feat ${profile.species.featId} unavailable at ${species.sourcePath}`);speciesConfig=setSpeciesChoice(speciesConfig,choice.key,[option.value]);}
  document=withSpeciesConfiguration(document,speciesConfig);
  const classSource=(await runtime.index.listClasses(profile.ruleset)).find((entry)=>entry.sourcePath===profile.class.sourcePath);
  if(!classSource) throw new Error(`Class source not found: ${profile.class.sourcePath}`);
  const rawClassSummary=await runtime.index.getClassSummary(profile.ruleset,classSource.sourcePath);const sourceSpellLists=Array.isArray(rawClassSummary.spellcasting?.spellLists)?rawClassSummary.spellcasting.spellLists.filter((value):value is string=>typeof value==='string'):[(rawClassSummary.source.identifier??'').toLocaleLowerCase()];const classSummary={...rawClassSummary,spellOptions:rawClassSummary.spellOptions?.length?rawClassSummary.spellOptions:await runtime.index.searchSpells({ruleset:profile.ruleset,spellLists:sourceSpellLists})};
  let classConfig=buildClassConfiguration(classSummary,snapshot,1);
  for(const choice of classConfig.choices){const values=profile.class.choices[choice.advancementId];if(values===undefined)throw new Error(`Missing explicit class selection for advancement ${choice.advancementId} (${classSource.sourcePath})`);
    if(choice.kind==='trait'||choice.kind==='expertise') classConfig=setClassSelection(classConfig,{...choice,selected:values} as ClassAdvancementSelection);
    else if(choice.kind==='item') { const advancement=classSummary.advancements.find((entry)=>entry.id===choice.advancementId); const selected=values.map((id)=>advancement?.dependencies.find((entry)=>entry.source?.id===id)?.source).filter((value):value is NonNullable<typeof value>=>value!==undefined); if(selected.length!==values.length)throw new Error(`Invalid class item selection ${choice.advancementId}`); classConfig=setClassSelection(classConfig,{...choice,selected} as ClassAdvancementSelection); }
    else if(choice.kind==='spell') { const selected=values.map((id)=>choice.options?.find((option)=>option.source.id===id)?.source).filter((value):value is NonNullable<typeof value>=>value!==undefined); if(selected.length!==values.length)throw new Error(`Invalid class spell selection ${choice.advancementId}`); classConfig=setClassSelection(classConfig,{...choice,selected} as ClassAdvancementSelection); }
    else if(choice.kind==='subclass') { const selected=choice.options.find((option)=>option.id===values[0]);if(!selected)throw new Error(`Invalid subclass choice ${choice.advancementId}`);classConfig=setClassSelection(classConfig,{...choice,selected} as ClassAdvancementSelection); }
    else throw new Error(`Harness profile does not support class choice ${choice.kind}: ${choice.advancementId}`);
  }
  document=withClassProgression(document,toClassProgressionSelection(classConfig));
  const backgroundSource=(await runtime.index.listBackgrounds(profile.ruleset)).find((entry)=>entry.sourcePath===profile.background.sourcePath);
  if(!backgroundSource)throw new Error(`Background source not found: ${profile.background.sourcePath}`);
  const background=await runtime.index.getBackgroundSummary(profile.ruleset,backgroundSource.sourcePath);
  document=withBackground(document,{sourcePath:backgroundSource.sourcePath,identifier:backgroundSource.identifier??'',id:backgroundSource.id});
  if(profile.background.languages.length) document=withBackgroundLanguages(document,profile.background.languages,background.languageChoices.reduce((sum,choice)=>sum+choice.count,0));
  if(profile.background.abilityScores){const config=buildBackgroundAbilityConfiguration(background);if(config.kind!=='choice')throw new Error(`Background ability choice unavailable: ${backgroundSource.sourcePath}`);document=withBackgroundAbilityScores(document,createBackgroundAbilitySelection(config,profile.background.abilityScores as never),config);}
  let featConfig=buildGrantedFeatConfiguration(background.grantedFeat);if(featConfig.kind==='choice'){const pending={...(profile.background.grantedFeatChoices??{})};for(let pass=0;pass<featConfig.spellChoices.length+1&&Object.keys(pending).length>0;pass++){let changed=false;for(const choice of getAvailableGrantedFeatSpellChoices(featConfig)){const values=pending[choice.key];if(!values)continue;const spellChoice=getAvailableGrantedFeatSpellChoices(featConfig).find((entry)=>entry.key===choice.key);if(!spellChoice)throw new Error(`Background feat spell choice unavailable: ${choice.key}`);const selections=values.map((value)=>{const option=spellChoice.options.find((candidate)=>candidate.value===value);if(option===undefined)throw new Error(`Invalid background feat choice value ${value}`);return option.source.type==='spell-list'?value:option.source;});featConfig=setGrantedFeatSpellChoice(featConfig,choice.key,selections);const ability=profile.background.grantedFeatAbilities?.[choice.key];if(ability)featConfig=setGrantedFeatSpellcastingAbility(featConfig,ability);delete pending[choice.key];changed=true;}if(!changed)break;}if(Object.keys(pending).length>0)throw new Error(`Background feat spell choices unavailable: ${Object.keys(pending).join(', ')}`);document=withBackgroundGrantedFeat(document,toGrantedFeatSelection(featConfig),featConfig);}else if(featConfig.kind==='unsupported')throw new Error(`Unsupported background granted feat: ${featConfig.reason}`);
  const scores={method:profile.abilityScores.method,base:profile.abilityScores.base,manual:profile.abilityScores.manual} as const;
  document=withAbilityScores(document,scores as never);
  const classEquipment=await chooseEquipment(classSummary.startingEquipment,runtime,profile.ruleset);
  document=withClassEquipment(document,classEquipment.selection);
  document=withInventory(document,replaceInventorySource(document.inventory??emptyInventory(),classSummary.source.sourcePath,flattenSelectedEquipment(classEquipment.summary.roots,classEquipment.selection,{sourcePath:classSummary.source.sourcePath,packageNodeId:classSummary.source.id})));
  const backgroundEquipment=await chooseEquipment(background.startingEquipment,runtime,profile.ruleset);
  document=withBackgroundEquipment(document,backgroundEquipment.selection);
  document=withInventory(document,replaceInventorySource(document.inventory??emptyInventory(),background.source.sourcePath,flattenSelectedEquipment(backgroundEquipment.summary.roots,backgroundEquipment.selection,{sourcePath:background.source.sourcePath,packageNodeId:background.source.id})));
  const sources={species:speciesSummary,class:classSummary,background,warnings:[]};
  const errors=validateCharacterCreationReadiness(document,sources);
  if(errors.length)throw new Error(`Readiness validation failed: ${errors.join(' | ')}`);
  return parseCharacterDocument(document);
}
async function chooseEquipment(packageSummary: EquipmentPackageSummary|undefined,runtime: Awaited<ReturnType<typeof openHarnessSources>>,ruleset:CharacterRuleset):Promise<{summary:EquipmentPackageSummary;selection:EquipmentSelection}>{if(!packageSummary)throw new Error('Starting equipment source is unavailable');const summary=await resolveStartingEquipmentItems(packageSummary,(key)=>key.startsWith('Compendium.')?runtime.index.getByUuid(key):Promise.resolve(null));const selected:Record<string,string>={};const semantic:EquipmentSelection['semantic']={};const walk=async(node:EquipmentPackageNode):Promise<void>=>{if(node.type==='OR'){const child=node.children?.find((entry)=>entry.diagnostics.length===0);if(!child)throw new Error(`No valid equipment option at ${node.nodeId}`);if((node.children?.length??0)>1)selected[node.nodeId]=child.nodeId;await walk(child);return;}if(node.type==='AND'){for(const child of node.children??[])await walk(child);return;}if(node.type==='linked'&&node.key?.startsWith('Compendium.')&&!node.item)throw new Error(`Unsupported unresolved equipment source ${node.key}`);if(node.semantic){const selector=equipmentSelector(node);const items=await runtime.index.resolveSelector(selector,ruleset);if(!items[0])throw new Error(`No source item for equipment selector ${node.semantic.selector}`);semantic[node.nodeId]=items[0];}};for(const root of summary.roots)await walk(root);return{summary,selection:{selected,semantic}};}
async function createCandidateProfile(triple:ExhaustiveTriple,runtime:Awaited<ReturnType<typeof openHarnessSources>>):Promise<SeedProfile>{
 const ruleset=triple.ruleset,snapshot=runtime.snapshot;const speciesSummary=await runtime.index.getSpeciesSummary(ruleset,triple.species.sourcePath);const speciesConfig=buildSpeciesConfiguration(speciesSummary,snapshot,1);const usedSpeciesValues=new Set(speciesConfig.grants.map((grant)=>grant.source.id).filter((value)=>value.startsWith('languages:')).map(languageSelectorKey));const speciesChoices=Object.fromEntries(speciesConfig.choices.map((choice)=>{const count=choice.count;const selected:string[]=[];for(const option of choice.options){const key=languageSelectorKey(option.value);if(option.value.startsWith('languages:')&&usedSpeciesValues.has(key))continue;selected.push(option.value);if(option.value.startsWith('languages:'))usedSpeciesValues.add(key);if(selected.length===count)break;}if(selected.length!==count)throw new Error(`Unsupported empty species choice ${choice.key}`);return[choice.source.id,selected];}));
 const spellChoices:Record<string,string[]>={},spellAbilities:Record<string,string>={};let workingSpecies=speciesConfig;for(let pass=0;pass<speciesConfig.spellChoices.length+1;pass++){let changed=false;for(const choice of getAvailableSpeciesSpellChoices(workingSpecies)){if(choice.selected.length>0)continue;const selected=choice.options.slice(0,choice.count).map((option)=>option.value);if(selected.length!==choice.count)throw new Error(`Unsupported species spell choice ${choice.key}`);workingSpecies=setSpeciesSpellChoice(workingSpecies,choice.key,selected);spellChoices[choice.key]=selected;const ability=choice.abilityOptions[0];if(ability){workingSpecies=setSpeciesSpellcastingAbility(workingSpecies,choice.key,ability);spellAbilities[choice.key]=ability;}changed=true;}if(!changed)break;}
 const rawClassSummary=await runtime.index.getClassSummary(ruleset,triple.class.sourcePath);const sourceSpellLists=Array.isArray(rawClassSummary.spellcasting?.spellLists)?rawClassSummary.spellcasting.spellLists.filter((value):value is string=>typeof value==='string'):[(rawClassSummary.source.identifier??'').toLocaleLowerCase()];const classSummary={...rawClassSummary,spellOptions:rawClassSummary.spellOptions?.length?rawClassSummary.spellOptions:await runtime.index.searchSpells({ruleset,spellLists:sourceSpellLists})};const classConfig=buildClassConfiguration(classSummary,snapshot,1);const classChoices:Record<string,string[]>={};const priorSkills:string[]=[];const usedLanguages=new Set([...(classSummary.proficiencies?.languages??[]),'languages:standard:common'].map(languageSelectorKey));for(const choice of classConfig.choices){if(choice.kind==='trait'||choice.kind==='expertise'){const candidates=await selectionCandidates(choice.configuredPool??[],runtime,ruleset);let selected=candidates;if(choice.kind==='expertise')selected=candidates.filter((value)=>priorSkills.includes(value)||/^skills:(acr|ani|arc|ath|dec|his|ins|itm|inv|med|nat|prc|prf|per|rel|slt|ste|sur)$/.test(value)).slice(0,choiceCount(classSummary.advancements.find((entry)=>entry.id===choice.advancementId)?.raw.configuration));else{const uniqueCandidates=choice.configuredPool?.some((value)=>value.startsWith('languages:'))?candidates.filter((value)=>!usedLanguages.has(languageSelectorKey(value))):candidates;selected=uniqueCandidates.slice(0,choiceCount(classSummary.advancements.find((entry)=>entry.id===choice.advancementId)?.raw.configuration));}if(!selected.length)throw new Error(`Unsupported empty class choice ${choice.advancementId}`);classChoices[choice.advancementId]=selected;for(const value of selected)if(value.startsWith('languages:'))usedLanguages.add(languageSelectorKey(value));if(choice.configuredPool?.some((value)=>value.startsWith('skills:')))priorSkills.push(...selected);}
 else if(choice.kind==='item'){const advancement=classSummary.advancements.find((entry)=>entry.id===choice.advancementId);const count=choiceCount(advancement?.raw.configuration);const selected=(advancement?.dependencies.flatMap((dependency)=>dependency.source?[dependency.source]:[])??[]).slice(0,count).map((source)=>source.id);if(!selected.length)throw new Error(`Unsupported empty class item choice ${choice.advancementId}`);classChoices[choice.advancementId]=selected;}
 else if(choice.kind==='spell'){const selected=(choice.options??[]).slice(0,choice.count??0).map((option)=>option.source.id);if(selected.length!==(choice.count??0))throw new Error(`Unsupported empty class spell choice ${choice.advancementId}`);classChoices[choice.advancementId]=selected;}
 else if(choice.kind==='subclass'){const selected=choice.options[0]?.id;if(!selected)throw new Error(`Unsupported empty subclass choice ${choice.advancementId}`);classChoices[choice.advancementId]=[selected];}}
 const background=await runtime.index.getBackgroundSummary(ruleset,triple.background.sourcePath);const backgroundOptions=getBackgroundLanguageOptions(background).map((option)=>option.value);const known=new Set([...(background.languages??[]),...(classSummary.proficiencies?.languages??[]),...speciesConfig.grants.map((grant)=>grant.source.id),...Object.values(speciesChoices).flat().filter((v)=>v.startsWith('languages:')),...Object.values(classChoices).flat().filter((v)=>v.startsWith('languages:'))].map(languageSelectorKey));const required=background.languageChoices.reduce((total,choice)=>total+choice.count,0);const languages=[...new Map(backgroundOptions.filter((value)=>!known.has(languageSelectorKey(value))).map((value)=>[languageSelectorKey(value),value])).values()].slice(0,required);if(languages.length!==required)throw new Error(`Unsupported background language choices at ${background.source.sourcePath}`);
 const bgAbility=buildBackgroundAbilityConfiguration(background);const abilityScores=bgAbility.kind==='choice'?Object.fromEntries(bgAbility.eligibleAbilities.slice(0,bgAbility.points).map((ability)=>[ability,1])):undefined;const bgFeat=buildGrantedFeatConfiguration(background.grantedFeat);const grantedFeatChoices:Record<string,string[]>={},grantedFeatAbilities:Record<string,string>={};if(bgFeat.kind==='choice'){let active=bgFeat;for(let pass=0;pass<bgFeat.spellChoices.length+1;pass++){let changed=false;for(const choice of getAvailableGrantedFeatSpellChoices(active)){if(grantedFeatChoices[choice.key])continue;const selected=choice.options.slice(0,choice.count).map((option)=>option.value);if(selected.length!==choice.count)throw new Error(`Unsupported granted-feat choice ${choice.key}`);grantedFeatChoices[choice.key]=selected;const selections=selected.map((value)=>{const option=choice.options.find((candidate)=>candidate.value===value);if(!option)throw new Error(`Unsupported granted-feat choice value ${value}`);return option.source.type==='spell-list'?value:option.source;});active=setGrantedFeatSpellChoice(active,choice.key,selections);if(choice.abilityOptions.length){const ability=choice.abilityOptions[0]!;grantedFeatAbilities[choice.key]=ability;active=setGrantedFeatSpellcastingAbility(active,ability);}changed=true;}if(!changed)break;}}else if(bgFeat.kind==='unsupported')throw new Error(`Unsupported granted feat: ${bgFeat.reason}`);
 return{scenarioId:triple.scenarioId,ruleset,species:{sourcePath:triple.species.sourcePath,choices:speciesChoices,spellChoices,spellAbilities,size:speciesConfig.size?.options[0]},class:{sourcePath:triple.class.sourcePath,choices:classChoices},background:{sourcePath:triple.background.sourcePath,languages,...(abilityScores?{abilityScores}:{}),grantedFeatChoices,grantedFeatAbilities},abilityScores:{method:'standard-array',base:{str:15,dex:14,con:13,int:12,wis:10,cha:8},manual:{str:0,dex:0,con:0,int:0,wis:0,cha:0}},equipment:{class:'first-valid-option',background:'first-valid-option'}};
}
async function selectionCandidates(pool:string[],runtime:Awaited<ReturnType<typeof openHarnessSources>>,ruleset:CharacterRuleset):Promise<string[]>{const values:string[]=[];for(const selector of pool){if(!selector.endsWith(':*')){values.push(selector);continue;}if(selector==='skills:*'){values.push('skills:ath','skills:acr','skills:arc','skills:sur');continue;}if(selector.startsWith('languages:')){values.push(...languageSelectorOptions(selector).map((option)=>option.value));continue;}const items=await runtime.index.resolveSelector(selector,ruleset);values.push(...items.map((item)=>`${selector.slice(0,-1)}${item.identifier??item.id}`));}return[...new Set(values)];}
function choiceCount(configuration:unknown):number{if(typeof configuration!=='object'||configuration===null)return 1;const value=(configuration as Record<string,unknown>).choices;if(typeof value==='number')return value;if(Array.isArray(value)){const count=(value[0] as Record<string,unknown>|undefined)?.count;return typeof count==='number'?count:1;}if(typeof value==='object'&&value!==null){for(const entry of Object.values(value)){if(typeof entry==='object'&&entry!==null&&typeof (entry as Record<string,unknown>).count==='number')return (entry as Record<string,number>).count;}}return 1;}
function buildProgressionLevels(summary:ClassSourceSummary,abilityModifiers:Partial<Record<'str'|'dex'|'con'|'int'|'wis'|'cha',number>>){return Array.from({length:20},(_,index)=>index+1).map((level)=>{const projection=projectClassLevelProgression(summary,level,{abilityModifiers});const eligible=summary.advancements.filter((entry)=>entry.level<=level&&(entry.classRestriction===undefined||entry.classRestriction==='primary'));const eligibleIds=new Set(eligible.map((entry)=>entry.id));const advancements=summary.advancements.filter((entry)=>entry.classRestriction===undefined||entry.classRestriction==='primary').map((entry)=>({id:entry.id,level:entry.level,title:entry.title,classRestriction:entry.classRestriction??null,eligibleAtLevel:eligibleIds.has(entry.id)}));const futureLeak=advancements.some((entry)=>entry.eligibleAtLevel&&entry.level>level);return{level,status:projection.diagnostics.length===0&&!futureLeak?'projected' as const:'unsupported' as const,spellcasting:projection.spellcasting??null,advancements,diagnostics:[...projection.diagnostics,...(futureLeak?[`Advancement eligibility invariant failed at level ${level}.`]:[])]};});}
function equipmentSelector(node:EquipmentPackageNode):string{if(node.semantic?.category==='weapon'){const value=node.semantic.selector.toLowerCase();return value.includes('martial')||value==='mar'?'weapon:mar:*':value.includes('simple')||value==='sim'?'weapon:sim:*':'weapon:*';}if(node.semantic?.category==='tool')return `tool:${node.semantic.selector.replace(/:\*$/,'')}:*`;if(node.semantic?.category==='armor')return `armor:${node.semantic.selector.replace(/:\*$/,'')}:*`;if(node.semantic?.category==='focus')return 'focus:*';return `${node.semantic?.category??'*'}:*`; }
function requireSeparator():string{return process.platform==='win32'?'\\':'/';}
