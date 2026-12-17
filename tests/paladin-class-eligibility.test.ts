import { beforeAll, describe, expect, it } from 'vitest';
import { buildClassConfiguration, restoreClassConfiguration, setClassSelection, toClassProgressionSelection } from '../src/class-configuration';
import type { ClassSourceSummary } from '../src/character-sources';
import { createPinnedSourceIndex } from './support/pinned-foundry-source';

const snapshot = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', commit: 'a'.repeat(40), systemVersion: '6.0.0' };

describe('2024 Paladin fighting style eligibility', () => {
  let summary: ClassSourceSummary;
  let styleId: string;
  let cantripId: string;

  beforeAll(async () => {
    summary = await createPinnedSourceIndex().getClassSummary('2024', 'packs/_source/classes24/paladin/paladin.yml');
    const cantrips = summary.advancements.find((entry) => entry.requiresChoice?.value.endsWith('.phbfstBlessedWar'));
    if (cantrips?.requiresChoice === undefined) throw new Error('Expected the source-defined Blessed Warrior cantrip choice');
    cantripId = cantrips.id;
    styleId = cantrips.requiresChoice.key.replace('class:', '');
  });

  it('keeps Fighting Style and its cantrips out of new level-one selections', () => {
    const configuration = buildClassConfiguration(summary, snapshot, 1);
    expect(configuration.selections.map((selection) => selection.advancementId)).not.toContain(styleId);
    expect(configuration.selections.map((selection) => selection.advancementId)).not.toContain(cantripId);
  });

  it('restores a level-one draft with empty legacy choices without diagnostics', () => {
    const configuration = buildClassConfiguration(summary, snapshot, 1);
    const styleChoices = buildClassConfiguration(summary, snapshot, 2).selections.filter((selection) => [styleId, cantripId].includes(selection.advancementId));
    const progression = toClassProgressionSelection(configuration);
    const selections = progression.selections.filter((selection) => ![styleId, cantripId].includes(selection.advancementId));
    const restored = restoreClassConfiguration({ ...progression, selections: [...selections, ...styleChoices] }, { class: configuration.class, summary, configuration });
    expect(restored.diagnostics).toEqual([]);
    expect(restored.selections.map((selection) => selection.advancementId)).toEqual(selections.map((selection) => selection.advancementId));
  });

  it('accepts the cantrip choice only after Blessed Warrior is selected at level two', () => {
    const configuration = buildClassConfiguration(summary, snapshot, 2);
    const fightingStyle = configuration.choices.find((selection) => selection.advancementId === styleId);
    const cantrips = configuration.selections.find((selection) => selection.advancementId === cantripId);
    const warrior = summary.advancements.find((entry) => entry.id === styleId)?.dependencies.find((dependency) => dependency.source?.name === 'Blessed Warrior')?.source;
    const cantrip = cantrips?.kind === 'spell' ? cantrips.options?.[0]?.source : undefined;
    if (fightingStyle?.kind !== 'item' || cantrips?.kind !== 'spell' || warrior == null || cantrip === undefined) throw new Error('Expected level-two Fighting Style options');
    expect(configuration.choices).not.toContain(cantrips);
    expect(() => setClassSelection(configuration, { ...cantrips, selected: [cantrip] })).toThrow();
    const withStyle = setClassSelection(configuration, { ...fightingStyle, selected: [warrior] });
    const withCantrip = setClassSelection(withStyle, { ...cantrips, selected: [cantrip] });
    const restored = restoreClassConfiguration(toClassProgressionSelection(withCantrip), { class: configuration.class, summary, configuration });
    expect(restored.diagnostics).toEqual([]);
    expect(restored.choices).toContainEqual(expect.objectContaining({ advancementId: cantripId, selected: [cantrip] }));
  });
});
