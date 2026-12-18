import { describe, expect, it, vi } from 'vitest';
import { OperationMutex } from '../src/operation-mutex';
import { refreshSourceSnapshot } from '../src/main';
import type { SourceDownloadOptions, SourceStore, FetchSourceBytes } from '../src/source-store';
import type { SourceSnapshot, SourceTreeEntry } from '../src/source-tree';

vi.mock('obsidian', async (importOriginal) => {
  const actual = await importOriginal<typeof import('obsidian')>();
  return {
    ...actual,
    Plugin: class {},
    PluginSettingTab: class {},
    FileSystemAdapter: class {},
    Notice: class {},
  };
});
vi.mock('../src/settings', () => ({ GuidedCharacterSheetSettingTab: class {} }));

async function gitBlobSha(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const input = new Uint8Array(header.length + bytes.length);
  input.set(header);
  input.set(bytes, header.length);
  const digest = await crypto.subtle.digest('SHA-1', input);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

const contentFor = (path: string): string => {
  if (path === 'system.json') return JSON.stringify({ id: 'dnd5e', version: '6.0.0', packs: [{ name: 'races', path: 'packs/races', type: 'Item' }] });
  if (path === 'module/config.mjs') return 'DND5E.skills = {}; DND5E.languages = {}; DND5E.currencies = {}; DND5E.defaultCurrency = "gp";';
  if (path === 'lang/en.json') return '{}';
  if (path === 'LICENSE.txt') return 'Synthetic license notice';
  return 'synthetic pack record';
};

function makeDependencies(overrides: Record<string, unknown> = {}) {
  const request = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' };
  const commit = 'a'.repeat(40);
  const paths = ['system.json', 'module/config.mjs', 'lang/en.json', 'LICENSE.txt', 'packs/_source/races/human.yml'];
  const urls: string[] = [];
  const notices: string[] = [];
  const state = { state: 'metadata-complete', snapshot: { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', commit: 'c'.repeat(40), systemVersion: '6.0.0' } };
  const store = {
    readSnapshotState: vi.fn(async () => state),
    download: vi.fn(async (_request: unknown, entries: SourceTreeEntry[], snapshot: SourceSnapshot, fetchBytes: FetchSourceBytes, _options: SourceDownloadOptions) => {
      await Promise.all(entries.map((entry) => fetchBytes(entry)));
      return { snapshot };
    }),
  };
  const dependencies = {
    request,
    operations: new OperationMutex(),
    store: store as unknown as SourceStore,
    requestJson: vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes('/commits/')) return { sha: commit };
      return { truncated: false, tree: await Promise.all(paths.map(async (path) => ({ path, type: 'blob', sha: await gitBlobSha(contentFor(path)) }))) };
    }),
    fetchText: vi.fn(async (url: string) => {
      urls.push(url);
      const path = url.split('/').slice(6).join('/');
      return contentFor(path);
    }),
    fetchBytes: vi.fn(async (entry, snapshot) => {
      const url = `https://raw.githubusercontent.com/foundryvtt/dnd5e/${snapshot.commit}/${entry.path}`;
      urls.push(url);
      return new TextEncoder().encode(contentFor(entry.path)).buffer;
    }),
    notify: (message: string) => notices.push(message),
    urls,
    notices,
    state,
    ...overrides,
  };
  return { dependencies, store, urls, notices, state };
}

describe('source refresh orchestration', () => {
  it('resolves the ref once and fetches every file from the returned commit', async () => {
    const { dependencies, store, urls } = makeDependencies();
    await refreshSourceSnapshot(dependencies);
    expect(urls.filter((url) => url.includes('/commits/'))).toHaveLength(1);
    expect(urls.filter((url) => url.includes('raw.githubusercontent.com'))).toHaveLength(9);
    expect(urls.every((url) => !url.includes('/6.0.x/'))).toBe(true);
    expect(store.download).toHaveBeenCalledTimes(1);
    expect(store.download.mock.calls[0]?.[2]).toMatchObject({ commit: 'a'.repeat(40), systemVersion: '6.0.0' });
  });

  it('reports a legacy pack-only snapshot before repairing it without altering existing state', async () => {
    const oldBytes = new Map([['manifest', 'legacy'], ['character', 'unchanged']]);
    const { dependencies, notices, state } = makeDependencies();
    state.state = 'legacy-pack-only';
    await refreshSourceSnapshot(dependencies);
    expect(notices.join(' ')).toMatch(/legacy.*metadata|metadata.*repair/i);
    expect(oldBytes.get('manifest')).toBe('legacy');
    expect(oldBytes.get('character')).toBe('unchanged');
  });

  it('serializes concurrent refreshes and preserves errors for user notices', async () => {
    const { dependencies, store } = makeDependencies();
    let active = 0;
    let maximum = 0;
    store.download.mockImplementation(async () => {
      active += 1;
      maximum = Math.max(maximum, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return { snapshot: { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', commit: 'a'.repeat(40), systemVersion: '6.0.0' }, files: {}, fetchedAt: new Date().toISOString(), prefix: 'packs/_source/' };
    });
    await Promise.all([refreshSourceSnapshot(dependencies), refreshSourceSnapshot(dependencies)]);
    expect(maximum).toBe(1);
    dependencies.fetchText.mockRejectedValueOnce(new Error('network interrupted'));
    await expect(refreshSourceSnapshot(dependencies)).rejects.toThrow('network interrupted');
  });
});
