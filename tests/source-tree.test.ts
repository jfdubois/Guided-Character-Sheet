import { describe, expect, it } from 'vitest';
import { fetchPinnedSourceBundle, fetchSourceSnapshot, fetchSourceTree, pinnedSourceUrl, rawSourceUrl } from '../src/source-tree';

async function gitBlobSha(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const input = new Uint8Array(header.length + bytes.length);
  input.set(header); input.set(bytes, header.length);
  const digest = await crypto.subtle.digest('SHA-1', input);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('GitHub source tree client', () => {
  it('pins official metadata and pack paths to one commit', async () => {
    const request = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' };
    const sha = 'a'.repeat(40);
    const paths = ['system.json', 'module/config.mjs', 'lang/en.json', 'LICENSE.txt', 'packs/_source/races/human.yml'];
    const urls: string[] = [];
    const metadataText: Record<string, string> = {
      'system.json': JSON.stringify({ id: 'dnd5e', version: '6.0.0', packs: [{ name: 'races', path: 'packs/races', type: 'Item' }] }),
      'module/config.mjs': 'DND5E.skills = {}; DND5E.languages = {}; DND5E.currencies = {}; DND5E.defaultCurrency = "gp";',
      'lang/en.json': JSON.stringify({ DND5E: { SkillAcr: 'Acrobatics' } }),
      'LICENSE.txt': 'synthetic license notice',
    };
    const metadataShas = Object.fromEntries(await Promise.all(Object.entries(metadataText).map(async ([path, value]) => [path, await gitBlobSha(value)])));
    const result = await fetchPinnedSourceBundle(request, async (url) => {
      urls.push(url);
      return url.includes('/commits/') ? { sha } : { truncated: false, tree: paths.map((path) => ({ path, type: 'blob', sha: metadataShas[path] ?? 'b'.repeat(40) })) };
    }, async (url) => { urls.push(url); const path = url.split(`/${sha}/`)[1]; return metadataText[path ?? 'system.json'] ?? ''; });
    expect(result.snapshot.commit).toBe(sha);
    expect(result.metadata.system.version).toBe('6.0.0');
    expect(result.metadata.config.defaultCurrency).toBe('gp');
    expect(result.metadata.license.text).toBe('synthetic license notice');
    expect(result.entries.map((entry) => entry.path)).toEqual([...paths].sort((a, b) => a.localeCompare(b)));
    expect(urls[1]).toContain(`/git/trees/${sha}`);
    expect(urls[2]).toContain(`/${sha}/system.json`);
    expect(urls.slice(2)).toHaveLength(4);
    expect(urls.slice(2).every((url) => url.includes(`/${sha}/`))).toBe(true);
    expect(pinnedSourceUrl(request, sha, result.entries[0]!)).toContain(`/${sha}/`);
  });

  it('rejects missing official metadata and unsupported versions', async () => {
    const request = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' };
    const paths = ['system.json', 'module/config.mjs', 'lang/en.json', 'LICENSE.txt', 'packs/_source/races/human.yml'];
    const get = (included: string[]) => async (url: string) => url.includes('/commits/') ? { sha: 'a'.repeat(40) } : { truncated: false, tree: included.map((path) => ({ path, type: 'blob', sha: 'b'.repeat(40) })) };
    await expect(fetchPinnedSourceBundle(request, get(paths.slice(1)), async () => JSON.stringify({ version: '6.0.0' }))).rejects.toThrow('Missing official source metadata');
    await expect(fetchPinnedSourceBundle(request, get(paths), async () => JSON.stringify({ version: '6.2.0' }))).rejects.toThrow(/system\.json/);
  });

  it('resolves a moving ref once and rejects substituted metadata and encoded separator paths', async () => {
    const request = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' };
    const commit = 'a'.repeat(40);
    const metadata: Record<string, string> = {
      'system.json': JSON.stringify({ id: 'dnd5e', version: '6.0.0', packs: [{ name: 'races', path: 'packs/races', type: 'Item' }] }),
      'module/config.mjs': 'DND5E.skills = {}; DND5E.languages = {}; DND5E.currencies = {}; DND5E.defaultCurrency = "gp";',
      'lang/en.json': JSON.stringify({}),
      'LICENSE.txt': 'synthetic license',
    };
    const shas = Object.fromEntries(await Promise.all(Object.entries(metadata).map(async ([path, value]) => [path, await gitBlobSha(value)])));
    let resolutions = 0;
    const requestJson = async (url: string) => {
      if (url.includes('/commits/')) { resolutions += 1; return { sha: resolutions === 1 ? commit : 'b'.repeat(40) }; }
      return { truncated: false, tree: [...Object.keys(metadata), 'packs/_source/races/human.yml'].map((path) => ({ path, type: 'blob', sha: shas[path] ?? 'c'.repeat(40) })) };
    };
    const result = await fetchPinnedSourceBundle(request, requestJson, async (url) => metadata[url.split(`/${commit}/`)[1] ?? 'system.json'] ?? '');
    expect(resolutions).toBe(1);
    expect(result.snapshot.commit).toBe(commit);
    await expect(fetchPinnedSourceBundle(request, async (url) => url.includes('/commits/') ? { sha: commit } : { truncated: false, tree: [...Object.keys(metadata), 'packs/_source/races/human.yml'].map((path) => ({ path, type: 'blob', sha: shas[path] ?? 'c'.repeat(40) })) }, async (url) => url.endsWith('/system.json') ? '{"id":"dnd5e","version":"6.0.0","packs":[]}' : metadata[url.split(`/${commit}/`)[1] ?? 'system.json'] ?? '')).rejects.toThrow('does not match Git blob');
    await expect(fetchPinnedSourceBundle(request, async (url) => url.includes('/commits/') ? { sha: commit } : { truncated: false, tree: [{ path: 'packs/_source/a%2fsecret.yml', type: 'blob', sha: 'd'.repeat(40) }] }, async () => '')).rejects.toThrow('Unsafe source tree path');
  });
  it('reads the tree commit and Foundry system version as a snapshot', async () => {
    const request = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' };
    const snapshot = await fetchSourceSnapshot(request, async (url) => url.includes('/git/trees/') ? { truncated: false, sha: 'a'.repeat(40), tree: [] } : {}, async () => JSON.stringify({ version: '6.0.0' }));
    expect(snapshot).toEqual({ owner: request.owner, repo: request.repo, branch: request.branch, commit: 'a'.repeat(40), systemVersion: '6.0.0' });
  });

  it.each([
    { tree: { truncated: false, sha: 'bad', tree: [] }, system: '{"version":"6.0.0"}' },
    { tree: { truncated: false, sha: 'a'.repeat(40), tree: [] }, system: '{"version":""}' },
  ])('rejects incomplete source snapshots', async ({ tree, system }) => {
    await expect(fetchSourceSnapshot({ owner: 'o', repo: 'r', branch: 'main', prefix: 'packs/_source/' }, async () => tree, async () => system)).rejects.toThrow();
  });
  it('returns only source blobs and preserves nested paths', async () => {
    const result = await fetchSourceTree(
      { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' },
      async () => ({ truncated: false, tree: [
        { path: 'packs/_source/classes/fighter.yml', mode: '100644', type: 'blob', sha: 'a'.repeat(40) },
        { path: 'packs/_source/classes', mode: '040000', type: 'tree', sha: 'b' },
        { path: 'README.md', mode: '100644', type: 'blob', sha: 'c'.repeat(40) },
     ] }),
    );
    expect(result).toEqual([{ path: 'packs/_source/classes/fighter.yml', sha: 'a'.repeat(40) }]);
  });

  it('sorts source blobs by path', async () => {
    const result = await fetchSourceTree(
      { owner: 'o', repo: 'r', branch: 'main', prefix: 'packs/_source/' },
      async () => ({ truncated: false, tree: [
        { path: 'packs/_source/z.yml', type: 'blob', sha: 'b'.repeat(40) },
        { path: 'packs/_source/a.yml', type: 'blob', sha: 'a'.repeat(40) },
      ] }),
    );
    expect(result.map((entry) => entry.path)).toEqual(['packs/_source/a.yml', 'packs/_source/z.yml']);
  });

  it.each([
    { response: { truncated: true, tree: [] }, label: 'truncated responses' },
    { response: { truncated: false, tree: [{ path: 'packs/_source/a', type: 'blob' }] }, label: 'malformed entries' },
    { response: { truncated: false, tree: [{ path: 'packs/_source/../secret', type: 'blob', sha: 'a' }] }, label: 'unsafe paths' },
  ])('rejects $label', async ({ response }) => {
    await expect(fetchSourceTree(
      { owner: 'o', repo: 'r', branch: 'main', prefix: 'packs/_source/' },
      async () => response,
    )).rejects.toThrow();
  });

  it('constructs the encoded GitHub tree URL', async () => {
    let url = '';
    await fetchSourceTree(
      { owner: 'foundryvtt', repo: 'dnd5e', branch: 'feature/test' , prefix: 'packs/_source/' },
      async (requestUrl) => { url = requestUrl; return { truncated: false, tree: [] }; },
    );
    expect(url).toBe('https://api.github.com/repos/foundryvtt/dnd5e/git/trees/feature%2Ftest?recursive=1');
  });

  it('builds the raw URL for a validated entry', () => {
    expect(rawSourceUrl(
      { owner: 'foundryvtt', repo: 'dnd5e', branch: 'feature/test', prefix: 'packs/_source/' },
      { path: 'packs/_source/classes/fighter.yml', sha: 'a' },
    )).toBe('https://raw.githubusercontent.com/foundryvtt/dnd5e/feature%2Ftest/packs/_source/classes/fighter.yml');
  });

  it('rejects a raw entry with a non-string SHA', () => {
    expect(() => rawSourceUrl(
      { owner: 'o', repo: 'r', branch: 'main', prefix: 'packs/_source/' },
      { path: 'packs/_source/a.yml', sha: null as unknown as string },
    )).toThrow('Invalid source tree entry');
  });

  it('rejects a blob with a malformed SHA', async () => {
    await expect(fetchSourceTree(
      { owner: 'o', repo: 'r', branch: 'main', prefix: 'packs/_source/' },
      async () => ({ truncated: false, tree: [{ path: 'packs/_source/a.yml', type: 'blob', sha: 'not-a-git-sha' }] }),
    )).rejects.toThrow('Invalid GitHub tree entry');
  });

  it('rejects unsafe components and non-canonical prefixes', async () => {
    await expect(fetchSourceTree({ owner: 'o/evil', repo: 'r', branch: 'main', prefix: 'packs/_source/' }, async () => ({ truncated: false, tree: [] }))).rejects.toThrow();
    await expect(fetchSourceTree({ owner: 'o', repo: 'r', branch: 'main', prefix: 'other/' }, async () => ({ truncated: false, tree: [] }))).rejects.toThrow();
    expect(() => rawSourceUrl({ owner: 'o', repo: 'r', branch: 'bad..ref', prefix: 'packs/_source/' }, { path: 'packs/_source/a b.yml', sha: 'a' })).toThrow();
  });

  it('encodes each raw source path segment', () => {
    expect(rawSourceUrl({ owner: 'o', repo: 'r', branch: 'feature/test', prefix: 'packs/_source/' }, { path: 'packs/_source/a b.yml', sha: 'a' })).toContain('/packs/_source/a%20b.yml');
  });
});
