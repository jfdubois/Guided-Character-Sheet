import { parseOfficialMetadata, type OfficialMetadata } from './source-metadata';

export interface SourceTreeRequest {
  owner: string;
  repo: string;
  branch: string;
  prefix: string;
}

export const SOURCE_PREFIX = 'packs/_source/';
export const OFFICIAL_METADATA_PATHS = ['system.json', 'module/config.mjs', 'lang/en.json', 'LICENSE.txt'] as const;

export function isAllowedSourcePath(path: string): boolean {
  return (path.startsWith(SOURCE_PREFIX) || (OFFICIAL_METADATA_PATHS as readonly string[]).includes(path)) && isSafePath(path);
}

export interface SourceTreeEntry {
  path: string;
  sha: string;
}

export interface SourceSnapshot {
  owner: string;
  repo: string;
  branch: string;
  commit: string;
  systemVersion: string;
}

export type RequestJson = (url: string) => Promise<unknown>;

/** Resolve a moving ref once, then read every file from that exact commit. */
export async function fetchPinnedSourceBundle(
  request: SourceTreeRequest,
  requestJson: RequestJson,
  fetchText: (url: string) => Promise<string>,
): Promise<{ snapshot: SourceSnapshot; entries: SourceTreeEntry[]; metadata: OfficialMetadata }> {
  validateSourceTreeRequest(request);
  const base = `https://api.github.com/repos/${request.owner}/${request.repo}`;
  const commitResponse: unknown = await requestJson(`${base}/commits/${encodeURIComponent(request.branch)}`);
  if (!isRecord(commitResponse) || !isValidGitSha(commitResponse.sha)) throw new Error('Invalid GitHub commit response');
  const commit = commitResponse.sha;
  const treeResponse: unknown = await requestJson(`${base}/git/trees/${commit}?recursive=1`);
  if (!isRecord(treeResponse) || treeResponse.truncated !== false || !Array.isArray(treeResponse.tree)) throw new Error('Invalid GitHub tree response');
  const entries: SourceTreeEntry[] = [];
  for (const item of treeResponse.tree) {
    if (!isRecord(item) || typeof item.path !== 'string' || typeof item.type !== 'string' || typeof item.sha !== 'string') throw new Error('Invalid GitHub tree entry');
    if (!isSafePath(item.path)) throw new Error('Unsafe source tree path');
    if (item.type === 'blob' && isAllowedSourcePath(item.path)) {
      if (!isValidGitSha(item.sha)) throw new Error('Invalid GitHub tree entry');
      entries.push({ path: item.path, sha: item.sha });
    }
  }
  for (const path of OFFICIAL_METADATA_PATHS) if (!entries.some((entry) => entry.path === path)) throw new Error(`Missing official source metadata: ${path}`);
  if (!entries.some((entry) => entry.path.startsWith(SOURCE_PREFIX))) throw new Error('Foundry source tree contains no pack records');
  const fetchMetadataText = async (path: typeof OFFICIAL_METADATA_PATHS[number]): Promise<string> => {
    const entry = entries.find((candidate) => candidate.path === path);
    if (entry === undefined) throw new Error(`Missing official source metadata: ${path}`);
    const text = await fetchText(pinnedSourceUrl(request, commit, entry));
    if (await gitBlobSha(text) !== entry.sha.toLowerCase()) throw new Error(`Official source metadata does not match Git blob: ${path}`);
    return text;
  };
  const [systemJson, configSource, localizationJson, licenseText] = await Promise.all([
    fetchMetadataText('system.json'), fetchMetadataText('module/config.mjs'),
    fetchMetadataText('lang/en.json'), fetchMetadataText('LICENSE.txt'),
  ]);
  const metadata = parseOfficialMetadata({ systemJson, configSource, localizationJson, licenseText, sourceCommit: commit });
  const snapshot = { owner: request.owner, repo: request.repo, branch: request.branch, commit, systemVersion: metadata.system.version };
  return { snapshot, entries: entries.sort((a, b) => a.path.localeCompare(b.path)), metadata };
}

export function pinnedSourceUrl(request: SourceTreeRequest, commit: string, entry: SourceTreeEntry): string {
  validateSourceTreeRequest(request);
  if (!isValidGitSha(commit) || !isValidGitSha(entry.sha) || !isAllowedSourcePath(entry.path)) throw new Error('Invalid pinned source entry');
  return `https://raw.githubusercontent.com/${request.owner}/${request.repo}/${commit}/${entry.path.split('/').map(encodeURIComponent).join('/')}`;
}

