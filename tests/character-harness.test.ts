import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openHarnessSources } from '../tools/character-harness-source';
import { optionMatchesIdentity, selectSeedProfiles } from '../tools/character-harness';

const temporaryRoots: string[] = [];
afterEach(async () => { await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
async function temporaryVault(): Promise<string> { const root = await mkdtemp(join(tmpdir(), 'character-harness-')); temporaryRoots.push(root); return root; }

describe('bounded harness filters', () => {
  it('matches scenario identity and ruleset without inventing unmatched profiles', () => {
    const profiles = [{ scenarioId: 'seed-2014', ruleset: '2014' }, { scenarioId: 'seed-2024', ruleset: '2024' }] as never;
    expect(selectSeedProfiles(profiles, '2014').map((profile) => profile.scenarioId)).toEqual(['seed-2014']);
    expect(selectSeedProfiles(profiles, '2014', 'missing')).toEqual([]);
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
