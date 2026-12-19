import { describe, expect, it } from 'vitest';
import { createCharacterDocument } from '../src/character-model';
import { validateCharacterCreationReadiness } from '../src/character-creation-readiness';
import { officialConfigurationFixture } from './support/official-configuration';

describe('shared character creation readiness', () => {
  it('reports missing manual-flow selections in their established order', () => {
    const document = createCharacterDocument('Seed', { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', commit: 'a'.repeat(40), systemVersion: '6.0.0' });
    expect(validateCharacterCreationReadiness(document, { warnings: [], configuration: officialConfigurationFixture })).toEqual([
      'Choose a ruleset before creating the character.',
      'Choose a species before creating the character.',
      'Choose exactly one class before creating the character.',
      'Choose a background before creating the character.',
      'Assign ability scores before creating the character.',
      'Choose starting equipment before creating the character.',
      'Species source is unavailable.',
      'Class source is unavailable.',
      'Background source is unavailable.',
    ]);
  });
});