export async function fetchSourceTree(
  request: SourceTreeRequest,
  requestJson: RequestJson,
): Promise<SourceTreeEntry[]> {
  validateSourceTreeRequest(request);
  const url = `https://api.github.com/repos/${request.owner}/${request.repo}/git/trees/${encodeURIComponent(request.branch)}?recursive=1`;
  const response: unknown = await requestJson(url);
  if (!isRecord(response) || response.truncated !== false || !Array.isArray(response.tree)) {
    throw new Error('Invalid GitHub tree response');
  }

  const entries: SourceTreeEntry[] = [];
  for (const item of response.tree) {
    if (!isRecord(item) || typeof item.path !== 'string' || typeof item.type !== 'string' || typeof item.sha !== 'string' || item.sha.length === 0) {
      throw new Error('Invalid GitHub tree entry');
    }
    if (item.type === 'blob' && !/^[0-9a-f]{40}$/i.test(item.sha)) {
      throw new Error('Invalid GitHub tree entry');
    }
    if (item.path.includes('\\') || item.path.split('/').includes('..')) {
      throw new Error('Unsafe source tree path');
    }
    if (item.type === 'blob' && item.path.startsWith(SOURCE_PREFIX)) {
      entries.push({ path: item.path, sha: item.sha });
    }
  }
  return entries.sort((left, right) => left.path.localeCompare(right.path));
}

export async function fetchSourceSnapshot(
  request: SourceTreeRequest,
  requestJson: RequestJson,
  fetchText: (url: string) => Promise<string>,
): Promise<SourceSnapshot> {
  validateSourceTreeRequest(request);
  const treeUrl = `https://api.github.com/repos/${request.owner}/${request.repo}/git/trees/${encodeURIComponent(request.branch)}?recursive=1`;
  const treeResponse: unknown = await requestJson(treeUrl);
  if (!isRecord(treeResponse) || treeResponse.truncated !== false || !isValidGitSha(treeResponse.sha)) {
    throw new Error('Invalid GitHub tree response');
  }
  const systemUrl = `https://raw.githubusercontent.com/${request.owner}/${request.repo}/${encodeURIComponent(request.branch)}/system.json`;
  let systemResponse: unknown;
  try {
    systemResponse = JSON.parse(await fetchText(systemUrl));
  } catch {
    throw new Error('Invalid Foundry system metadata');
  }
  if (!isRecord(systemResponse) || typeof systemResponse.version !== 'string' || systemResponse.version.trim().length === 0) {
    throw new Error('Invalid Foundry system metadata');
  }
  return { owner: request.owner, repo: request.repo, branch: request.branch, commit: treeResponse.sha, systemVersion: systemResponse.version };
}

export function rawSourceUrl(request: SourceTreeRequest, entry: SourceTreeEntry): string {
  validateSourceTreeRequest(request);
  if (typeof entry.sha !== 'string' || entry.sha.length === 0 || !isSafePath(entry.path) || !entry.path.startsWith(SOURCE_PREFIX)) {
    throw new Error('Invalid source tree entry');
  }
  return `https://raw.githubusercontent.com/${request.owner}/${request.repo}/${encodeURIComponent(request.branch)}/${entry.path.split('/').map(encodeURIComponent).join('/')}`;
}

export function validateSourceTreeRequest(request: SourceTreeRequest): void {
  if (request.prefix !== SOURCE_PREFIX || !/^[A-Za-z0-9_.-]+$/.test(request.owner) || !/^[A-Za-z0-9_.-]+$/.test(request.repo) || !isSafeRef(request.branch)) throw new Error('Invalid source tree request');
}
function isSafeRef(value: string): boolean { return !!value && value.length <= 255 && !/[\\\x00-\x20~^:?*\[]/.test(value) && !value.startsWith('/') && !value.endsWith('/') && !value.startsWith('.') && !value.endsWith('.') && !value.includes('..') && !value.includes('//'); }
function isSafePath(path: string): boolean { return !!path && !path.startsWith('/') && !/[\\\x00-\x1f]/.test(path) && !/%(?:2f|5c)/i.test(path) && !path.split('/').some((part) => !part || part === '.' || part === '..'); }

async function gitBlobSha(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`);
  const input = new Uint8Array(header.length + bytes.length);
  input.set(header);
  input.set(bytes, header.length);
  const digest = await crypto.subtle.digest('SHA-1', input);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidGitSha(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value);
}
