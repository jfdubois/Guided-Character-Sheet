import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openHarnessSources } from '../tools/character-harness-source';

const temporaryRoots: string[] = [];
afterEach(async () => { await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
async function temporaryVault(): Promise<string> { const root = await mkdtemp(join(tmpdir(), 'character-harness-')); temporaryRoots.push(root); return root; }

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
