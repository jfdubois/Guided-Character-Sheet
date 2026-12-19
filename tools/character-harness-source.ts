import { readdir, readFile, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { createSourceIndex, createSourceReader, type SourceReaderAdapter } from '../src/character-sources';
import { SourceStore, type SourceStoreAdapter } from '../src/source-store';
import type { SourceSnapshot, SourceTreeRequest } from '../src/source-tree';
import type { OfficialConfigurationContext } from '../src/official-configuration';

export const SOURCE_REQUEST = { owner: 'foundryvtt', repo: 'dnd5e', branch: '6.0.x', prefix: 'packs/_source/' } as const;
export interface HarnessSourceRuntime { vaultRoot: string; pluginRoot: string; sourceRoot: string; snapshot: SourceSnapshot; configuration: OfficialConfigurationContext; reader: ReturnType<typeof createSourceReader>; index: ReturnType<typeof createSourceIndex>; }

export async function openHarnessSources(vaultPath: string): Promise<HarnessSourceRuntime> {
  const vaultRoot = resolve(vaultPath);
  const pluginRoot = resolve(vaultRoot, '.obsidian/plugins/guided-character-sheet');
  const sourceRoot = resolve(pluginRoot, 'sources');
  const relativePlugin = relative(vaultRoot, pluginRoot);
  if (!relativePlugin || relativePlugin.startsWith(`..${sep}`) || isAbsolute(relativePlugin)) throw new Error(`Unsafe Test Vault plugin path: ${pluginRoot}`);
  const io = createReadOnlyAdapter(vaultRoot);
  if (!(await io.exists(`${relativePlugin}/source-sync-manifest.json`))) throw new Error(`Required Test Vault source manifest is missing: ${resolve(pluginRoot, 'source-sync-manifest.json')}`);
  if (!(await io.exists(`${relativePlugin}/sources`))) throw new Error(`Required Test Vault source directory is missing: ${sourceRoot}`);
  const storeAdapter: SourceStoreAdapter = { ...io, mkdir: async () => { throw new Error('Read-only source adapter'); }, write: async () => { throw new Error('Read-only source adapter'); }, writeBinary: async () => { throw new Error('Read-only source adapter'); }, remove: async () => { throw new Error('Read-only source adapter'); }, rmdir: async () => { throw new Error('Read-only source adapter'); }, readBinary: async (path) => Uint8Array.from(await readFile(safeResolve(vaultRoot, path))).buffer };
  let snapshot: SourceSnapshot;
  let configuration: OfficialConfigurationContext;
  let request: SourceTreeRequest = { ...SOURCE_REQUEST };
  try { const manifest: unknown = JSON.parse(await io.read(`${relativePlugin}/source-sync-manifest.json`)); if (typeof manifest !== 'object' || manifest === null || !('branch' in manifest) || typeof manifest.branch !== 'string') throw new Error('Manifest branch is missing'); request = { ...SOURCE_REQUEST, branch: manifest.branch }; const loaded = await new SourceStore(storeAdapter, relativePlugin).readConfiguration(request); snapshot = loaded.snapshot; configuration = loaded.configuration; }
  catch (error) { throw new Error(`Invalid Test Vault source manifest at ${resolve(pluginRoot, 'source-sync-manifest.json')}: ${error instanceof Error ? error.message : String(error)}`); }
  const reader = createSourceReader(io, `${relativePlugin}/sources`, configuration);
  const index = createSourceIndex(io, `${relativePlugin}/sources`, { snapshot, configuration });
  return { vaultRoot, pluginRoot, sourceRoot, snapshot, configuration, reader, index };
}

function createReadOnlyAdapter(root: string): SourceReaderAdapter & Pick<SourceStoreAdapter, 'exists' | 'read' | 'list'> {
  return { exists: async (path) => { try { await stat(safeResolve(root, path)); return true; } catch { return false; } }, read: async (path) => readFile(safeResolve(root, path), 'utf8'), list: async (path) => { const absolute = safeResolve(root, path); const output: string[] = []; const walk = async (directory: string): Promise<void> => { for (const entry of await readdir(directory, { withFileTypes: true })) { const child = resolve(directory, entry.name); if (entry.isDirectory()) await walk(child); else if (entry.isFile()) output.push(relative(root, child).split(sep).join('/')); } }; await walk(absolute); return output.sort(); } };
}
function safeResolve(root: string, path: string): string { if (typeof path !== 'string' || path.includes('\\') || path.split('/').includes('..') || isAbsolute(path)) throw new Error(`Unsafe source path: ${path}`); const result = resolve(root, path); const rel = relative(root, result); if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`Unsafe source path: ${path}`); return result; }
