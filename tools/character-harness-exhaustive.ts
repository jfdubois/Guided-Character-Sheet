import type { CharacterRuleset } from '../src/character-model';
import type { CharacterSourceOption, ClassSourceOption } from '../src/character-sources';
function optionMatchesIdentity(option: Pick<CharacterSourceOption, 'sourcePath'|'id'|'identifier'|'name'>, identity: string): boolean { const normalized=identity.toLocaleLowerCase();return [option.sourcePath,option.id,option.identifier,option.name].some((value)=>value.toLocaleLowerCase()===normalized); }

export interface ExhaustiveTriple { scenarioId: string; ruleset: CharacterRuleset; species: CharacterSourceOption; class: ClassSourceOption; background: CharacterSourceOption; }
export function enumerateExhaustiveTriples(rulesets: CharacterRuleset[], families: Partial<Record<CharacterRuleset,{species:CharacterSourceOption[];classes:ClassSourceOption[];backgrounds:CharacterSourceOption[]}>>, identity?: string, filters: {species?:string;classPath?:string;background?:string} = {}): ExhaustiveTriple[] {
  const result: ExhaustiveTriple[]=[];
  for(const ruleset of rulesets){
    const family=families[ruleset];if(!family)continue;
    const speciesMatches=family.species.filter((option)=>identity!==undefined&&optionMatchesIdentity(option,identity));
    const classMatches=family.classes.filter((option)=>identity!==undefined&&optionMatchesIdentity(option,identity));
    const backgroundMatches=family.backgrounds.filter((option)=>identity!==undefined&&optionMatchesIdentity(option,identity));
    const species=filters.species?family.species.filter((option)=>optionMatchesIdentity(option,filters.species!)):identity===undefined||speciesMatches.length===0?family.species:speciesMatches;
    const classes=filters.classPath?family.classes.filter((option)=>optionMatchesIdentity(option,filters.classPath!)):identity===undefined||classMatches.length===0?family.classes:classMatches;
    const backgrounds=filters.background?family.backgrounds.filter((option)=>optionMatchesIdentity(option,filters.background!)):identity===undefined||backgroundMatches.length===0?family.backgrounds:backgroundMatches;
    for(const origin of species)for(const classOption of classes)for(const background of backgrounds){
      const safe=(value:string)=>value.toLocaleLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
      const scenarioId=`${ruleset}-${safe(origin.identifier||origin.id)}-${safe(classOption.identifier||classOption.id)}-${safe(background.identifier||background.id)}`;
      result.push({scenarioId,ruleset,species:origin,class:classOption,background});
    }
  }
  return result.sort((left,right)=>left.ruleset.localeCompare(right.ruleset)||left.scenarioId.localeCompare(right.scenarioId));
}
