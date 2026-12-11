import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { parseCharacterDocument, createCharacterDocument, withAbilityScores, withBackground, withBackgroundAbilityScores, withBackgroundEquipment, withBackgroundLanguages, withClassEquipment, withClassProgression, withOrigin, withRuleset, withSpeciesConfiguration, withInventory } from '../src/character-model';
import { buildClassConfiguration, setClassSelection, toClassProgressionSelection, type ClassAdvancementSelection } from '../src/class-configuration';
import { buildSpeciesConfiguration, setSpeciesChoice, setSpeciesSize } from '../src/species-configuration';
import { buildBackgroundAbilityConfiguration, createBackgroundAbilitySelection } from '../src/background-ability-configuration';
import { flattenSelectedEquipment, emptyInventory, replaceInventorySource, type EquipmentSelection } from '../src/inventory';
import { resolveStartingEquipmentItems, type EquipmentPackageNode, type EquipmentPackageSummary } from '../src/equipment';
import { validateCharacterCreationReadiness } from '../src/character-creation-readiness';
import { openHarnessSources } from './character-harness-source';
import type { CharacterRuleset } from '../src/character-model';

interface SeedProfile { scenarioId: string; ruleset: CharacterRuleset; species: { sourcePath: string; choices: Record<string,string[]>; featAdvancementId?: string; featId?: string; size?: string }; class: { sourcePath: string; choices: Record<string,string[]> }; background: { sourcePath: string; languages: string[]; abilityScores?: Record<string,number> }; abilityScores: { method: 'standard-array'; base: Record<string,number>; manual: Record<string,number> }; equipment: { class: string; background: string }; }
interface ManifestScenario { scenarioId: string; ruleset: CharacterRuleset; status: 'success'|'failure'; characterFile?: string; diagnostics: Array<{stage:string;source?:string;message:string}>; }

export async function runHarness(args: { vault: string; output: string }): Promise<number> {
  const runId = `run-${new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)}`;
  const outputRoot = resolve(args.output || '.planning/output', runId);
  const repoRoot = process.cwd();
  const allowedOutput = resolve(repoRoot, '.planning/output');
  const outputRel = relative(allowedOutput, outputRoot);
  if (outputRel.startsWith('..') || isAbsolute(outputRel)) throw new Error(`Output must remain under ${allowedOutput}`);
  const vault = resolve(args.vault || 'TEST-Vault');
  const profiles = JSON.parse(await readFile(resolve(repoRoot, 'tools/character-harness-seeds.json'),'utf8')).profiles as SeedProfile[];
  const harnessVersion = (JSON.parse(await readFile(resolve(repoRoot, 'package.json'),'utf8')) as { version: string }).version;
  await mkdir(outputRoot, { recursive: true });
  let runtime: Awaited<ReturnType<typeof openHarnessSources>> | undefined;
  let sourceError: string | undefined;
  try { runtime = await openHarnessSources(vault); } catch (error) { sourceError = error instanceof Error ? error.message : String(error); }
  const scenarios: ManifestScenario[] = [];
  for (const profile of profiles) {
    const record: ManifestScenario = { scenarioId: profile.scenarioId, ruleset: profile.ruleset, status: 'failure', diagnostics: [] };
    try {
      record.characterFile = `${profile.scenarioId}.json`;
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
  const manifest = { runId, timestamp: new Date().toISOString(), runMode: 'seed', harnessVersion, selectedProfiles: profiles.map((profile) => profile.scenarioId), source: { snapshot: runtime?.snapshot ?? null, sourceDirectory: runtime === undefined ? '.obsidian/plugins/guided-character-sheet/sources' : relative(vault, runtime.sourceRoot).split(requireSeparator()).join('/') }, scenarios, status: scenarios.every((s) => s.status === 'success') ? 'success' : 'failure' };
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
  if(profile.species.featAdvancementId){const choice=speciesConfig.choices.find((entry)=>entry.source.id===profile.species.featAdvancementId);if(!choice)throw new Error(`Missing species feat choice ${profile.species.featAdvancementId}`);const option=choice.options.find((entry)=>entry.source.id===profile.species.featId);if(!option)throw new Error(`Species feat ${profile.species.featId} unavailable at ${species.sourcePath}`);speciesConfig=setSpeciesChoice(speciesConfig,choice.key,[option.value]);}
  document=withSpeciesConfiguration(document,speciesConfig);
  const classSource=(await runtime.index.listClasses(profile.ruleset)).find((entry)=>entry.sourcePath===profile.class.sourcePath);
  if(!classSource) throw new Error(`Class source not found: ${profile.class.sourcePath}`);
  const classSummary=await runtime.index.getClassSummary(profile.ruleset,classSource.sourcePath);
  let classConfig=buildClassConfiguration(classSummary,snapshot,1);
  for(const choice of classConfig.choices){const values=profile.class.choices[choice.advancementId];if(values===undefined)throw new Error(`Missing explicit class selection for advancement ${choice.advancementId} (${classSource.sourcePath})`);
    if(choice.kind==='trait'||choice.kind==='expertise') classConfig=setClassSelection(classConfig,{...choice,selected:values} as ClassAdvancementSelection);
    else if(choice.kind==='item') { const advancement=classSummary.advancements.find((entry)=>entry.id===choice.advancementId); const selected=values.map((id)=>advancement?.dependencies.find((entry)=>entry.source?.id===id)?.source).filter((value):value is NonNullable<typeof value>=>value!==undefined); if(selected.length!==values.length)throw new Error(`Invalid class item selection ${choice.advancementId}`); classConfig=setClassSelection(classConfig,{...choice,selected} as ClassAdvancementSelection); }
    else throw new Error(`Harness profile does not support class choice ${choice.kind}: ${choice.advancementId}`);
  }
  document=withClassProgression(document,toClassProgressionSelection(classConfig));
  const backgroundSource=(await runtime.index.listBackgrounds(profile.ruleset)).find((entry)=>entry.sourcePath===profile.background.sourcePath);
  if(!backgroundSource)throw new Error(`Background source not found: ${profile.background.sourcePath}`);
  const background=await runtime.index.getBackgroundSummary(profile.ruleset,backgroundSource.sourcePath);
  document=withBackground(document,{sourcePath:backgroundSource.sourcePath,identifier:backgroundSource.identifier??'',id:backgroundSource.id});
  if(profile.background.languages.length) document=withBackgroundLanguages(document,profile.background.languages,background.languageChoices.reduce((sum,choice)=>sum+choice.count,0));
  if(profile.background.abilityScores){const config=buildBackgroundAbilityConfiguration(background);if(config.kind!=='choice')throw new Error(`Background ability choice unavailable: ${backgroundSource.sourcePath}`);document=withBackgroundAbilityScores(document,createBackgroundAbilitySelection(config,profile.background.abilityScores as never),config);}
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
async function chooseEquipment(packageSummary: EquipmentPackageSummary|undefined,runtime: Awaited<ReturnType<typeof openHarnessSources>>,ruleset:CharacterRuleset):Promise<{summary:EquipmentPackageSummary;selection:EquipmentSelection}>{if(!packageSummary)throw new Error('Starting equipment source is unavailable');const summary=await resolveStartingEquipmentItems(packageSummary,(key)=>key.startsWith('Compendium.')?runtime.index.getByUuid(key):Promise.resolve(null));const selected:Record<string,string>={};const semantic:EquipmentSelection['semantic']={};const walk=async(node:EquipmentPackageNode):Promise<void>=>{if(node.type==='OR'){const child=node.children?.find((entry)=>entry.diagnostics.length===0);if(!child)throw new Error(`No valid equipment option at ${node.nodeId}`);if((node.children?.length??0)>1)selected[node.nodeId]=child.nodeId;await walk(child);return;}if(node.type==='AND'){for(const child of node.children??[])await walk(child);return;}if(node.semantic){const selector=equipmentSelector(node);const items=await runtime.index.resolveSelector(selector,ruleset);if(!items[0])throw new Error(`No source item for equipment selector ${node.semantic.selector}`);semantic[node.nodeId]=items[0];}};for(const root of summary.roots)await walk(root);return{summary,selection:{selected,semantic}};}
function equipmentSelector(node:EquipmentPackageNode):string{if(node.semantic?.category==='weapon'){const value=node.semantic.selector.toLowerCase();return value.includes('martial')||value==='mar'?'weapon:mar:*':value.includes('simple')||value==='sim'?'weapon:sim:*':'weapon:*';}if(node.semantic?.category==='tool')return `tool:${node.semantic.selector.replace(/:\*$/,'')}:*`;if(node.semantic?.category==='armor')return `armor:${node.semantic.selector.replace(/:\*$/,'')}:*`;if(node.semantic?.category==='focus')return 'focus:*';return `${node.semantic?.category??'*'}:*`; }
function requireSeparator():string{return process.platform==='win32'?'\\':'/';}
